// 本機假後端：在 localhost 預覽時使用（本機沒有 Cloudflare Worker）。
// 函式名稱、參數、回傳格式和正式 API（src/api.js）一樣，畫面程式不用分兩套。
// 標 mock: true 的資料是示範用，不是真的玩家。
import { store } from "./store.js";
import { checkName } from "./moderation.js";
import { dailyFeatured } from "./daily.js";
import { puzzleOf, ZONES } from "./zones.js";
import { BADGE_DEFAULT, cleanBadge } from "./badge.js";
import { FORTUNES } from "./fortune.js";
import { cleanCarbonItems } from "./carbon.js";
import { REPORTS_PER_DAY, cleanTreeReport, isUrgent } from "./tree-report.js";

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const rid = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join("");
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉容易看錯的 0 O 1 I
const code = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const fail = (msg) => { throw new Error(msg); };

// ---- QR 樹牌驗證碼（本機版）----
// 正式版在伺服器用祕密金鑰算 HMAC，前端拿不到金鑰。本機只是讓流程跑得起來。
const DEV_SECRET = "fuxing-dev-only";
export function qrKey(treeId) {
  let h = 2166136261;
  for (const ch of DEV_SECRET + ":" + treeId) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36).slice(-4).toUpperCase();
}

// ---- 示範隊伍（mock）----
const DEMO_TEAMS = {
  DEMO01: {
    id: "mock-team-1", name: "榕樹探險隊", code: "DEMO01", ownerId: "mock-p1", mock: true,
    settings: { maxMembers: 5, badge: { shape: "shield", color: "teal", icon: "bird" } },
    members: [
      { id: "mock-p1", nickname: "小松鼠", tag: "3021", mock: true, species: ["榕樹", "樟樹", "山櫻花", "龍柏", "茄冬/重陽木"],
        avatar: { shirt: "#e0533d", pants: "#3b4a6b", hat: "cap", skin: "#f1c9a0", hair: "short", hairColor: "#6b3e1f", acc: "bag", shoes: "none" } },
      { id: "mock-p2", nickname: "綠繡眼", tag: "7714", mock: true, species: ["山櫻花", "臺灣欒樹", "美人樹"],
        avatar: { shirt: "#7cc8f0", pants: "#2f3a4a", hat: "rainhat", skin: "#e8b88a", hair: "long", hairColor: "#222222", acc: "can", shoes: "boots" } },
    ],
    // 示範隊友認識過的樹（拼圖用）：每塊挑幾棵
    trees: ["z1", "z1", "z1", "z2", "z2", "z4", "z4", "z4", "z8"].map((z, i) => ZONES.find((x) => x.id === z).trees.split(" ")[i]),
  },
};

// 隊伍動態（跟正式 API 一樣：加入隊伍後第一次認識的樹種、只給臺北日期、最新 20 筆）
const taipeiDay = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
const DEMO_ACTIVITY = [ // [隊友 id, 樹種, 幾天前]
  ["mock-p2", "美人樹", 0], ["mock-p1", "茄冬/重陽木", 1], ["mock-p2", "臺灣欒樹", 1], ["mock-p1", "龍柏", 3],
];
function teamActivity(t, p) {
  const out = [];
  if (t.mock || t.id === "mock-team-1") {
    for (const [pid, sp, d] of DEMO_ACTIVITY) {
      const m = t.members.find((x) => x.id === pid);
      const at = Date.parse(t.joinedAt || 0) - 60e3 - d * 864e5; // 示範動態排在「你加入之前一點點」
      if (m) out.push({ playerId: pid, nickname: m.nickname, tag: m.tag, self: false, species: sp, day: taipeiDay(at), mock: true, _t: at });
    }
  }
  if (p) {
    const firstAt = {};
    for (const u of Object.values(store.get("unlocks", {}))) {
      if (!u.species) continue;
      const at = Date.parse(u.at);
      if (!(u.species in firstAt) || at < firstAt[u.species]) firstAt[u.species] = at;
    }
    const joined = Date.parse(t.joinedAt || t.createdAt || 0);
    for (const [sp, at] of Object.entries(firstAt)) {
      if (at >= joined) out.push({ playerId: p.id, nickname: p.nickname, tag: p.tag, self: true, species: sp, day: taipeiDay(at), _t: at });
    }
  }
  // 加油貼圖：自己按的存在 team.cheers；示範隊友會幫你最新的一則動態按「好厲害」
  const mine = t.cheers || {};
  const list = out.sort((a, b) => b._t - a._t).slice(0, 20).map(({ _t, ...a }) => {
    const k = a.playerId + "|" + a.species, counts = {};
    if (mine[k]) counts[mine[k]] = 1;
    return { ...a, cheers: counts, myCheer: mine[k] || null };
  });
  const firstSelf = list.find((a) => a.self);
  if (firstSelf && t.id === "mock-team-1") firstSelf.cheers = { wow: 1, clap: 1 };
  return list;
}

// ---- 澆水（本機版）：跟正式 API 一樣的規則。正式站的次數在 wrangler.jsonc 的 WATER_PER_DAY ----
const WATER_PER_DAY = 1;
function waterStatus() {
  const today = taipeiDay(Date.now());
  const list = store.get("waterings", []); // [{ treeId, day }]
  const counts = {}, days = new Set(), todayTrees = [];
  for (const w of list) {
    counts[w.treeId] = (counts[w.treeId] || 0) + 1;
    days.add(w.day);
    if (w.day === today) todayTrees.push(w.treeId);
  }
  const bonusTree = dailyFeatured(today);
  const used = todayTrees.filter((id) => id !== bonusTree).length;
  return { today, limit: WATER_PER_DAY, todayTrees, used, bonusTree, days: days.size, counts };
}

// ---- 減碳任務（本機版）：跟正式 API 一樣，一人一天一張、當天可以補勾 ----
function carbonStatus() {
  const today = taipeiDay(Date.now());
  const list = store.get("carbon", []); // [{ day, treeId, items }]
  const t = list.find((c) => c.day === today);
  return { today, todayItems: t ? t.items : null, todayTree: t ? t.treeId : null, days: list.length };
}

function me() { return store.get("player"); }
function requireMe() { return me() || fail("還沒有建立角色"); }

export const api = {
  async info() { return { stage: "local" }; },

  async createPlayer(nickname) {
    await delay();
    const err = checkName(nickname);
    if (err) fail(err);
    const player = {
      id: "p_" + rid(10),
      recoveryCode: code(8),
      nickname: nickname.trim(),
      tag: String(1000 + Math.floor(Math.random() * 9000)),
      avatar: { shirt: "#2f7a4f", pants: "#3b4a6b", hat: "none", skin: "#f1c9a0", hair: "short", hairColor: "#3a2a20", acc: "none", back: "none", shoulder: "none", shoes: "none", face: "smile", print: "none" },
      status: "active",
      createdAt: new Date().toISOString(),
    };
    store.set("player", player);
    store.set("unlocks", {});
    store.set("waterings", []);
    store.set("carbon", []);
    return player;
  },

  async recover() { await delay(); fail("本機預覽沒有伺服器，不能用恢復碼。請到測試站試"); },

  async getMe() { return me(); },

  async updateMe(patch) {
    await delay(60);
    const p = requireMe();
    if (patch.nickname !== undefined) {
      const err = checkName(patch.nickname);
      if (err) fail(err);
      p.nickname = patch.nickname.trim();
    }
    if (patch.avatar) p.avatar = { ...p.avatar, ...patch.avatar };
    store.set("player", p);
    return p;
  },

  async getUnlocks() { return store.get("unlocks", {}); },

  /** method: "gps" | "qr"；qr 時要帶 key */
  async unlock(treeId, method, key, species) {
    await delay();
    requireMe();
    if (method === "qr" && String(key).toUpperCase() !== qrKey(treeId)) fail("這個樹牌連結不正確，請重新掃描");
    const all = store.get("unlocks", {});
    const first = !all[treeId];
    if (first) all[treeId] = { method, at: new Date().toISOString(), species };
    store.set("unlocks", all);
    return { first, unlock: all[treeId] };
  },

  async getWater() { return waterStatus(); },

  async water(treeId) {
    await delay();
    requireMe();
    if (!store.get("unlocks", {})[treeId]) fail("要先認識這棵樹，才能幫它澆水");
    const s = waterStatus();
    if (s.todayTrees.includes(treeId)) fail("這棵樹今天已經澆過水了，明天再來");
    if (treeId !== s.bonusTree && s.used >= s.limit) fail(s.limit > 1 ? `今天的 ${s.limit} 次澆水都用完了，明天再來` : "今天已經澆過水了，明天再來");
    store.set("waterings", [...store.get("waterings", []), { treeId, day: s.today }]);
    return waterStatus();
  },

  async getCarbon() { return carbonStatus(); },

  async sendCarbon(treeId, items) {
    await delay();
    requireMe();
    const clean = cleanCarbonItems(items);
    if (!clean) fail("至少要勾一項今天做到的事");
    if (!store.get("unlocks", {})[treeId]) fail("要先認識這棵樹，才能把減碳行動送給它");
    const today = taipeiDay(Date.now()), list = store.get("carbon", []);
    const t = list.find((c) => c.day === today);
    if (t) t.items = clean; else list.push({ day: today, treeId, items: clean });
    store.set("carbon", list);
    return { first: !t, carbon: carbonStatus() };
  },

  async createTeam(name) {
    await delay();
    const p = requireMe();
    const err = checkName(name, { label: "隊名", max: 10 });
    if (err) fail(err);
    if (store.get("team")) fail("你已經在一個隊伍裡了，要先退出才能建立新隊伍");
    const team = {
      id: "t_" + rid(8), name: name.trim(), code: code(6), ownerId: p.id,
      settings: { maxMembers: 5 },
      members: [{ id: p.id, nickname: p.nickname, tag: p.tag, self: true }],
      goals: [],
      createdAt: new Date().toISOString(),
      joinedAt: new Date().toISOString(),
    };
    store.set("team", team);
    return team;
  },

  async joinTeam(inviteCode) {
    await delay();
    const p = requireMe();
    if (store.get("team")) fail("你已經在一個隊伍裡了，要先退出才能加入別的隊伍");
    const c = String(inviteCode || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(c)) fail("邀請碼是 6 個英文或數字");
    const demo = DEMO_TEAMS[c];
    if (!demo) fail("找不到這個邀請碼。本機預覽只有示範隊伍 DEMO01 可以加入");
    const team = structuredClone(demo);
    team.members.push({ id: p.id, nickname: p.nickname, tag: p.tag, self: true });
    team.goals = [];
    team.joinedAt = new Date().toISOString();
    store.set("team", team);
    return team;
  },

  async getMyTeam() {
    const t = store.get("team");
    const p = me();
    if (t && p) { const self = t.members.find((m) => m.self); if (self) { self.nickname = p.nickname; self.tag = p.tag; self.avatar = p.avatar; } }
    if (t) {
      t.activity = teamActivity(t, p);
      t.badge = cleanBadge(t.settings?.badge) || { ...BADGE_DEFAULT };
      t.puzzle = puzzleOf([...(t.trees || []), ...Object.keys(store.get("unlocks", {}))]);
    }
    return t;
  },

  async leaveTeam() { await delay(); store.remove("team"); return true; },

  async cheer(playerId, species, kind) {
    await delay(60);
    const p = requireMe(), t = store.get("team");
    if (!t) fail("只能幫同一隊的隊友加油");
    if (playerId === p.id) fail("不能幫自己加油");
    if (kind !== "none" && !["wow", "want", "clap"].includes(kind)) fail("貼圖不正確");
    t.cheers = t.cheers || {};
    const k = playerId + "|" + species;
    if (kind === "none") delete t.cheers[k]; else t.cheers[k] = kind;
    store.set("team", t);
    return this.getMyTeam();
  },

  async setBadge(badge) {
    await delay(60);
    const p = requireMe(), t = store.get("team");
    if (!t) fail("你還沒有隊伍");
    if (t.ownerId !== p.id) fail("只有隊長可以改隊徽");
    const b = cleanBadge(badge);
    if (!b) fail("隊徽資料不正確");
    t.settings = { ...t.settings, badge: b };
    store.set("team", t);
    return this.getMyTeam();
  },

  // 本機沒有其他玩家：用樹的編號算一個固定的假人數，再加上自己最近 7 天有沒有來過
  async visits(treeId) {
    await delay(60);
    let h = 0;
    for (const ch of String(treeId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const fake = h % 3 === 0 ? 0 : h % 9; // 三分之一的樹「這週沒人來」
    const since = Date.now() - 7 * 864e5, u = store.get("unlocks", {})[treeId];
    const today7 = taipeiDay(Date.now() - 6 * 864e5);
    const me = (u && Date.parse(u.at) >= since) || store.get("waterings", []).some((w) => w.treeId === treeId && w.day >= today7) ? 1 : 0;
    return { week: fake + me, total: fake + (h % 25) + (u ? 1 : 0) };
  },

  // 本機沒有管理頁可以改籤：直接給內建的 10 支（跟資料庫初始內容一樣）
  async getFortunes() { await delay(); return FORTUNES; },

  // 本機連不到氣象署：給一個假的晴天（要看別的天氣，網址加 ?weather=rain 之類，app.js 會蓋過去）
  async getWeather() { await delay(); return { kind: "sunny", text: "晴（本機假資料）", temp: 22, rainNow: false, place: "復興高中", area: "北投區", station: null, stationKm: null, at: new Date().toISOString() }; },

  async reportNickname(playerId, reason) {
    await delay();
    const list = store.get("reports", []);
    list.push({ playerId, reason, at: new Date().toISOString() });
    store.set("reports", list);
    return true;
  },

  // 樹木回報（本機版）：只記在這支手機，不會真的通知任何人；畫面照「LINE 有送到」顯示
  async treeReportInfo() {
    await delay(60);
    const today = taipeiDay(Date.now());
    return { left: Math.max(0, REPORTS_PER_DAY - store.get("treeReports", []).filter((r) => r.day === today).length), plan: null };
  },
  async sendTreeReport(report) {
    await delay();
    requireMe();
    const r = cleanTreeReport(report), today = taipeiDay(Date.now()), list = store.get("treeReports", []);
    const again = list.some((x) => x.kind === r.kind && x.treeId === r.treeId && x.zone === r.zone);
    if (!again) {
      if (list.filter((x) => x.day === today).length >= REPORTS_PER_DAY) fail(`今天已經回報 ${REPORTS_PER_DAY} 次了。有緊急狀況請直接告訴附近的老師`);
      store.set("treeReports", [...list, { ...r, day: today }]);
    }
    return { sent: true, again, urgent: isUrgent(r.kind), notified: isUrgent(r.kind), plan: null };
  },

  async deleteMe() { store.clearAll(); },
  async resetAll() { store.clearAll(); },

  async devQrLinks(ids) { return Object.fromEntries(ids.map((id) => [id, qrKey(id)])); },
};
