// 老師管理頁的 API（/api/admin/*）
// 登入方式：共用管理密碼（Cloudflare 上的 Secret：ADMIN_PASSWORD）＋登入時填的稱呼。
// 稱呼會記在操作紀錄（admin_log），用來分辨是哪位老師做的操作。
//
//   POST /api/admin/login                 {password, name} → {token, expiresAt, name}
//   POST /api/admin/logout
//   GET  /api/admin/overview              人數、解鎖數、隊伍數、待處理檢舉；carbon＝減碳任務統計（沒建表時 null）
//   GET  /api/admin/reports?status=open|all
//   POST /api/admin/reports/resolve       {id, status: "done"|"dismissed", note?}
//   GET  /api/admin/players?q=&status=
//   POST /api/admin/players/rename        {id, nickname}
//   POST /api/admin/players/status        {id, status: "active"|"suspended"}
//   POST /api/admin/players/delete        {id}
//   GET  /api/admin/teams
//   POST /api/admin/teams/rename          {id, name}
//   POST /api/admin/teams/remove-member   {playerId}
//   POST /api/admin/teams/delete          {id}
//   GET  /api/admin/export                玩家資料 CSV（Excel 可直接開）
//   GET  /api/admin/log                   最近 200 筆操作紀錄
//   GET  /api/admin/fortunes              所有靈籤（含停用的）
//   POST /api/admin/fortunes/save         {id?, grade, poem[4], study, friend, mood, species, task, color[2], enabled} 沒有 id＝新增
//   POST /api/admin/fortunes/enable       {id, enabled}
//   POST /api/admin/fortunes/move         {id, dir: -1|1}  往前／往後移一格
//   POST /api/admin/fortunes/delete       {id}
//   （至少要留一支啟用；字數規則在 public/js/fortune.js 的 cleanFortune）
//   GET  /api/admin/tree-reports?status=open|all   樹木回報 {cases（每件附 reports）, plans 安排修剪, line LINE 綁定狀態}
//   POST /api/admin/tree-reports/status   {id, status: "open"|"doing"|"done"|"false", note?}
//   POST /api/admin/tree-plans/save       {treeIds: "507462 507806", until: "2026-12-20"} 標記學校安排的修剪
//   POST /api/admin/tree-plans/delete     {treeId}
//   POST /api/admin/line/code             產生綁定碼 → {code, expiresAt}
//   POST /api/admin/line/test             傳一則測試通知 → {error_code}（null＝成功）
//   POST /api/admin/line/unbind

import { ApiError, fail, json, now, randCode, sha256, readBody, cleanName, leaveTeamOf, deletePlayer, fortuneOut, isUnique, taipeiDay } from "./api.js";
import { noTable } from "./tree-report.js";
import { lineStatus, newBindCode, pushLine, unbindLine } from "./line.js";
import { reportKindName } from "../public/js/tree-report.js";
import { cleanFortune } from "../public/js/fortune.js";
import { CARBON_TASKS } from "../public/js/carbon.js";

const SESSION_HOURS = 12;
const FAIL_WINDOW_MIN = 15;
const MAX_FAIL_PER_IP = 5;
const MAX_FAIL_ALL = 30;
const MIN_PASSWORD = 10;

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const isPlayerId = (s) => /^p_[a-z0-9]{12}$/.test(s);
const isTeamId = (s) => /^t_[a-z0-9]{12}$/.test(s);

async function log(env, label, action, target = null, detail = null, ipHash = null) {
  await env.DB.prepare("INSERT INTO admin_log (at, label, action, target, detail, ip_hash) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(now(), label, action, target, detail === null ? null : String(detail), ipHash).run();
}

/** 比對密碼：先各自雜湊再逐字比，花的時間不會因為猜對幾個字而不同 */
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha256("pw:" + a), sha256("pw:" + b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

function checkPasswordConfig(env) {
  if (!env.ADMIN_PASSWORD) fail(500, "伺服器還沒設定管理密碼（ADMIN_PASSWORD），請到 Cloudflare 設定");
  if (env.ADMIN_PASSWORD.length < MIN_PASSWORD) fail(500, `管理密碼太短（至少 ${MIN_PASSWORD} 個字），請到 Cloudflare 重新設定 ADMIN_PASSWORD`);
}

async function adminAuth(request, env) {
  checkPasswordConfig(env);
  const m = (request.headers.get("authorization") || "").match(/^Bearer ([A-Z0-9]{20,64})$/);
  if (!m) fail(401, "請先登入");
  const s = await env.DB.prepare("SELECT label, pw_fp FROM admin_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256(m[1]), now()).first();
  if (!s) fail(401, "登入已過期，請重新登入");
  if (s.pw_fp !== await sha256("fp:" + env.ADMIN_PASSWORD)) fail(401, "管理密碼已經更換，請用新密碼重新登入");
  return { label: s.label, tokenHash: await sha256(m[1]) };
}

/** 把某位玩家所有待處理的檢舉標成已處理 */
async function closeReports(env, targetId, note) {
  await env.DB.prepare("UPDATE reports SET status = 'done', handled_at = ?, note = ? WHERE target_id = ? AND status = 'open'")
    .bind(now(), note, targetId).run();
}

async function playerLabel(env, id) {
  const p = await env.DB.prepare("SELECT nickname, tag FROM players WHERE id = ?").bind(id).first();
  if (!p) fail(404, "找不到這位玩家，可能已經被刪除");
  return `${p.nickname}#${p.tag}`;
}

/* ---------------- 登入 ---------------- */

async function login(request, env) {
  checkPasswordConfig(env);
  const body = await readBody(request);
  const label = String(body.name ?? "").trim();
  if ([...label].length < 1 || [...label].length > 20) fail(400, "請填你的稱呼（1～20 個字），會記在操作紀錄裡");
  const ipHash = await sha256("ip:" + (request.headers.get("CF-Connecting-IP") || "unknown"));
  const f = await env.DB.prepare(
    "SELECT COALESCE(SUM(ip_hash = ?), 0) AS mine, COUNT(*) AS total FROM admin_log WHERE action = 'login_fail' AND at > ?"
  ).bind(ipHash, ago(FAIL_WINDOW_MIN * 60_000)).first();
  if (f.mine >= MAX_FAIL_PER_IP || f.total >= MAX_FAIL_ALL) fail(429, `密碼錯太多次，請 ${FAIL_WINDOW_MIN} 分鐘後再試`);
  if (!(await sameSecret(String(body.password ?? ""), env.ADMIN_PASSWORD))) {
    await log(env, label, "login_fail", null, null, ipHash);
    fail(401, "密碼不正確");
  }
  const token = randCode(32), t = now(), expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(t),
    env.DB.prepare("INSERT INTO admin_sessions (token_hash, label, pw_fp, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha256(token), label, await sha256("fp:" + env.ADMIN_PASSWORD), t, expiresAt),
  ]);
  await log(env, label, "login", null, null, ipHash);
  return { token, expiresAt, name: label };
}

async function logout(request, env, url, admin) {
  await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(admin.tokenHash).run();
  return { loggedOut: true };
}

/* ---------------- 總覽 ---------------- */

async function overview(request, env) {
  const r = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM players) AS players,
       (SELECT COUNT(*) FROM players WHERE status = 'suspended') AS suspended,
       (SELECT COUNT(*) FROM players WHERE last_seen_at > ?) AS active7,
       (SELECT COUNT(*) FROM unlocks) AS unlocks,
       (SELECT COUNT(DISTINCT species) FROM unlocks) AS species,
       (SELECT COUNT(*) FROM teams) AS teams,
       (SELECT COUNT(*) FROM reports WHERE status = 'open') AS openReports`
  ).bind(ago(7 * 86_400_000)).first();
  return { overview: { ...r, openTreeReports: await openTreeCases(env) }, carbon: await carbonStats(env), stage: env.STAGE || "production" };
}

/** 待處理＋處理中的樹木回報件數。資料庫還沒跑 0007 時回 null。 */
async function openTreeCases(env) {
  try { return (await env.DB.prepare("SELECT COUNT(*) AS n FROM tree_cases WHERE status IN ('open', 'doing')").first()).n; }
  catch (e) { if (noTable(e)) return null; throw e; }
}

/** 減碳任務統計：總張數、參加人數、今天／最近 7 天張數、每一項被勾幾次。資料庫還沒跑 0006 時回 null。 */
async function carbonStats(env) {
  const today = taipeiDay(), week = taipeiDay(Date.now() - 6 * 86_400_000);
  // 每項的次數：items 是逗號分隔，前後補逗號再找「,id,」。id 是程式裡寫死的英文字，不是使用者輸入
  const per = CARBON_TASKS.map(([id]) => `COALESCE(SUM(instr(',' || items || ',', ',${id},') > 0), 0) AS "${id}"`).join(", ");
  try {
    const r = await env.DB.prepare(
      `SELECT COUNT(*) AS cards, COUNT(DISTINCT player_id) AS players,
         COALESCE(SUM(day = ?1), 0) AS today, COALESCE(SUM(day >= ?2), 0) AS week, ${per} FROM carbon`
    ).bind(today, week).first();
    return {
      cards: r.cards, players: r.players, today: r.today, week: r.week,
      items: CARBON_TASKS.map(([id, name]) => ({ id, name, n: r[id] || 0 })),
    };
  } catch (e) {
    if (/no such table/i.test(String(e?.message || e))) return null;
    throw e;
  }
}

/* ---------------- 檢舉 ---------------- */

async function listReports(request, env, url) {
  const all = url.searchParams.get("status") === "all";
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.target_id, r.reason, r.status, r.created_at, r.handled_at, r.note,
            t.nickname AS target_nickname, t.tag AS target_tag, t.status AS target_status,
            p.nickname AS reporter_nickname, p.tag AS reporter_tag,
            (SELECT COUNT(*) FROM reports r2 WHERE r2.target_id = r.target_id AND r2.status = 'open') AS open_count
     FROM reports r
     LEFT JOIN players t ON t.id = r.target_id
     LEFT JOIN players p ON p.id = r.reporter_id
     WHERE (? = 1 OR r.status = 'open')
     ORDER BY r.created_at DESC LIMIT 200`
  ).bind(all ? 1 : 0).all();
  return { reports: results };
}

async function resolveReport(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!/^r_[a-z0-9]{12}$/.test(id)) fail(400, "檢舉編號不正確");
  if (body.status !== "done" && body.status !== "dismissed") fail(400, "處理結果不正確");
  const note = String(body.note ?? "").trim().slice(0, 200) || null;
  const res = await env.DB.prepare("UPDATE reports SET status = ?, handled_at = ?, note = ? WHERE id = ?")
    .bind(body.status, now(), note, id).run();
  if (!res.meta?.changes) fail(404, "找不到這筆檢舉");
  await log(env, admin.label, body.status === "done" ? "report_done" : "report_dismiss", id, note);
  return { resolved: true };
}

/* ---------------- 玩家 ---------------- */

async function listPlayers(request, env, url) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 30);
  const status = url.searchParams.get("status") || "";
  if (status && status !== "active" && status !== "suspended") fail(400, "狀態不正確");
  const tag = q.replace(/^#/, "");
  const like = "%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.nickname, p.tag, p.status, p.created_at, p.last_seen_at,
            (SELECT COUNT(*) FROM unlocks u WHERE u.player_id = p.id) AS unlocks,
            (SELECT COUNT(DISTINCT species) FROM unlocks u WHERE u.player_id = p.id) AS species,
            tm.name AS team_name,
            (SELECT COUNT(*) FROM reports r WHERE r.target_id = p.id AND r.status = 'open') AS open_reports
     FROM players p
     LEFT JOIN team_members m ON m.player_id = p.id
     LEFT JOIN teams tm ON tm.id = m.team_id
     WHERE (?1 = '' OR p.nickname LIKE ?2 ESCAPE '\\' OR p.tag = ?3 OR p.id = ?1)
       AND (?4 = '' OR p.status = ?4)
     ORDER BY p.created_at DESC LIMIT 200`
  ).bind(q, like, tag, status).all();
  const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM players").first()).n;
  return { players: results, total };
}

async function renamePlayer(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!isPlayerId(id)) fail(400, "玩家編號不正確");
  const before = await playerLabel(env, id);
  const nickname = cleanName(body.nickname);
  await env.DB.prepare("UPDATE players SET nickname = ?, updated_at = ? WHERE id = ?").bind(nickname, now(), id).run();
  await closeReports(env, id, `老師改名：${before} → ${nickname}`);
  await log(env, admin.label, "player_rename", id, `${before} → ${nickname}`);
  return { renamed: true };
}

async function setPlayerStatus(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!isPlayerId(id)) fail(400, "玩家編號不正確");
  if (body.status !== "active" && body.status !== "suspended") fail(400, "狀態不正確");
  const who = await playerLabel(env, id);
  await env.DB.prepare("UPDATE players SET status = ?, updated_at = ? WHERE id = ?").bind(body.status, now(), id).run();
  if (body.status === "suspended") await closeReports(env, id, "老師已停權");
  await log(env, admin.label, body.status === "suspended" ? "player_suspend" : "player_restore", id, who);
  return { status: body.status };
}

async function removePlayer(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!isPlayerId(id)) fail(400, "玩家編號不正確");
  const who = await playerLabel(env, id);
  await closeReports(env, id, "老師已刪除帳號");
  await deletePlayer(env, id);
  await log(env, admin.label, "player_delete", id, who);
  return { deleted: true };
}

/* ---------------- 隊伍 ---------------- */

async function listTeams(request, env) {
  const { results: teams } = await env.DB.prepare(
    `SELECT t.id, t.name, t.code, t.owner_id, t.created_at
     FROM teams t ORDER BY t.created_at DESC LIMIT 300`
  ).all();
  const { results: members } = await env.DB.prepare(
    `SELECT m.team_id, p.id, p.nickname, p.tag, p.status,
            (SELECT COUNT(DISTINCT species) FROM unlocks u WHERE u.player_id = p.id) AS species
     FROM team_members m JOIN players p ON p.id = m.player_id ORDER BY m.joined_at`
  ).all();
  const byTeam = {};
  for (const m of members) (byTeam[m.team_id] ||= []).push(m);
  return { teams: teams.map((t) => ({ ...t, members: byTeam[t.id] || [] })) };
}

async function teamLabel(env, id) {
  const t = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(id).first();
  if (!t) fail(404, "找不到這個隊伍，可能已經解散");
  return `${t.name}（${t.code}）`;
}

async function renameTeam(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!isTeamId(id)) fail(400, "隊伍編號不正確");
  const before = await teamLabel(env, id);
  const name = cleanName(body.name, { label: "隊名", max: 10 });
  await env.DB.prepare("UPDATE teams SET name = ? WHERE id = ?").bind(name, id).run();
  await log(env, admin.label, "team_rename", id, `${before} → ${name}`);
  return { renamed: true };
}

async function removeMember(request, env, url, admin) {
  const body = await readBody(request);
  const playerId = String(body.playerId ?? "");
  if (!isPlayerId(playerId)) fail(400, "玩家編號不正確");
  const m = await env.DB.prepare("SELECT team_id FROM team_members WHERE player_id = ?").bind(playerId).first();
  if (!m) fail(404, "這位玩家不在任何隊伍裡");
  const detail = `${await playerLabel(env, playerId)} 移出 ${await teamLabel(env, m.team_id)}`;
  await leaveTeamOf(env, playerId);
  await log(env, admin.label, "team_remove_member", playerId, detail);
  return { removed: true };
}

async function deleteTeam(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? "");
  if (!isTeamId(id)) fail(400, "隊伍編號不正確");
  const label = await teamLabel(env, id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM team_members WHERE team_id = ?").bind(id),
    env.DB.prepare("DELETE FROM teams WHERE id = ?").bind(id),
  ]);
  await log(env, admin.label, "team_delete", id, label);
  return { deleted: true };
}

/* ---------------- 大樹靈籤 ---------------- */

const NO_TABLE = "資料庫還沒有靈籤資料表，請先在 Cloudflare D1 Console 執行 db/migrations/0005_fortunes.sql";
const fortuneId = (v) => (Number.isInteger(v) && v > 0 ? v : fail(400, "籤的編號不正確"));
const fortuneLabel = (r) => `第 ${r.id} 籤「${JSON.parse(r.poem)[0]}…」`;

async function fortuneRow(env, id) {
  const r = await env.DB.prepare("SELECT * FROM fortunes WHERE id = ?").bind(id).first();
  if (!r) fail(404, "找不到這支籤，可能已經被刪除");
  return r;
}
/** 停用或刪除 id 之後，還有沒有別支啟用中的籤（學生至少要抽得到一支） */
async function keepOneEnabled(env, id) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM fortunes WHERE enabled = 1 AND id != ?").bind(id).first();
  if (!r.n) fail(400, "至少要留一支啟用的籤，學生才抽得到");
}

async function listFortunes(request, env) {
  let results;
  try { ({ results } = await env.DB.prepare("SELECT * FROM fortunes ORDER BY sort, id").all()); }
  catch { fail(500, NO_TABLE); }
  return {
    fortunes: results.map((r) => ({ ...fortuneOut(r), enabled: r.enabled === 1, updatedBy: r.updated_by, updatedAt: r.updated_at })),
  };
}

async function saveFortune(request, env, url, admin) {
  const body = await readBody(request);
  let f;
  try { f = cleanFortune(body); } catch (e) { fail(400, e.message); }
  const enabled = body.enabled === false ? 0 : 1;
  const vals = [f.grade, JSON.stringify(f.poem), f.study, f.friend, f.mood, f.species, f.task, f.color[0], f.color[1], enabled];
  const t = now();
  if (body.id === undefined || body.id === null) {
    let max;
    try { max = (await env.DB.prepare("SELECT COALESCE(MAX(sort), 0) AS m FROM fortunes").first()).m; } catch { fail(500, NO_TABLE); }
    const r = await env.DB.prepare(
      `INSERT INTO fortunes (grade, poem, study, friend, mood, species, task, color_name, color_hex, enabled, sort, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`
    ).bind(...vals, max + 1, admin.label, t).first();
    await log(env, admin.label, "fortune_add", String(r.id), fortuneLabel(r) + (enabled ? "" : "（停用）"));
    return { fortune: fortuneOut(r) };
  }
  const id = fortuneId(body.id);
  const before = await fortuneRow(env, id);
  if (!enabled && before.enabled) await keepOneEnabled(env, id);
  await env.DB.prepare(
    `UPDATE fortunes SET grade = ?, poem = ?, study = ?, friend = ?, mood = ?, species = ?, task = ?, color_name = ?, color_hex = ?,
       enabled = ?, updated_by = ?, updated_at = ? WHERE id = ?`
  ).bind(...vals, admin.label, t, id).run();
  const r = await fortuneRow(env, id);
  await log(env, admin.label, "fortune_edit", String(id), fortuneLabel(r));
  return { fortune: fortuneOut(r) };
}

async function enableFortune(request, env, url, admin) {
  const body = await readBody(request);
  const id = fortuneId(body.id), on = body.enabled === true;
  const r = await fortuneRow(env, id);
  if (!on && r.enabled) await keepOneEnabled(env, id);
  await env.DB.prepare("UPDATE fortunes SET enabled = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(on ? 1 : 0, admin.label, now(), id).run();
  await log(env, admin.label, on ? "fortune_enable" : "fortune_disable", String(id), fortuneLabel(r));
  return { enabled: on };
}

async function moveFortune(request, env, url, admin) {
  const body = await readBody(request);
  const id = fortuneId(body.id);
  if (body.dir !== -1 && body.dir !== 1) fail(400, "移動方向不正確");
  const { results } = await env.DB.prepare("SELECT id, poem FROM fortunes ORDER BY sort, id").all();
  const i = results.findIndex((r) => r.id === id);
  if (i < 0) fail(404, "找不到這支籤，可能已經被刪除");
  const j = i + body.dir;
  if (j < 0 || j >= results.length) return { moved: false };
  [results[i], results[j]] = [results[j], results[i]];
  // 整份重新編號 1, 2, 3…（排序值不會越來越亂）
  await env.DB.batch(results.map((r, k) => env.DB.prepare("UPDATE fortunes SET sort = ? WHERE id = ?").bind(k + 1, r.id)));
  await log(env, admin.label, "fortune_move", String(id), `${fortuneLabel(results[j])} 移到第 ${j + 1} 個`);
  return { moved: true };
}

async function deleteFortune(request, env, url, admin) {
  const body = await readBody(request);
  const id = fortuneId(body.id);
  const r = await fortuneRow(env, id);
  if (r.enabled) await keepOneEnabled(env, id);
  await env.DB.prepare("DELETE FROM fortunes WHERE id = ?").bind(id).run();
  await log(env, admin.label, "fortune_delete", String(id), fortuneLabel(r));
  return { deleted: true };
}

/* ---------------- 樹木回報、LINE 通知 ---------------- */

const NO_TREE_TABLE = "資料庫還沒有樹木回報的資料表，請先在 Cloudflare D1 Console 執行 db/migrations/0007_tree_reports.sql";
async function treeTables(fn) {
  try { return await fn(); }
  catch (e) { if (noTable(e)) fail(500, NO_TREE_TABLE); throw e; }
}
const CASE_ACTIONS = { open: "tree_open", doing: "tree_doing", done: "tree_done", false: "tree_false" };
const caseLabel = (c) => `${reportKindName(c.kind)}・${c.tree_id ? `${c.species}（423301-${c.tree_id}）` : c.place}`;

async function listTreeReports(request, env, url) {
  const all = url.searchParams.get("status") === "all";
  return treeTables(async () => {
    // 緊急的排前面，再看最近更新
    const pick = `SELECT * FROM tree_cases WHERE (?1 = 1 OR status IN ('open', 'doing'))
      ORDER BY status IN ('open', 'doing') DESC, urgent DESC, updated_at DESC LIMIT 100`;
    const { results: cases } = await env.DB.prepare(pick).bind(all ? 1 : 0).all();
    const { results: reports } = await env.DB.prepare(
      `SELECT r.case_id, r.kind, r.note, r.created_at, p.nickname, p.tag FROM tree_reports r LEFT JOIN players p ON p.id = r.player_id
       WHERE r.case_id IN (SELECT id FROM (${pick})) ORDER BY r.id DESC`
    ).bind(all ? 1 : 0).all();
    const { results: plans } = await env.DB.prepare("SELECT tree_id, until_day, created_by FROM tree_plans WHERE until_day >= ? ORDER BY until_day, tree_id").bind(taipeiDay()).all();
    const by = {};
    for (const { case_id, ...r } of reports) (by[case_id] ||= []).push(r);
    return { cases: cases.map(({ target, ...c }) => ({ ...c, reports: by[c.id] || [] })), plans, line: await lineStatus(env) };
  });
}

async function setTreeCase(request, env, url, admin) {
  const body = await readBody(request);
  const id = String(body.id ?? ""), status = String(body.status ?? "");
  if (!/^c_[a-z0-9]{12}$/.test(id)) fail(400, "回報編號不正確");
  if (!Object.hasOwn(CASE_ACTIONS, status)) fail(400, "處理結果不正確");
  const note = String(body.note ?? "").trim().slice(0, 200) || null;
  return treeTables(async () => {
    const c = await env.DB.prepare("SELECT * FROM tree_cases WHERE id = ?").bind(id).first();
    if (!c) fail(404, "找不到這筆回報");
    try {
      await env.DB.prepare("UPDATE tree_cases SET status = ?, handled_at = ?, handled_by = ?, note = COALESCE(?, note) WHERE id = ?")
        .bind(status, now(), admin.label, note, id).run();
    } catch (e) { if (isUnique(e)) fail(409, "這棵樹已經有另一筆待處理的回報，請直接處理那一筆"); throw e; }
    await log(env, admin.label, CASE_ACTIONS[status], id, caseLabel(c) + (note ? `：${note}` : ""));
    return { status };
  });
}

/** 標記學校安排的修剪：這些樹到 until（含當天）為止，回報「有人在砍樹」不推播 */
async function saveTreePlan(request, env, url, admin) {
  const body = await readBody(request);
  // 可以貼完整的清冊編號（423301-507462）或只有後面 6 碼，用空白、逗號、換行分開
  const ids = [...new Set(String(body.treeIds ?? "").split(/[\s,，、;；]+/).filter(Boolean).map((s) => s.replace(/^423301-/, "")))];
  if (!ids.length) fail(400, "請填樹的編號");
  if (ids.length > 50) fail(400, "一次最多 50 棵");
  const bad = ids.find((s) => !/^\d{6}$/.test(s));
  if (bad) fail(400, `「${bad.slice(0, 20)}」不是樹的編號（6 個數字）`);
  const until = String(body.until ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until))) fail(400, "請選結束日期");
  if (until < taipeiDay()) fail(400, "結束日期不能是過去的日子");
  if (until > taipeiDay(Date.now() + 366 * 86_400_000)) fail(400, "結束日期最多一年內");
  return treeTables(async () => {
    await env.DB.batch(ids.map((id) => env.DB.prepare(
      `INSERT INTO tree_plans (tree_id, until_day, created_by, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (tree_id) DO UPDATE SET until_day = excluded.until_day, created_by = excluded.created_by, created_at = excluded.created_at`
    ).bind(id, until, admin.label, now())));
    await log(env, admin.label, "plan_add", null, `${ids.join("、")}，到 ${until}`);
    return { saved: ids.length };
  });
}

async function deleteTreePlan(request, env, url, admin) {
  const id = String((await readBody(request)).treeId ?? "");
  return treeTables(async () => {
    const res = await env.DB.prepare("DELETE FROM tree_plans WHERE tree_id = ?").bind(id).run();
    if (!res.meta?.changes) fail(404, "這棵樹沒有安排修剪");
    await log(env, admin.label, "plan_delete", id, `423301-${id}`);
    return { deleted: true };
  });
}

async function lineCode(request, env, url, admin) {
  return treeTables(async () => {
    const out = await newBindCode(env);
    await log(env, admin.label, "line_code");
    return out;
  });
}
async function lineTest(request, env, url, admin) {
  const why = await pushLine(env, `${env.STAGE === "test" ? "【測試站】" : ""}復興大樹：這是測試通知，收到就代表設定好了。`);
  await log(env, admin.label, "line_test", null, why ? `失敗（${why}）` : "成功");
  return { error_code: why };
}
async function lineUnbind(request, env, url, admin) {
  return treeTables(async () => {
    await unbindLine(env);
    await log(env, admin.label, "line_unbind");
    return { unbound: true };
  });
}

/* ---------------- 匯出、紀錄 ---------------- */

const csvCell = (v) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 避免 Excel 把開頭是 = 的內容當成公式
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const twTime = (iso) => iso ? new Date(new Date(iso).getTime() + 8 * 3_600_000).toISOString().slice(0, 16).replace("T", " ") : "";

async function exportCsv(request, env, url, admin) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.nickname, p.tag, p.status, p.created_at, p.last_seen_at,
            (SELECT COUNT(*) FROM unlocks u WHERE u.player_id = p.id) AS unlocks,
            (SELECT COUNT(DISTINCT species) FROM unlocks u WHERE u.player_id = p.id) AS species,
            (SELECT COUNT(*) FROM unlocks u WHERE u.player_id = p.id AND u.method = 'qr') AS qr_unlocks,
            tm.name AS team_name
     FROM players p
     LEFT JOIN team_members m ON m.player_id = p.id
     LEFT JOIN teams tm ON tm.id = m.team_id
     ORDER BY p.created_at`
  ).all();
  const head = ["暱稱", "標籤", "狀態", "解鎖棵數", "其中掃樹牌", "認識樹種", "隊伍", "加入時間", "最後上線", "玩家編號"];
  const rows = results.map((p) => [
    p.nickname, "#" + p.tag, p.status === "active" ? "正常" : "停權", p.unlocks, p.qr_unlocks, p.species,
    p.team_name || "", twTime(p.created_at), twTime(p.last_seen_at), p.id,
  ]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  await log(env, admin.label, "export", null, `${results.length} 位玩家`);
  const day = twTime(now()).slice(0, 10);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fuxing-players-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}

async function adminLog(request, env) {
  const { results } = await env.DB.prepare(
    "SELECT id, at, label, action, target, detail FROM admin_log ORDER BY id DESC LIMIT 200"
  ).all();
  return { log: results };
}

const ROUTES = {
  "POST /api/admin/logout": logout,
  "GET /api/admin/overview": overview,
  "GET /api/admin/reports": listReports,
  "POST /api/admin/reports/resolve": resolveReport,
  "GET /api/admin/players": listPlayers,
  "POST /api/admin/players/rename": renamePlayer,
  "POST /api/admin/players/status": setPlayerStatus,
  "POST /api/admin/players/delete": removePlayer,
  "GET /api/admin/teams": listTeams,
  "POST /api/admin/teams/rename": renameTeam,
  "POST /api/admin/teams/remove-member": removeMember,
  "POST /api/admin/teams/delete": deleteTeam,
  "GET /api/admin/export": exportCsv,
  "GET /api/admin/log": adminLog,
  "GET /api/admin/fortunes": listFortunes,
  "POST /api/admin/fortunes/save": saveFortune,
  "POST /api/admin/fortunes/enable": enableFortune,
  "POST /api/admin/fortunes/move": moveFortune,
  "POST /api/admin/fortunes/delete": deleteFortune,
  "GET /api/admin/tree-reports": listTreeReports,
  "POST /api/admin/tree-reports/status": setTreeCase,
  "POST /api/admin/tree-plans/save": saveTreePlan,
  "POST /api/admin/tree-plans/delete": deleteTreePlan,
  "POST /api/admin/line/code": lineCode,
  "POST /api/admin/line/test": lineTest,
  "POST /api/admin/line/unbind": lineUnbind,
};

export async function handleAdmin(request, env, url = new URL(request.url)) {
  const key = `${request.method} ${url.pathname}`;
  try {
    if (key === "POST /api/admin/login") return json({ ok: true, ...(await login(request, env)) });
    const handler = ROUTES[key];
    if (!handler) return json({ ok: false, error: "not found" }, 404);
    const admin = await adminAuth(request, env);
    const out = await handler(request, env, url, admin);
    return out instanceof Response ? out : json({ ok: true, ...out });
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.message }, e.status);
    console.error(e);
    return json({ ok: false, error: "伺服器出了點問題，請稍後再試" }, 500);
  }
}
