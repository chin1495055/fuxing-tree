/* 樹木回報（2026-12-17）：發現有人砍樹、樹倒了、生病……時通知管理員。
   前端（app.js、api-mock.js、管理頁）和伺服器（src/api.js、src/admin.js）共用這一份清單與檢查。
   緊急的狀況會推播 LINE，其他只進管理頁。id 不要改，舊紀錄靠 id 對應。 */
import { ZONES } from "./zones.js";

export const REPORT_KINDS = [ // [id, 名稱, 緊急]
  ["cut", "有人在砍樹", true],
  ["fall", "樹倒了或快倒了", true],
  ["branch", "斷枝掉落", false],
  ["sick", "生病或有蟲", false],
  ["other", "其他狀況", false],
];
export const REPORT_NOTE_MAX = 60;
/** 每人每天最多回報幾次 */
export const REPORTS_PER_DAY = 5;

const kindOf = (id) => REPORT_KINDS.find(([k]) => k === id);
export const reportKindName = (id) => kindOf(id)?.[1] || id;
export const isUrgent = (id) => Boolean(kindOf(id)?.[2]);

/** 不知道是哪棵樹時，從這些區域選一個 */
export const REPORT_ZONES = [...ZONES.map((z) => [z.id, `${z.name}一帶`]), ["unknown", "不確定在哪裡"]];

// 換行、控制字元換成空白（會顯示在 LINE 訊息裡，不能讓人用換行假造欄位）
const oneLine = (v) => String(v ?? "").replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim(); // \s 已包含各種換行
const len = (s) => [...s].length;

/** 檢查一筆回報，不對就丟出 Error（訊息直接給學生看）。有 treeId 就是回報某棵樹，沒有就要有 zone。 */
export function cleanTreeReport(raw) {
  const bad = (m) => { throw new Error(m); };
  if (!kindOf(raw?.kind)) bad("請選一個狀況");
  const note = oneLine(raw.note);
  if (len(note) > REPORT_NOTE_MAX) bad(`說明最多 ${REPORT_NOTE_MAX} 個字`);
  if (raw.kind === "other" && !note) bad("選「其他狀況」時，請寫一下發生什麼事");
  const out = { kind: raw.kind, note: note || null, treeId: null, zone: null, species: null, place: "" };
  if (raw.treeId) {
    out.treeId = String(raw.treeId);
    if (!/^[A-Za-z0-9]{1,16}$/.test(out.treeId)) bad("樹的編號不正確");
    out.species = oneLine(raw.species);
    if (!out.species || len(out.species) > 20) bad("樹種名稱不正確");
    out.place = oneLine(raw.place);
    if (!out.place || len(out.place) > 40) bad("樹的位置不正確");
  } else {
    const z = REPORT_ZONES.find(([id]) => id === raw.zone);
    if (!z) bad("請選在哪一區");
    out.zone = z[0];
    out.place = z[1];
  }
  return out;
}
