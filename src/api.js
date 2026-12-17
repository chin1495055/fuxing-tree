// 復興大樹 API（Cloudflare Worker + D1）
// 介面和 public/js/api-mock.js（本機假後端）一樣，前端只要換呼叫方式。
//
//   POST   /api/players        建立玩家 {nickname} → {player, token, recoveryCode}
//   POST   /api/recover        用恢復碼找回帳號 {code} → {player, token, recoveryCode}
//   GET    /api/me             我的資料
//   PATCH  /api/me             改暱稱、改造型 {nickname?, avatar?}
//   DELETE /api/me             刪除我的帳號（連同解鎖紀錄、隊伍成員資格）
//   GET    /api/unlocks        我的解鎖紀錄 {treeId: {method, at}}
//   POST   /api/unlock         解鎖 {treeId, method: "gps"|"qr", key?, species}
//   GET    /api/water          我的澆水狀態 {today, limit, todayTrees, used, bonusTree, days, counts}（bonusTree＝今日主角樹，澆它不算次數）
//   POST   /api/water          幫一棵已認識的樹澆水 {treeId} → {water}（一天幾次見 WATER_PER_DAY）
//   GET    /api/carbon         我的減碳任務 {today, todayItems, todayTree, days}（todayItems＝今天勾了哪些，還沒送是 null）
//   POST   /api/carbon         把今天的減碳行動送給一棵已認識的樹 {treeId, items:[id...]} → {first, carbon}（當天再送＝補勾）
//   POST   /api/teams          建立隊伍 {name}
//   POST   /api/teams/join     加入隊伍 {code}
//   GET    /api/teams/mine     我的隊伍（沒有隊伍回 team: null；含 activity 隊伍動態，只到日期）
//   POST   /api/teams/leave    退出隊伍
//   POST   /api/teams/cheer    給隊友的動態按加油貼圖 {playerId, species, kind: "wow"|"want"|"clap"|"none"} → {team}
//   POST   /api/teams/badge    隊長改隊徽 {shape, split, color, color2, pattern, icon, ribbon}（只能從 public/js/badge.js 的選項挑）→ {team}
//   GET    /api/visits?id=     全校足跡：這棵樹最近 7 天、和全部有幾個人來過（只有人數，沒有名字和時間）
//   POST   /api/reports        檢舉暱稱 {playerId, reason}
//   GET    /api/tree-reports/info?id=  打開回報視窗時問：{info: {left 今天還能回報幾次, plan 學校安排的修剪 {until} 或 null}}
//   POST   /api/tree-reports   回報樹木狀況 {kind, note?, treeId, species, place} 或 {kind, note?, zone} → {sent, again, urgent, notified, plan}（見 src/tree-report.js）
//   POST   /api/line/webhook   LINE 官方帳號的 webhook，只用來綁定通知群組（見 src/line.js）
//   GET    /api/fortunes       大樹靈籤：啟用中的籤（老師在管理頁編輯；不用登入）→ {fortunes: [...]}
//   GET    /api/weather        地圖天氣（北投，中央氣象署資料，伺服器記 10 分鐘；不用登入）→ {weather: {kind, text, temp, rainNow, place, area, station, stationKm, at} | null}
//   GET    /api/health         檢查資料庫連線，回傳 stage
//   GET    /api/dev/qr-links   （只有測試站）取得 QR 樹牌測試連結的驗證碼
//
// 登入方式：建立玩家時發一組 token，手機存著，之後每個請求帶 Authorization: Bearer <token>。
// 伺服器只存 token 和恢復碼的 SHA-256 雜湊，資料庫外洩也拿不到原本的碼。
// 暱稱、隊名的檢查規則和前端共用 public/js/moderation.js，以伺服器的檢查為準。

import { checkName } from "../public/js/moderation.js";
import { dailyFeatured } from "../public/js/daily.js";
import { puzzleOf } from "../public/js/zones.js";
import { BADGE_DEFAULT, cleanBadge } from "../public/js/badge.js";
import { SCHOOL, buildWeather } from "../public/js/weather.js";
import { cleanCarbonItems } from "../public/js/carbon.js";
import { sendTreeReport, treeReportInfo } from "./tree-report.js";
import { lineConfigured, lineWebhook } from "./line.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 個字，去掉容易看錯的 0 O 1 I
const MAX_TEAM = 5;
const UNLOCKS_PER_MINUTE = 20;
// 每人每天可以澆幾次水（每次要澆不同棵）。要改次數：在 wrangler.jsonc 的 vars 加 "WATER_PER_DAY": "3"
// （或 Cloudflare 後台 → Worker → 設定 → 變數），不用改程式；沒設定時用這裡的預設值。
const WATER_PER_DAY = 1;
const waterLimit = (env) => {
  const n = parseInt(env.WATER_PER_DAY, 10);
  return n >= 1 && n <= 20 ? n : WATER_PER_DAY;
};
/** 臺北日期 YYYY-MM-DD（澆水的「一天」、隊伍動態的日期都用這個） */
export const taipeiDay = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
const DEFAULT_AVATAR = { shirt: "#2f7a4f", pants: "#3b4a6b", hat: "none", skin: "#f1c9a0", hair: "short", hairColor: "#3a2a20", acc: "none", back: "none", shoulder: "none", shoes: "none", face: "smile", print: "none" };

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new ApiError(status, message); };

export const now = () => new Date().toISOString();
// 256 可以被 32 整除，所以每個字出現機率相同
export const randCode = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CODE_CHARS[b % 32]).join("");
const randId = (prefix) => prefix + randCode(12).toLowerCase();
const randTag = () => String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));

export async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** QR 樹牌驗證碼：用 QR_SECRET 對樹的編號算 HMAC，取 6 個字。印在樹牌網址的 ?k= 後面。 */
export async function qrKey(secret, treeId) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("tree:" + treeId)));
  return Array.from(sig.slice(0, 6), (b) => CODE_CHARS[b % 32]).join("");
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function readBody(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 8000) fail(413, "送出的資料太大");
  try { return (await request.json()) || {}; } catch { fail(400, "資料格式不正確"); }
}

export const isUnique = (e) => /UNIQUE constraint failed/i.test(String(e?.message || e));
export const parseJson = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

function publicPlayer(row) {
  return {
    id: row.id,
    nickname: row.nickname,
    tag: row.tag,
    avatar: { ...DEFAULT_AVATAR, ...parseJson(row.avatar, {}) },
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function auth(request, env) {
  const m = (request.headers.get("authorization") || "").match(/^Bearer ([A-Z0-9]{20,64})$/);
  if (!m) fail(401, "請先建立角色");
  const row = await env.DB.prepare("SELECT * FROM players WHERE token_hash = ?").bind(await sha256(m[1])).first();
  if (!row) fail(401, "找不到你的帳號。可能已經刪除，或已經在別支手機用恢復碼登入");
  if (row.status !== "active") fail(403, "你的帳號被老師暫停了，請找老師處理");
  return row;
}

export function cleanName(raw, opts) {
  const s = String(raw ?? "").trim();
  const err = checkName(s, opts);
  if (err) fail(400, err);
  return s;
}

// 配件三個位置：back（背上）、acc（手上）、shoulder（肩膀），可以同時各戴一個
// face（表情）、print（衣服圖案）：2026-12-12 積木公仔新增；存在 avatar JSON 裡，不用改資料表
const AVATAR_KEYS = ["shirt", "pants", "hat", "skin", "hair", "hairColor", "acc", "back", "shoulder", "shoes", "face", "print"];
function cleanAvatar(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) fail(400, "造型資料不正確");
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!AVATAR_KEYS.includes(k)) fail(400, "造型資料不正確");
    if (typeof v !== "string" || !/^(#[0-9a-fA-F]{6}|[a-z]{1,16})$/.test(v)) fail(400, "造型資料不正確");
    out[k] = v;
  }
  return out;
}

/* ---------------- 玩家 ---------------- */

async function createPlayer(request, env) {
  const body = await readBody(request);
  const nickname = cleanName(body.nickname);
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = randId("p_"), token = randCode(32), recoveryCode = randCode(8), t = now();
    try {
      await env.DB.prepare(
        `INSERT INTO players (id, token_hash, recovery_hash, nickname, tag, avatar, status, created_at, updated_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      ).bind(id, await sha256(token), await sha256(recoveryCode), nickname, randTag(), JSON.stringify(DEFAULT_AVATAR), t, t, t).run();
      const row = await env.DB.prepare("SELECT * FROM players WHERE id = ?").bind(id).first();
      return { player: publicPlayer(row), token, recoveryCode };
    } catch (e) {
      if (!isUnique(e)) throw e; // 碰到重複的亂數就再產生一次
    }
  }
  fail(500, "建立角色失敗，請再試一次");
}

async function recover(request, env) {
  const body = await readBody(request);
  const code = String(body.code ?? "").toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{8}$/.test(code)) fail(400, "恢復碼是 8 個英文或數字");
  const row = await env.DB.prepare("SELECT * FROM players WHERE recovery_hash = ?").bind(await sha256(code)).first();
  if (!row) fail(404, "找不到這組恢復碼，請檢查有沒有打錯");
  if (row.status !== "active") fail(403, "這個帳號被老師暫停了，請找老師處理");
  // 發一組新的 token：舊手機上的登入會失效
  const token = randCode(32), t = now();
  await env.DB.prepare("UPDATE players SET token_hash = ?, updated_at = ?, last_seen_at = ? WHERE id = ?")
    .bind(await sha256(token), t, t, row.id).run();
  return { player: publicPlayer(row), token, recoveryCode: code };
}

async function getMe(request, env) {
  const me = await auth(request, env);
  await env.DB.prepare("UPDATE players SET last_seen_at = ? WHERE id = ?").bind(now(), me.id).run();
  return { player: publicPlayer(me) };
}

async function updateMe(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  let nickname = me.nickname;
  let avatar = parseJson(me.avatar, {});
  if (body.nickname !== undefined) nickname = cleanName(body.nickname);
  if (body.avatar !== undefined) avatar = { ...DEFAULT_AVATAR, ...avatar, ...cleanAvatar(body.avatar) };
  await env.DB.prepare("UPDATE players SET nickname = ?, avatar = ?, updated_at = ? WHERE id = ?")
    .bind(nickname, JSON.stringify(avatar), now(), me.id).run();
  const row = await env.DB.prepare("SELECT * FROM players WHERE id = ?").bind(me.id).first();
  return { player: publicPlayer(row) };
}

/** 真的刪除一個玩家：先處理隊伍（隊長交接／解散），再刪解鎖紀錄和玩家本身。檢舉紀錄只留 id。 */
export async function deletePlayer(env, playerId) {
  await leaveTeamOf(env, playerId);
  // 新功能的資料表：資料庫還沒跑到那一版（沒有這張表）時跳過，刪帳號不能因此失敗
  for (const sql of ["DELETE FROM cheers WHERE from_id = ?1 OR to_id = ?1", "DELETE FROM waterings WHERE player_id = ?1", "DELETE FROM carbon WHERE player_id = ?1",
    "UPDATE tree_reports SET player_id = NULL WHERE player_id = ?1"]) { // 樹木回報保留內容，只拿掉是誰回報的
    try { await env.DB.prepare(sql).bind(playerId).run(); }
    catch (e) { if (!/no such table/i.test(String(e?.message || e))) throw e; }
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM unlocks WHERE player_id = ?").bind(playerId),
    env.DB.prepare("DELETE FROM players WHERE id = ?").bind(playerId),
  ]);
}

async function deleteMe(request, env) {
  const me = await auth(request, env);
  await deletePlayer(env, me.id);
  return { deleted: true };
}

/* ---------------- 解鎖 ---------------- */

async function getUnlocks(request, env) {
  const me = await auth(request, env);
  const { results } = await env.DB.prepare("SELECT tree_id, method, created_at FROM unlocks WHERE player_id = ?").bind(me.id).all();
  const unlocks = {};
  for (const r of results) unlocks[r.tree_id] = { method: r.method, at: r.created_at };
  return { unlocks };
}

async function unlock(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const treeId = String(body.treeId ?? "");
  const method = body.method;
  const species = String(body.species ?? "").trim();
  if (!/^[A-Za-z0-9]{1,16}$/.test(treeId)) fail(400, "樹的編號不正確");
  if (method !== "gps" && method !== "qr") fail(400, "解鎖方式不正確");
  if (!species || [...species].length > 20) fail(400, "樹種名稱不正確");

  if (method === "qr") {
    if (!env.QR_SECRET) fail(500, "伺服器還沒設定 QR 金鑰，請通知老師");
    const key = String(body.key ?? "").toUpperCase();
    if (key !== await qrKey(env.QR_SECRET, treeId)) fail(400, "這個樹牌連結不正確，請重新掃描");
  }

  const existing = await env.DB.prepare("SELECT method, created_at FROM unlocks WHERE player_id = ? AND tree_id = ?").bind(me.id, treeId).first();
  if (existing) return { first: false, unlock: { method: existing.method, at: existing.created_at } };

  const since = new Date(Date.now() - 60_000).toISOString();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM unlocks WHERE player_id = ? AND created_at > ?").bind(me.id, since).first();
  if (recent.n >= UNLOCKS_PER_MINUTE) fail(429, "解鎖得太快了，休息一下再試");

  const t = now();
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO unlocks (player_id, tree_id, species, method, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(me.id, treeId, species, method, t).run();
  if (!res.meta?.changes) {
    const row = await env.DB.prepare("SELECT method, created_at FROM unlocks WHERE player_id = ? AND tree_id = ?").bind(me.id, treeId).first();
    return { first: false, unlock: { method: row.method, at: row.created_at } };
  }
  return { first: true, unlock: { method, at: t } };
}

/* ---------------- 澆水 ---------------- */
// 規則：只能澆自己認識的樹；一天（臺北時間）最多 waterLimit 次，同一棵一天只算一次。
// 今日主角樹（public/js/daily.js）是加碼：澆它不佔當天的次數。
// 「站在樹旁 5 公尺內」由前端用 GPS 判斷（跟定位解鎖一樣，伺服器拿不到位置）。

async function waterStatus(env, playerId) {
  const today = taipeiDay(), bonusTree = dailyFeatured(today);
  const { results } = await env.DB.prepare("SELECT tree_id, day FROM waterings WHERE player_id = ?").bind(playerId).all();
  const counts = {}, days = new Set(), todayTrees = [];
  for (const r of results) {
    counts[r.tree_id] = (counts[r.tree_id] || 0) + 1;
    days.add(r.day);
    if (r.day === today) todayTrees.push(r.tree_id);
  }
  const used = todayTrees.filter((id) => id !== bonusTree).length;
  return { today, limit: waterLimit(env), todayTrees, used, bonusTree, days: days.size, counts };
}

async function getWater(request, env) {
  const me = await auth(request, env);
  return { water: await waterStatus(env, me.id) };
}

async function water(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const treeId = String(body.treeId ?? "");
  if (!/^[A-Za-z0-9]{1,16}$/.test(treeId)) fail(400, "樹的編號不正確");
  const known = await env.DB.prepare("SELECT 1 AS ok FROM unlocks WHERE player_id = ? AND tree_id = ?").bind(me.id, treeId).first();
  if (!known) fail(400, "要先認識這棵樹，才能幫它澆水");
  const day = taipeiDay(), limit = waterLimit(env);
  const again = await env.DB.prepare("SELECT 1 AS ok FROM waterings WHERE player_id = ? AND day = ? AND tree_id = ?").bind(me.id, day, treeId).first();
  if (again) fail(409, "這棵樹今天已經澆過水了，明天再來");
  let res;
  try {
    // 次數檢查和寫入在同一句：同時按兩下也不會超過上限
    // 今日主角樹不算次數（limit 給一個不會到的大數）；其他樹只數「不是今日主角樹」的筆數
    const bonus = dailyFeatured(day);
    res = await env.DB.prepare(
      `INSERT INTO waterings (player_id, tree_id, day, created_at)
       SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM waterings WHERE player_id = ? AND day = ? AND tree_id != ?) < ?`
    ).bind(me.id, treeId, day, now(), me.id, day, bonus, treeId === bonus ? 1e9 : limit).run();
  } catch (e) {
    if (isUnique(e)) fail(409, "這棵樹今天已經澆過水了，明天再來");
    throw e;
  }
  if (!res.meta?.changes) fail(409, limit > 1 ? `今天的 ${limit} 次澆水都用完了，明天再來` : "今天已經澆過水了，明天再來");
  return { watered: true, water: await waterStatus(env, me.id) };
}

/* ---------------- 減碳任務 ---------------- */
// 規則：一人一天（臺北時間）一張；送給自己認識過的樹，不用站在樹旁；當天再送＝補勾（改勾選內容，送給的樹不變）。
// 自己勾的沒辦法驗證：伺服器只檢查格式，不排名；紀錄只有老師的管理頁看得到統計。

async function carbonStatus(env, playerId) {
  const today = taipeiDay();
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS days, MAX(CASE WHEN day = ?2 THEN items END) AS items, MAX(CASE WHEN day = ?2 THEN tree_id END) AS tree FROM carbon WHERE player_id = ?1"
  ).bind(playerId, today).first();
  return { today, todayItems: r?.items ? r.items.split(",") : null, todayTree: r?.tree || null, days: r?.days || 0 };
}

async function getCarbon(request, env) {
  const me = await auth(request, env);
  return { carbon: await carbonStatus(env, me.id) };
}

async function sendCarbon(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const treeId = String(body.treeId ?? "");
  if (!/^[A-Za-z0-9]{1,16}$/.test(treeId)) fail(400, "樹的編號不正確");
  const items = cleanCarbonItems(body.items);
  if (!items) fail(400, "至少要勾一項今天做到的事");
  const known = await env.DB.prepare("SELECT 1 AS ok FROM unlocks WHERE player_id = ? AND tree_id = ?").bind(me.id, treeId).first();
  if (!known) fail(400, "要先認識這棵樹，才能把減碳行動送給它");
  const day = taipeiDay(), t = now();
  // 同一句完成「沒有就新增、有就補勾」：同時按兩下也只會有一張
  const res = await env.DB.prepare(
    `INSERT INTO carbon (player_id, day, tree_id, items, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
     ON CONFLICT (player_id, day) DO UPDATE SET items = excluded.items, updated_at = excluded.updated_at
     RETURNING created_at = updated_at AS first`
  ).bind(me.id, day, treeId, items.join(","), t).first();
  return { first: !!res?.first, carbon: await carbonStatus(env, me.id) };
}

/* ---------------- 隊伍 ---------------- */

async function teamView(env, teamId, meId) {
  const team = await env.DB.prepare("SELECT * FROM teams WHERE id = ?").bind(teamId).first();
  if (!team) return null;
  const { results: members } = await env.DB.prepare(
    `SELECT p.id, p.nickname, p.tag, p.avatar, m.joined_at FROM team_members m JOIN players p ON p.id = m.player_id
     WHERE m.team_id = ? ORDER BY m.joined_at`
  ).bind(teamId).all();
  // 隊伍拼圖：全隊認識過的樹落在校園 9 塊的哪幾塊（只回傳每塊的數量，不回傳是誰、哪一棵）
  const { results: treeRows } = await env.DB.prepare(
    `SELECT DISTINCT u.tree_id FROM unlocks u JOIN team_members m ON m.player_id = u.player_id WHERE m.team_id = ?`
  ).bind(teamId).all();
  const { results: sp } = await env.DB.prepare(
    `SELECT DISTINCT u.player_id, u.species FROM unlocks u JOIN team_members m ON m.player_id = u.player_id WHERE m.team_id = ?`
  ).bind(teamId).all();
  const speciesOf = {};
  for (const r of sp) (speciesOf[r.player_id] ||= []).push(r.species);
  // 隊伍動態：隊友加入隊伍之後「第一次認識」的樹種，最新 20 筆。
  // 隱私：只給日期（臺北時間，到「哪一天」為止），不給幾點幾分、也不給是哪一棵樹，
  // 避免隊友從「幾分鐘前在某棵樹」推出某人現在的位置。
  const { results: acts } = await env.DB.prepare(
    `SELECT u.player_id, u.species, MIN(u.created_at) AS at, MAX(m.joined_at) AS joined
       FROM unlocks u JOIN team_members m ON m.player_id = u.player_id
      WHERE m.team_id = ?
      GROUP BY u.player_id, u.species
     HAVING at >= joined
      ORDER BY at DESC LIMIT 20`
  ).bind(teamId).all();
  const nameOf = Object.fromEntries(members.map((m) => [m.id, m]));
  // 加油貼圖：只算現在還在隊上的人按的。資料表還沒建（沒跑 0004）時當作沒有，隊伍頁照常顯示
  const cheerOf = {};
  try {
    const { results: ch } = await env.DB.prepare(
      `SELECT c.from_id, c.to_id, c.species, c.kind FROM cheers c
         JOIN team_members a ON a.player_id = c.from_id AND a.team_id = ?
         JOIN team_members b ON b.player_id = c.to_id AND b.team_id = ?`
    ).bind(teamId, teamId).all();
    for (const c of ch) {
      const k = c.to_id + "|" + c.species, o = (cheerOf[k] ||= { counts: {}, mine: null });
      o.counts[c.kind] = (o.counts[c.kind] || 0) + 1;
      if (c.from_id === meId) o.mine = c.kind;
    }
  } catch { /* 還沒有 cheers 資料表 */ }
  const settings = { maxMembers: MAX_TEAM, ...parseJson(team.settings, {}) };
  return {
    id: team.id,
    name: team.name,
    code: team.code,
    ownerId: team.owner_id,
    settings,
    badge: cleanBadge(settings.badge) || { ...BADGE_DEFAULT },
    puzzle: puzzleOf(treeRows.map((r) => r.tree_id)),
    members: members.map((m) => ({
      id: m.id, nickname: m.nickname, tag: m.tag, self: m.id === meId, species: speciesOf[m.id] || [],
      avatar: { ...DEFAULT_AVATAR, ...parseJson(m.avatar, {}) },
    })),
    activity: acts.filter((a) => nameOf[a.player_id]).map((a) => ({
      playerId: a.player_id, nickname: nameOf[a.player_id].nickname, tag: nameOf[a.player_id].tag,
      self: a.player_id === meId, species: a.species, day: taipeiDay(Date.parse(a.at)),
      cheers: cheerOf[a.player_id + "|" + a.species]?.counts || {}, myCheer: cheerOf[a.player_id + "|" + a.species]?.mine || null,
    })),
    goals: [],
    createdAt: team.created_at,
  };
}

async function myTeamId(env, playerId) {
  const row = await env.DB.prepare("SELECT team_id FROM team_members WHERE player_id = ?").bind(playerId).first();
  return row?.team_id || null;
}

async function createTeam(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const name = cleanName(body.name, { label: "隊名", max: 10 });
  if (await myTeamId(env, me.id)) fail(409, "你已經在一個隊伍裡了，要先退出才能建立新隊伍");
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randId("t_"), code = randCode(6), t = now();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO teams (id, name, code, owner_id, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(id, name, code, me.id, JSON.stringify({ maxMembers: MAX_TEAM }), t),
        env.DB.prepare("INSERT INTO team_members (player_id, team_id, joined_at) VALUES (?, ?, ?)").bind(me.id, id, t),
      ]);
      return { team: await teamView(env, id, me.id) };
    } catch (e) {
      if (!isUnique(e)) throw e;
      if (await myTeamId(env, me.id)) fail(409, "你已經在一個隊伍裡了，要先退出才能建立新隊伍");
    }
  }
  fail(500, "建立隊伍失敗，請再試一次");
}

async function joinTeam(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const code = String(body.code ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) fail(400, "邀請碼是 6 個英文或數字");
  if (await myTeamId(env, me.id)) fail(409, "你已經在一個隊伍裡了，要先退出才能加入別的隊伍");
  const team = await env.DB.prepare("SELECT * FROM teams WHERE code = ?").bind(code).first();
  if (!team) fail(404, "找不到這個邀請碼，請檢查有沒有打錯");
  const max = { maxMembers: MAX_TEAM, ...parseJson(team.settings, {}) }.maxMembers;
  let res;
  try {
    // 人數檢查和加入寫在同一句，兩個人同時加入也不會超過上限
    res = await env.DB.prepare(
      `INSERT INTO team_members (player_id, team_id, joined_at)
       SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM team_members WHERE team_id = ?) < ?`
    ).bind(me.id, team.id, now(), team.id, max).run();
  } catch (e) {
    if (isUnique(e)) fail(409, "你已經在一個隊伍裡了，要先退出才能加入別的隊伍");
    throw e;
  }
  if (!res.meta?.changes) fail(409, "這個隊伍已經滿了");
  return { team: await teamView(env, team.id, me.id) };
}

async function getMyTeam(request, env) {
  const me = await auth(request, env);
  const teamId = await myTeamId(env, me.id);
  return { team: teamId ? await teamView(env, teamId, me.id) : null };
}

/** 讓玩家離開隊伍；隊長離開時交給最早加入的隊員，沒人了就解散 */
export async function leaveTeamOf(env, playerId) {
  const teamId = await myTeamId(env, playerId);
  if (!teamId) return;
  const team = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(teamId).first();
  await env.DB.prepare("DELETE FROM team_members WHERE player_id = ?").bind(playerId).run();
  const next = await env.DB.prepare("SELECT player_id FROM team_members WHERE team_id = ? ORDER BY joined_at LIMIT 1").bind(teamId).first();
  if (!next) await env.DB.prepare("DELETE FROM teams WHERE id = ?").bind(teamId).run();
  else if (team?.owner_id === playerId) await env.DB.prepare("UPDATE teams SET owner_id = ? WHERE id = ?").bind(next.player_id, teamId).run();
}

/** 給隊友加油：對隊伍動態裡隊友「認識了某樹種」按一個預設貼圖。kind="none" 是收回。不能打字、不能按自己的。 */
const CHEERS = ["wow", "want", "clap"];
async function cheer(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const to = String(body.playerId ?? ""), species = String(body.species ?? "").trim(), kind = body.kind;
  if (!/^p_[a-z0-9]{12}$/.test(to)) fail(400, "隊友不正確");
  if (!species || [...species].length > 20) fail(400, "樹種名稱不正確");
  if (kind !== "none" && !CHEERS.includes(kind)) fail(400, "貼圖不正確");
  if (to === me.id) fail(400, "不能幫自己加油");
  const teamId = await myTeamId(env, me.id);
  if (!teamId || teamId !== await myTeamId(env, to)) fail(403, "只能幫同一隊的隊友加油");
  const has = await env.DB.prepare("SELECT 1 AS ok FROM unlocks WHERE player_id = ? AND species = ?").bind(to, species).first();
  if (!has) fail(404, "找不到這則動態");
  if (kind === "none") {
    await env.DB.prepare("DELETE FROM cheers WHERE from_id = ? AND to_id = ? AND species = ?").bind(me.id, to, species).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO cheers (from_id, to_id, species, kind, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (from_id, to_id, species) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at`
    ).bind(me.id, to, species, kind, now()).run();
  }
  return { team: await teamView(env, teamId, me.id) };
}

/** 隊長改隊徽：存在 teams.settings（JSON）裡，不用改資料表 */
async function setBadge(request, env) {
  const me = await auth(request, env);
  const badge = cleanBadge(await readBody(request));
  if (!badge) fail(400, "隊徽資料不正確");
  const teamId = await myTeamId(env, me.id);
  if (!teamId) fail(404, "你還沒有隊伍");
  const team = await env.DB.prepare("SELECT owner_id, settings FROM teams WHERE id = ?").bind(teamId).first();
  if (team.owner_id !== me.id) fail(403, "只有隊長可以改隊徽");
  const settings = { ...parseJson(team.settings, {}), badge };
  await env.DB.prepare("UPDATE teams SET settings = ? WHERE id = ?").bind(JSON.stringify(settings), teamId).run();
  return { team: await teamView(env, teamId, me.id) };
}

/* ---------------- 全校足跡 ---------------- */
// 樹卡片上的「這週有幾個人來看過這棵樹」：最近 7 天在這棵樹解鎖或澆水的不同玩家人數。
// 只給人數，不給名字、時間，也不分是不是你的隊友。
async function visits(request, env, url) {
  await auth(request, env);
  const id = url.searchParams.get("id") || "";
  if (!/^[A-Za-z0-9]{1,16}$/.test(id)) fail(400, "樹的編號不正確");
  const since = new Date(Date.now() - 7 * 864e5).toISOString(), sinceDay = taipeiDay(Date.now() - 6 * 864e5);
  const count = async (withWater, from) => {
    const sql = withWater
      ? `SELECT COUNT(*) AS n FROM (SELECT player_id FROM unlocks WHERE tree_id = ?1 AND created_at >= ?2
           UNION SELECT player_id FROM waterings WHERE tree_id = ?1 AND day >= ?3)`
      : "SELECT COUNT(*) AS n FROM unlocks WHERE tree_id = ?1 AND created_at >= ?2";
    const st = env.DB.prepare(sql);
    return (await (withWater ? st.bind(id, from[0], from[1]) : st.bind(id, from[0])).first()).n;
  };
  let week, total;
  try { week = await count(true, [since, sinceDay]); total = await count(true, ["", ""]); }
  catch (e) {
    if (!/no such table/i.test(String(e?.message || e))) throw e;
    week = await count(false, [since]); total = await count(false, [""]); // 還沒有澆水資料表
  }
  return { visits: { week, total } };
}

async function leaveTeam(request, env) {
  const me = await auth(request, env);
  await leaveTeamOf(env, me.id);
  return { left: true };
}

/* ---------------- 檢舉 ---------------- */

async function report(request, env) {
  const me = await auth(request, env);
  const body = await readBody(request);
  const target = String(body.playerId ?? "");
  const reason = body.reason;
  if (!/^p_[a-z0-9]{12}$/.test(target)) fail(400, "檢舉對象不正確");
  if (reason !== "nickname") fail(400, "檢舉原因不正確");
  if (target === me.id) fail(400, "不能檢舉自己");
  const dup = await env.DB.prepare("SELECT 1 FROM reports WHERE reporter_id = ? AND target_id = ? AND status = 'open'").bind(me.id, target).first();
  if (!dup) {
    await env.DB.prepare("INSERT INTO reports (id, reporter_id, target_id, reason, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)")
      .bind(randId("r_"), me.id, target, reason, now()).run();
  }
  return { reported: true };
}

/* ---------------- 大樹靈籤 ---------------- */

/** 資料庫的一列 → 前端用的格式（跟 public/js/fortune.js 的 FORTUNES 一樣） */
export function fortuneOut(r) {
  return {
    id: r.id, grade: r.grade, species: r.species, poem: parseJson(r.poem, []), study: r.study, friend: r.friend, mood: r.mood,
    task: r.task, color: [r.color_name, r.color_hex],
  };
}

/** 啟用中的籤（照老師排的順序）。不用登入：內容是公開的祝福，沒有個人資料。
    學生端拿到後自己用「玩家編號＋日期」挑一支，伺服器不記誰抽了什麼。 */
async function getFortunes(request, env) {
  let results = [];
  try {
    ({ results } = await env.DB.prepare("SELECT * FROM fortunes WHERE enabled = 1 ORDER BY sort, id").all());
  } catch { return { fortunes: [] }; } // 還沒跑 0005_fortunes.sql：前端改用內建的籤
  return { fortunes: results.map(fortuneOut) };
}

/* ---------------- 地圖天氣 ---------------- */
// 伺服器代學生向中央氣象署查（金鑰 CWA_KEY 放在 Worker 的 Secret，不進網頁），查到的結果記 10 分鐘：
// 全校同時打開也只會查一次。查不到時用 3 小時內最後一次成功的結果；再沒有就回 null（地圖維持晴天）。
const CWA = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/";
const WX_FRESH = 10 * 60e3, WX_STALE = 3 * 3600e3;
let wxMemo = null; // { at, weather }
export const resetWeatherCache = () => { wxMemo = null; }; // 測試用

async function cwaJson(id, key, params = "") {
  const res = await fetch(`${CWA}${id}?Authorization=${encodeURIComponent(key)}&format=JSON${params}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`CWA ${id} ${res.status}`);
  return res.json();
}

async function getWeather(request, env) {
  if (!env.CWA_KEY) return { weather: null, reason: "no-key" };
  const t = Date.now();
  if (wxMemo && t - wxMemo.at < WX_FRESH) return { weather: wxMemo.weather };
  const [fc, rain] = await Promise.allSettled([
    cwaJson("F-D0047-061", env.CWA_KEY, `&LocationName=${encodeURIComponent(SCHOOL.town)}`),
    cwaJson("O-A0002-001", env.CWA_KEY),
  ]);
  let weather = null;
  try { weather = buildWeather(fc.value, rain.value, t); } catch (e) { console.error("weather parse", e); }
  if (weather) {
    weather.at = new Date(t).toISOString();
    wxMemo = { at: t, weather };
    return { weather };
  }
  console.error("weather fetch", fc.reason || "", rain.reason || "");
  if (wxMemo && t - wxMemo.at < WX_STALE) return { weather: wxMemo.weather };
  return { weather: null, reason: "unavailable" };
}

/* ---------------- 其他 ---------------- */

async function health(request, env) {
  const row = await env.DB.prepare("SELECT 1 AS ok").first();
  let schema = null;
  try { schema = (await env.DB.prepare("SELECT MAX(version) AS v FROM schema_version").first())?.v ?? null; } catch { /* 還沒建表 */ }
  return { stage: env.STAGE || "production", db: row?.ok === 1, schema, qrSecret: Boolean(env.QR_SECRET), adminPassword: Boolean(env.ADMIN_PASSWORD), cwaKey: Boolean(env.CWA_KEY), line: lineConfigured(env), waterPerDay: waterLimit(env), time: now() };
}

async function devQrLinks(request, env, url) {
  if (env.STAGE !== "test") fail(404, "not found");
  if (!env.QR_SECRET) fail(500, "測試站還沒設定 QR_SECRET");
  const ids = (url.searchParams.get("ids") || "").split(",").filter((id) => /^[A-Za-z0-9]{1,16}$/.test(id)).slice(0, 50);
  const links = {};
  for (const id of ids) links[id] = await qrKey(env.QR_SECRET, id);
  return { links };
}

const ROUTES = {
  "POST /api/players": createPlayer,
  "POST /api/recover": recover,
  "GET /api/me": getMe,
  "PATCH /api/me": updateMe,
  "DELETE /api/me": deleteMe,
  "GET /api/unlocks": getUnlocks,
  "POST /api/unlock": unlock,
  "GET /api/water": getWater,
  "POST /api/water": water,
  "GET /api/carbon": getCarbon,
  "POST /api/carbon": sendCarbon,
  "POST /api/teams": createTeam,
  "POST /api/teams/join": joinTeam,
  "GET /api/teams/mine": getMyTeam,
  "POST /api/teams/leave": leaveTeam,
  "POST /api/teams/cheer": cheer,
  "POST /api/teams/badge": setBadge,
  "GET /api/visits": visits,
  "POST /api/reports": report,
  "GET /api/tree-reports/info": treeReportInfo,
  "POST /api/tree-reports": sendTreeReport,
  "POST /api/line/webhook": lineWebhook,
  "GET /api/fortunes": getFortunes,
  "GET /api/weather": getWeather,
  "GET /api/health": health,
  "GET /api/dev/qr-links": devQrLinks,
};

export async function handleApi(request, env, url = new URL(request.url)) {
  const handler = ROUTES[`${request.method} ${url.pathname}`];
  if (!handler) return json({ ok: false, error: "not found" }, 404);
  try {
    return json({ ok: true, ...(await handler(request, env, url)) });
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.message }, e.status);
    console.error(e);
    return json({ ok: false, error: "伺服器出了點問題，請稍後再試" }, 500);
  }
}
