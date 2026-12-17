// LINE 通知（Messaging API）：把緊急的樹木回報傳到管理員的 LINE 群組。
//
// 金鑰放在 Worker 的 Secret（不進程式碼、不進資料庫）：
//   LINE_TOKEN   Messaging API 的 Channel access token (long-lived)
//   LINE_SECRET  Channel secret，用來確認 webhook 真的是 LINE 送來的
// 要傳到哪個群組存在資料表 app_settings（line_target）。綁定方式：管理頁產生綁定碼 →
// 把官方帳號加進群組 → 在群組裡輸入「綁定 XXXXXX」。機器人只認這句話，群組裡的其他訊息不看、不存。

import { fail, now, parseJson, randCode } from "./api.js";

const API = "https://api.line.me/v2/bot";
const BIND_MINUTES = 10;

export const lineConfigured = (env) => Boolean(env.LINE_TOKEN && env.LINE_SECRET);

/* ---------------- 設定值 ---------------- */
async function getSetting(env, key) {
  const r = await env.DB.prepare("SELECT value FROM app_settings WHERE key = ?").bind(key).first();
  return r ? parseJson(r.value, null) : null;
}
async function setSetting(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).bind(key, JSON.stringify(value), now()).run();
}
async function dropSetting(env, key) {
  await env.DB.prepare("DELETE FROM app_settings WHERE key = ?").bind(key).run();
}

/* ---------------- 給管理頁用 ---------------- */
export async function lineStatus(env) {
  const t = await getSetting(env, "line_target");
  return { configured: lineConfigured(env), target: t ? { type: t.type, name: t.name, at: t.at } : null };
}

export async function newBindCode(env) {
  if (!lineConfigured(env)) fail(400, "還沒在 Cloudflare 設定 LINE_TOKEN 和 LINE_SECRET");
  const code = randCode(6), expiresAt = new Date(Date.now() + BIND_MINUTES * 60_000).toISOString();
  await setSetting(env, "line_bind", { code, expiresAt });
  return { code, expiresAt };
}

export async function unbindLine(env) {
  await dropSetting(env, "line_target");
  await dropSetting(env, "line_bind");
}

/* ---------------- 送訊息 ---------------- */
async function callLine(env, path, body) {
  return fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: "Bearer " + env.LINE_TOKEN, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
}

/** 傳一則文字到綁定的群組。成功回傳 null，失敗回傳原因（代碼，文字說明在管理頁）。不會丟錯。 */
export async function pushLine(env, text) {
  if (!lineConfigured(env)) return "no-config";
  try {
    const target = await getSetting(env, "line_target");
    if (!target) return "no-target";
    const res = await callLine(env, "/message/push", { to: target.id, messages: [{ type: "text", text }] });
    if (res.ok) return null;
    console.error("line push", res.status, await res.text().catch(() => ""));
    return "line-" + res.status; // 401 金鑰不對、400 群組不在了、429 這個月的則數用完
  } catch (e) {
    console.error("line push", e);
    return "network";
  }
}

/* ---------------- webhook：綁定群組 ---------------- */
async function validSignature(secret, raw, signature) {
  let sig;
  try { sig = Uint8Array.from(atob(signature || ""), (c) => c.charCodeAt(0)); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, raw);
}

async function groupName(env, src) {
  if (src.type !== "group") return src.type === "user" ? "個人聊天" : "多人聊天室";
  try {
    const res = await callLine(env, `/group/${src.groupId}/summary`);
    if (res.ok) return String((await res.json()).groupName || "").slice(0, 60) || "LINE 群組";
  } catch { /* 拿不到名字不影響綁定 */ }
  return "LINE 群組";
}

async function reply(env, replyToken, text) {
  if (!replyToken) return;
  try { await callLine(env, "/message/reply", { replyToken, messages: [{ type: "text", text }] }); } // 回覆不算在每月則數裡
  catch (e) { console.error("line reply", e); }
}

async function bindFrom(env, ev) {
  const m = ev.type === "message" && ev.message?.type === "text" && String(ev.message.text).trim().match(/^綁定\s*([A-Za-z0-9]{6})$/);
  const src = ev.source || {}, id = src.groupId || src.roomId || src.userId;
  if (!m || !id) return;
  const bind = await getSetting(env, "line_bind");
  if (!bind || bind.expiresAt < now() || bind.code !== m[1].toUpperCase()) {
    return reply(env, ev.replyToken, "綁定碼不正確或已經過期，請到管理頁重新產生一組。");
  }
  const name = await groupName(env, src);
  await setSetting(env, "line_target", { id, type: src.type, name, at: now() });
  await dropSetting(env, "line_bind"); // 一組只能用一次
  await env.DB.prepare("INSERT INTO admin_log (at, label, action, target, detail, ip_hash) VALUES (?, 'LINE', 'line_bind', NULL, ?, NULL)").bind(now(), name).run();
  return reply(env, ev.replyToken, `綁定成功！${env.STAGE === "test" ? "（測試站）" : ""}之後有人回報砍樹或樹倒，會通知到這裡。`);
}

export async function lineWebhook(request, env) {
  if (!lineConfigured(env)) fail(503, "LINE 還沒設定");
  const raw = await request.arrayBuffer();
  if (!(await validSignature(env.LINE_SECRET, raw, request.headers.get("x-line-signature")))) fail(401, "簽章不正確");
  const body = parseJson(new TextDecoder().decode(raw), {});
  for (const ev of Array.isArray(body.events) ? body.events : []) {
    try { await bindFrom(env, ev); } catch (e) { console.error("line webhook", e); } // 一律回 200，LINE 才不會一直重送
  }
  return { received: true };
}
