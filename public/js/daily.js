// 今日主角樹：每天（臺北日期）輪到一棵主角樹，全校同一棵。
// 前端（地圖標記）和伺服器（澆水加碼）都用這支檔案，算出來一定一樣。
// 順序要跟 public/data/featured.js 一致（tests/api-test.html 會檢查）。
export const FEATURED_IDS = ["507462", "507926", "507806", "507769", "507751", "507537", "507396", "508247", "508255", "507229"];

/** day：臺北日期 YYYY-MM-DD → 那天的今日主角樹編號。每天跳 3 格（跟 10 互質，10 天內每棵都會輪到一次） */
export function dailyFeatured(day) {
  const n = Math.round(Date.parse(day + "T00:00:00Z") / 864e5);
  const L = FEATURED_IDS.length;
  return FEATURED_IDS[(((n * 3) % L) + L) % L];
}
