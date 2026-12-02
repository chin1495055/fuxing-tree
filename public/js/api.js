// 本機假後端（原型用）。
// 函式名稱、參數、回傳格式照正式版 Cloudflare API 設計：
//   POST /api/players      → createPlayer
//   GET/PATCH /api/me      → getMe / updateMe
//   POST /api/unlock       → unlock
//   POST /api/teams        → createTeam
//   POST /api/teams/join   → joinTeam
//   GET  /api/teams/mine   → getMyTeam
//   POST /api/teams/leave  → leaveTeam
//   POST /api/reports      → reportNickname
// 之後只要把這個檔換成 fetch 版本，畫面程式不用改。
// 標 mock: true 的資料是示範用，不是真的玩家。
import { store } from "./store.js";
import { checkName } from "./moderation.js";

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const rid = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join("");
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉容易看錯的 0 O 1 I
const code = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const fail = (msg) => { throw new Error(msg); };

// ---- QR 樹牌驗證碼 ----
// 正式版：伺服器用祕密金鑰算 HMAC，前端拿不到金鑰。原型先用固定字串，只是讓流程跑得起來。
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
    settings: { maxMembers: 5 },
    members: [
      { id: "mock-p1", nickname: "小松鼠", tag: "3021", mock: true, species: ["榕樹", "樟樹", "山櫻花", "龍柏", "茄冬/重陽木"] },
      { id: "mock-p2", nickname: "綠繡眼", tag: "7714", mock: true, species: ["山櫻花", "臺灣欒樹", "美人樹"] },
    ],
  },
};

function me() { return store.get("player"); }
function requireMe() { return me() || fail("還沒有建立角色"); }

export const api = {
  async createPlayer(nickname) {
    await delay();
    const err = checkName(nickname);
    if (err) fail(err);
    const player = {
      id: "p_" + rid(10),
      token: rid(24),                 // 正式版：只存在手機，伺服器存雜湊
      recoveryCode: code(8),          // 換手機時找回帳號用
      nickname: nickname.trim(),
      tag: String(1000 + Math.floor(Math.random() * 9000)),
      avatar: { shirt: "#2f7a4f", pants: "#3b4a6b", hat: "none", skin: "#f1c9a0" },
      status: "active",               // 老師可以改成 suspended
      createdAt: new Date().toISOString(),
    };
    store.set("player", player);
    store.set("unlocks", {});
    return player;
  },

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
  async unlock(treeId, method, key) {
    await delay();
    requireMe();
    if (method === "qr" && key !== qrKey(treeId)) fail("這個樹牌連結不正確，請重新掃描");
    const all = store.get("unlocks", {});
    const first = !all[treeId];
    if (first) all[treeId] = { method, at: new Date().toISOString() };
    store.set("unlocks", all);
    return { first, unlock: all[treeId] };
  },

  async createTeam(name) {
    await delay();
    const p = requireMe();
    const err = checkName(name, { label: "隊名", max: 10 });
    if (err) fail(err);
    if (store.get("team")) fail("你已經在一個隊伍裡了，要先退出才能建立新隊伍");
    const team = {
      id: "t_" + rid(8), name: name.trim(), code: code(6), ownerId: p.id,
      settings: { maxMembers: 5 },   // 之後可擴充的設定都放這裡
      members: [{ id: p.id, nickname: p.nickname, tag: p.tag, self: true }],
      goals: [],                      // 預留：team_goals
      createdAt: new Date().toISOString(),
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
    if (!demo) fail("找不到這個邀請碼。原型版只有示範隊伍 DEMO01 可以加入");
    if (demo.members.length >= demo.settings.maxMembers) fail("這個隊伍已經滿了");
    const team = structuredClone(demo);
    team.members.push({ id: p.id, nickname: p.nickname, tag: p.tag, self: true });
    team.goals = [];
    store.set("team", team);
    return team;
  },

  async getMyTeam() {
    const t = store.get("team");
    const p = me();
    if (t && p) { const self = t.members.find((m) => m.self); if (self) { self.nickname = p.nickname; self.tag = p.tag; } }
    return t;
  },

  async leaveTeam() {
    await delay();
    store.remove("team");
    return true;
  },

  async reportNickname(playerId, reason) {
    await delay();
    const list = store.get("reports", []);
    list.push({ playerId, reason, at: new Date().toISOString() });
    store.set("reports", list);
    return true;
  },

  async resetAll() { store.clearAll(); },
};
