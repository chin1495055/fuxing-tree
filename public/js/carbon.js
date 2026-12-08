/* 減碳任務（2026-12-08）：學生在已認識的樹卡上勾今天做到的減碳行動，「送給大樹」。
   前端（app.js、api-mock.js）和伺服器（src/api.js、src/admin.js）共用這一份清單與檢查。
   規則：一人一天一張（臺北日期），當天可以補勾（改內容，送給的樹不變）；不用站在樹旁。
   自己勾的沒辦法驗證，所以不排名、不寫減碳公斤數；累積天數只送配件，不影響等級。
   清單先寫死 8 項；之後要讓老師在管理頁改，再搬到資料庫（id 不要改，舊紀錄靠 id 對應）。 */
export const CARBON_TASKS = [
  ["cup", "自備環保杯或水壺"],
  ["utensil", "自備餐具"],
  ["walk", "走路、騎單車或搭大眾運輸"],
  ["light", "隨手關燈、關冷氣"],
  ["food", "吃光光，不剩食"],
  ["recycle", "做好資源回收分類"],
  ["bag", "不拿塑膠袋"],
  ["stairs", "爬樓梯，不搭電梯"],
];
const IDS = CARBON_TASKS.map(([id]) => id);
export const carbonName = (id) => CARBON_TASKS.find(([k]) => k === id)?.[1] || id;

/** 整理送來的勾選：只留認得的 id、去掉重複、照清單順序。一項都沒有回傳 null。 */
export function cleanCarbonItems(raw) {
  if (!Array.isArray(raw) || raw.length > 40) return null;
  const set = new Set(raw.map(String));
  const out = IDS.filter((id) => set.has(id));
  return out.length ? out : null;
}
