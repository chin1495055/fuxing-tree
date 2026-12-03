// 老師管理頁的 API（/api/admin/*）
// 登入方式：共用管理密碼（Cloudflare 上的 Secret：ADMIN_PASSWORD）＋登入時填的稱呼。
// 稱呼會記在操作紀錄（admin_log），用來分辨是哪位老師做的操作。
//
//   POST /api/admin/login                 {password, name} → {token, expiresAt, name}
//   POST /api/admin/logout
//   GET  /api/admin/overview              人數、解鎖數、隊伍數、待處理檢舉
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

import { ApiError, fail, json, now, randCode, sha256, readBody, cleanName, leaveTeamOf, deletePlayer } from "./api.js";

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
  return { overview: r, stage: env.STAGE || "production" };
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
