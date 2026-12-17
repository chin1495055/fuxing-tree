// 樹木回報（學生端）：POST /api/tree-reports、GET /api/tree-reports/info
// 規則：
// - 同一棵樹還沒處理完的回報併成同一件；不知道是哪棵樹時，用「區域＋狀況」合併。
// - 有人砍樹、樹倒了會推播 LINE；其他狀況只進管理頁。
// - 同一件剛推播過就不重複推（待處理 30 分鐘、處理中 12 小時），全部加起來 24 小時最多推 PUSH_PER_DAY 件，
//   免得被亂按用光 LINE 每月的免費則數。
// - 管理員標成「學校安排的修剪」的樹，在期限內回報「有人在砍樹」只記錄、不推播。
// - 每人每天最多回報 REPORTS_PER_DAY 次。LINE 訊息不放回報人的暱稱，管理頁才看得到。

import { auth, fail, isUnique, now, randCode, readBody, taipeiDay } from "./api.js";
import { pushLine } from "./line.js";
import { REPORTS_PER_DAY, cleanTreeReport, isUrgent, reportKindName } from "../public/js/tree-report.js";

const REPUSH_MS = { open: 30 * 60_000, doing: 12 * 3_600_000 };
const PUSH_PER_DAY = 10;

/** 資料庫還沒跑 0007_tree_reports.sql 時，給看得懂的訊息 */
export const noTable = (e) => /no such table/i.test(String(e?.message || e));
async function needTables(fn) {
  try { return await fn(); }
  catch (e) { if (noTable(e)) fail(503, "回報功能還在準備中，請直接告訴附近的老師"); throw e; }
}

/** 這棵樹現在有沒有學校安排的修剪 → {until} 或 null */
async function activePlan(env, treeId) {
  const r = await env.DB.prepare("SELECT until_day FROM tree_plans WHERE tree_id = ? AND until_day >= ?").bind(treeId, taipeiDay()).first();
  return r ? { until: r.until_day } : null;
}

async function usedToday(env, playerId) {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM tree_reports WHERE player_id = ? AND day = ?").bind(playerId, taipeiDay()).first()).n;
}

/** 打開回報視窗時問一次：今天還能回報幾次、這棵樹有沒有安排修剪 */
export async function treeReportInfo(request, env, url) {
  const me = await auth(request, env);
  const id = url.searchParams.get("id") || "";
  if (id && !/^[A-Za-z0-9]{1,16}$/.test(id)) fail(400, "樹的編號不正確");
  return needTables(async () => ({
    info: { left: Math.max(0, REPORTS_PER_DAY - await usedToday(env, me.id)), plan: id ? await activePlan(env, id) : null },
  }));
}

const twClock = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(5, 16).replace("-", "/").replace("T", " ");

/** 推播一件。回傳 true＝管理員有收到 LINE（這次推的，或剛才已經推過）。 */
async function pushCase(env, c, note, origin) {
  const before = new Date(Date.now() - (REPUSH_MS[c.status] || REPUSH_MS.open)).toISOString();
  if (c.notified_at && c.notified_at >= before) return true;
  const saveError = (why) => env.DB.prepare("UPDATE tree_cases SET notify_error = ? WHERE id = ?").bind(why, c.id).run();
  const day = new Date(Date.now() - 86_400_000).toISOString();
  const sent = (await env.DB.prepare("SELECT COUNT(*) AS n FROM tree_cases WHERE notified_at >= ?").bind(day).first()).n;
  if (sent >= PUSH_PER_DAY) { await saveError("cap"); return false; }
  // 先搶到「這次由我推」再送：兩個人同時回報也只會推一則
  const t = now();
  const got = await env.DB.prepare("UPDATE tree_cases SET notified_at = ?, notify_error = NULL WHERE id = ? AND (notified_at IS NULL OR notified_at < ?)").bind(t, c.id, before).run();
  if (!got.meta?.changes) return true;
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM tree_reports WHERE case_id = ?").bind(c.id).first()).n;
  const why = await pushLine(env, [
    `${env.STAGE === "test" ? "【測試站】" : ""}🚨 ${reportKindName(c.kind)}`,
    c.tree_id ? `樹：${c.species}（423301-${c.tree_id}）` : "樹：回報人不確定是哪一棵",
    `位置：${c.place}`,
    `時間：${twClock()}${n > 1 ? `（第 ${n} 次回報）` : ""}`,
    ...(note ? [`說明：${note}`] : []),
    `到管理頁處理：${origin}/admin/#trees`,
  ].join("\n"));
  if (!why) return true;
  // 沒送成功：還原時間，下一個人回報時會再試
  await env.DB.prepare("UPDATE tree_cases SET notified_at = ?, notify_error = ? WHERE id = ? AND notified_at = ?").bind(c.notified_at, why, c.id, t).run();
  return false;
}

export async function sendTreeReport(request, env, url) {
  const me = await auth(request, env);
  const body = await readBody(request);
  let r;
  try { r = cleanTreeReport(body); } catch (e) { fail(400, e.message); }
  return needTables(async () => {
    const target = r.treeId ? "t:" + r.treeId : `z:${r.zone}:${r.kind}`, urgent = isUrgent(r.kind);
    const find = () => env.DB.prepare("SELECT * FROM tree_cases WHERE target = ? AND status IN ('open', 'doing')").bind(target).first();
    let c = await find();
    const again = c && await env.DB.prepare("SELECT 1 AS ok FROM tree_reports WHERE case_id = ? AND player_id = ? AND kind = ?").bind(c.id, me.id, r.kind).first();
    if (!again) {
      if (await usedToday(env, me.id) >= REPORTS_PER_DAY) fail(429, `今天已經回報 ${REPORTS_PER_DAY} 次了。有緊急狀況請直接告訴附近的老師`);
      const t = now();
      if (!c) {
        try {
          await env.DB.prepare(
            `INSERT INTO tree_cases (id, target, tree_id, zone, species, place, kind, urgent, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
          ).bind("c_" + randCode(12).toLowerCase(), target, r.treeId, r.zone, r.species, r.place, r.kind, urgent ? 1 : 0, t, t).run();
        } catch (e) { if (!isUnique(e)) throw e; } // 同時有人回報同一棵：併到那一件
        c = await find();
        if (!c) fail(500, "送出失敗，請再試一次");
      }
      await env.DB.prepare("INSERT INTO tree_reports (case_id, player_id, kind, note, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(c.id, me.id, r.kind, r.note, taipeiDay(), t).run();
      // 原本是生病、斷枝，現在變成砍樹、倒樹：升級成緊急，重新變成待處理並推播
      if (urgent && !c.urgent) {
        await env.DB.prepare("UPDATE tree_cases SET kind = ?, urgent = 1, status = 'open', notified_at = NULL, updated_at = ? WHERE id = ?").bind(r.kind, t, c.id).run();
      } else {
        await env.DB.prepare("UPDATE tree_cases SET updated_at = ? WHERE id = ?").bind(t, c.id).run();
      }
      c = await env.DB.prepare("SELECT * FROM tree_cases WHERE id = ?").bind(c.id).first();
    }
    const plan = r.treeId && r.kind === "cut" ? await activePlan(env, r.treeId) : null;
    const notified = urgent && !plan ? await pushCase(env, c, r.note, url.origin) : false;
    return { sent: true, again: Boolean(again), urgent, notified, plan };
  });
}
