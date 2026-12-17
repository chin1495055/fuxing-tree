// 前端呼叫後端的唯一入口。
// 網址是 localhost（本機預覽）時用 api-mock.js 的假後端；其他（測試站、正式站）呼叫 Cloudflare Worker 的 /api/*。
// 兩邊的函式名稱和回傳格式一樣，畫面程式（app.js）不用管現在是哪一種。
import { store } from "./store.js";
import { api as mockApi } from "./api-mock.js";

const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

async function call(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  const token = store.get("token");
  if (token) headers.authorization = "Bearer " + token;
  let res;
  try {
    res = await fetch("/api" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error("連不上伺服器，請確認網路後再試一次"), { status: 0 });
  }
  let data = null;
  try { data = await res.json(); } catch { /* 不是 JSON */ }
  if (!res.ok || !data?.ok) {
    throw Object.assign(new Error(data?.error || `伺服器發生錯誤（${res.status}）`), { status: res.status });
  }
  return data;
}

// 恢復碼只有建立角色（或用恢復碼登入）時拿得到，伺服器只存雜湊，所以存在這支手機上給「我的」頁顯示
const withRecovery = (player) => ({ ...player, recoveryCode: store.get("recoveryCode") });
function signIn(d) {
  store.set("token", d.token);
  store.set("recoveryCode", d.recoveryCode);
  return withRecovery(d.player);
}

const realApi = {
  async info() {
    try { return { stage: (await call("GET", "/health")).stage }; } catch { return { stage: "unknown" }; }
  },

  async createPlayer(nickname) { return signIn(await call("POST", "/players", { nickname })); },

  async recover(code) { return signIn(await call("POST", "/recover", { code })); },

  /** 沒登入、或帳號已經不存在時回傳 null（畫面會顯示建立角色） */
  async getMe() {
    if (!store.get("token")) return null;
    try {
      return withRecovery((await call("GET", "/me")).player);
    } catch (e) {
      if (e.status === 401) { store.remove("token"); store.remove("recoveryCode"); return null; }
      throw e;
    }
  },

  async updateMe(patch) { return withRecovery((await call("PATCH", "/me", patch)).player); },

  async getUnlocks() { return (await call("GET", "/unlocks")).unlocks; },

  /** method: "gps" | "qr"；qr 時要帶 key；species 是樹種名稱（隊伍圖鑑用） */
  async unlock(treeId, method, key, species) {
    const d = await call("POST", "/unlock", { treeId, method, key, species });
    return { first: d.first, unlock: d.unlock };
  },

  /** 澆水狀態 {today, limit, todayTrees, days, counts} */
  async getWater() { return (await call("GET", "/water")).water; },
  /** 幫一棵已認識的樹澆水，回傳新的澆水狀態 */
  async water(treeId) { return (await call("POST", "/water", { treeId })).water; },

  /** 減碳任務狀態 {today, todayItems, todayTree, days} */
  async getCarbon() { return (await call("GET", "/carbon")).carbon; },
  /** 把今天勾的減碳行動送給一棵已認識的樹（當天再送＝補勾），回傳 {first, carbon} */
  async sendCarbon(treeId, items) { const d = await call("POST", "/carbon", { treeId, items }); return { first: d.first, carbon: d.carbon }; },

  async createTeam(name) { return (await call("POST", "/teams", { name })).team; },
  async joinTeam(code) { return (await call("POST", "/teams/join", { code })).team; },
  async getMyTeam() { return (await call("GET", "/teams/mine")).team; },
  async leaveTeam() { await call("POST", "/teams/leave", {}); return true; },
  /** 給隊友的動態按加油貼圖（kind: wow/want/clap，none＝收回），回傳更新後的隊伍 */
  async cheer(playerId, species, kind) { return (await call("POST", "/teams/cheer", { playerId, species, kind })).team; },
  /** 隊長改隊徽 {shape, color, icon}，回傳更新後的隊伍 */
  async setBadge(badge) { return (await call("POST", "/teams/badge", badge)).team; },
  /** 全校足跡：這棵樹最近 7 天／全部有幾個人來過 {week, total} */
  async visits(treeId) { return (await call("GET", "/visits?id=" + encodeURIComponent(treeId))).visits; },

  /** 大樹靈籤：啟用中的籤（老師在管理頁編輯），照排序 */
  async getFortunes() { return (await call("GET", "/fortunes")).fortunes; },

  /** 地圖天氣（北投現在的天氣；伺服器沒設定氣象署金鑰或查不到時是 null） */
  async getWeather() { return (await call("GET", "/weather")).weather; },

  async reportNickname(playerId, reason) { await call("POST", "/reports", { playerId, reason }); return true; },

  /** 打開回報視窗時問：{left 今天還能回報幾次, plan 學校安排的修剪 {until} 或 null} */
  async treeReportInfo(treeId) { return (await call("GET", "/tree-reports/info" + (treeId ? "?id=" + encodeURIComponent(treeId) : ""))).info; },
  /** 回報樹木狀況 {kind, note, treeId, species, place} 或 {kind, note, zone} → {again, urgent, notified, plan} */
  async sendTreeReport(report) { return call("POST", "/tree-reports", report); },

  /** 刪除伺服器上的帳號，並清掉這支手機上的資料 */
  async deleteMe() { await call("DELETE", "/me"); store.clearAll(); },

  /** 開發者工具：清除一切重新開始（伺服器上的帳號也刪掉） */
  async resetAll() {
    try { if (store.get("token")) await call("DELETE", "/me"); } catch { /* 帳號已經不在也沒關係 */ }
    store.clearAll();
  },

  /** 只有測試站能用：取得 QR 樹牌測試連結的驗證碼 */
  async devQrLinks(ids) { return (await call("GET", "/dev/qr-links?ids=" + encodeURIComponent(ids.join(",")))).links; },
};

export const api = LOCAL ? mockApi : realApi;
export const isLocal = LOCAL;
