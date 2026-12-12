/* 角色造型、等級、經驗值、造型獎勵：學生端（app.js）和老師管理頁（admin）共用這一份。
   2026-12-07：從 app.js 搬出來，讓管理頁能用表格顯示「什麼時候送什麼」。
   之後要讓老師改獎勵（第二步）時，只要把 REWARDS 改成從伺服器讀，格式不用變。 */

/* ---------- 造型清單 ---------- */
export const SHIRTS = ["#2f7a4f", "#3a86ff", "#e4572e", "#f2c94c", "#7cc8f0", "#9b5de5", "#f15bb5", "#ffffff"];
export const PANTS = ["#3b4a6b", "#2b2b2b", "#8d6e63", "#5c7a3a", "#6c757d"];
// 最後一個 #f5c842 是積木公仔的「經典黃」膚色（2026-12-12 加，當獎勵；其他膚色永遠不鎖）
export const SKINS = ["#f6d7b8", "#f1c9a0", "#d9a77a", "#a8714a", "#f5c842"];
export const HATS = [["none", "不戴"], ["cap", "棒球帽"], ["leaf", "葉子"], ["straw", "草帽"], ["rainhat", "黃色雨帽"], ["kapok", "木棉花"], ["grad", "畢業帽"], ["crown", "古樹葉冠"], ["cloud", "小雨雲"]];
// 2026-12-09 加 4 雙：帆布鞋（一開始就能穿）、運動鞋（Lv.6）、樹根靴（榕樹主角樹）、回收再生鞋（減碳 10 天）
export const SHOES = [["none", "一般鞋"], ["canvas", "紅色帆布鞋"], ["sneaker", "運動鞋"], ["boots", "雨靴"], ["roots", "樹根靴"], ["recycle", "回收再生鞋"]];
export const HAIRS = [["short", "短髮"], ["long", "長髮"], ["pony", "馬尾"]];
export const HAIR_COLORS = ["#1f1a18", "#3a2a20", "#6b4430", "#a8723f", "#c9a46a"];
// 配件分三個位置，可以同時各戴一個（world.js 的 normAvatar 會把舊資料的 acc＝bag／bird 換到背上／肩膀）
export const BACKS = [["none", "不揹"], ["bag", "背包"], ["tote", "環保購物袋"]];
export const HANDS = [["none", "空手"], ["lens", "放大鏡"], ["can", "澆水壺"], ["sprout", "小樹苗"], ["leafbrella", "葉子傘"], ["cup", "環保杯"]];
export const SHOULDERS = [["none", "沒有"], ["bird", "綠繡眼"], ["globe", "小地球"]];
export const ACC_KEYS = ["back", "acc", "shoulder"];
// 2026-12-12 積木公仔新增：表情、衣服圖案（畫在胸口）
export const FACES = [["smile", "微笑"], ["grin", "開心大笑"], ["wink", "眨眼"], ["happy", "瞇眼笑"]];
export const PRINTS = [["none", "素面"], ["leaf", "葉子"], ["tree", "大樹"], ["sakura", "山櫻花"], ["kapok", "木棉花"], ["drop", "水滴"]];
export const COLOR_NAMES = { "#7cc8f0": "天空藍上衣", "#9b5de5": "紫色上衣", "#f15bb5": "粉紅上衣", "#ffffff": "白色上衣", "#5c7a3a": "橄欖綠褲子", "#f5c842": "經典黃膚色" };

/* 每個部位：名稱、清單、是不是顏色（管理頁畫表格、之後做編輯都用這個） */
export const SLOTS = {
  hair: { name: "髮型", list: HAIRS },
  hairColor: { name: "髮色", list: HAIR_COLORS, color: true },
  face: { name: "表情", list: FACES },
  print: { name: "衣服圖案", list: PRINTS },
  hat: { name: "帽子", list: HATS },
  shirt: { name: "上衣", list: SHIRTS, color: true },
  pants: { name: "褲子", list: PANTS, color: true },
  skin: { name: "膚色", list: SKINS, color: true },
  shoes: { name: "鞋子", list: SHOES },
  back: { name: "背上", list: BACKS },
  acc: { name: "手上", list: HANDS },
  shoulder: { name: "肩膀", list: SHOULDERS },
};

/* ---------- 經驗值與等級 ---------- */
/* 經驗值（2026-12-07 使用者改）：每解鎖一棵樹都有經驗值；第一次認識這個樹種給比較多，同種的其他棵給比較少。
   從解鎖紀錄直接算（跟解鎖順序無關、不存伺服器）。全校 321 棵 50 種：最多 50×10＋271×3＝1313。
   spOf(id) 回傳那棵樹的樹種（學生端用 treeById 查）。 */
export const XP_NEW = 10, XP_MORE = 3;
export function xpFrom(unlocks, spOf) {
  const seen = new Set();
  let xp = 0;
  for (const id of Object.keys(unlocks || {})) {
    const sp = spOf(id);
    if (!sp) continue;
    xp += seen.has(sp) ? XP_MORE : XP_NEW;
    seen.add(sp);
  }
  return xp;
}
/* 澆水經驗值（2026-12-08 使用者改）：每澆一次水給最低的那一級經驗值（＝同種別棵的 XP_MORE）。
   從澆水紀錄的 counts（每棵樹澆過幾天）加總來算，跟解鎖一樣不存伺服器、不改資料庫。 */
export const XP_WATER = XP_MORE;
export const xpFromWater = (water) => Object.values(water?.counts || {}).reduce((a, n) => a + (Number(n) || 0), 0) * XP_WATER;
// 15 級：[名稱, 需要多少經驗值]（2026-12-07 B 方案）。前 10 級門檻不變；樹全部解鎖（1313）約停在 Lv.12，
// Lv.13～15 留給之後的活動／任務經驗值。要再加等級就接在後面，不影響已經在玩的學生。
// Lv.11 以後先不送造型（REWARDS 沒有 lv>10 的項目）。
export const LEVELS = [["種子", 0], ["發芽", 10], ["嫩芽", 30], ["小苗", 60], ["幼樹", 100], ["小樹", 160], ["大樹", 230], ["老樹", 320], ["巨木", 440], ["古樹", 600],
  ["樹王", 800], ["綠蔭守護者", 1050], ["森林之心", 1350], ["千年樹", 1700], ["神木", 2100]];
export function levelOf(xp) {
  let i = 0;
  while (i < LEVELS.length - 1 && xp >= LEVELS[i + 1][1]) i++;
  return { lv: i + 1, name: LEVELS[i][0], xp, next: i < LEVELS.length - 1 ? LEVELS[i + 1][1] - xp : 0 };
}

/* ---------- 造型獎勵 ---------- */
/* 拿到的條件一律寫成 need: [類型, 數值]，之後要加新的拿法（活動、任務、徽章…）只要加一種類型：
     lv     角色等級到了
     tree   解鎖那棵主角樹（配件跟公仔的特色呼應）；數值＝樹的編號
     water  累積澆水幾天（不用連續）
     carbon 累積送出減碳任務幾天（不用連續；2026-12-08 加）
   不認得的類型一律當作「還沒解鎖」，舊版程式遇到新類型也不會誤送。
   沒列在這裡的造型一開始就能用（髮型、髮色、膚色永遠不鎖，那是學生的樣子；只有「經典黃」這個玩具膚色是獎勵）。
   只在前端鎖，伺服器不檢查（純外觀，作弊也不影響別人）。 */
export const NEED_TYPES = {
  lv: { name: "角色等級", unit: (n) => `Lv.${n}` },
  tree: { name: "解鎖主角樹", unit: (n) => `#${n}` },
  water: { name: "累積澆水", unit: (n) => `${n} 天` },
  carbon: { name: "累積減碳任務", unit: (n) => `${n} 天` },
};
export const REWARDS = [
  { k: "hat", v: "leaf", need: ["lv", 2] },
  { k: "back", v: "bag", need: ["lv", 3] },
  { k: "hat", v: "straw", need: ["lv", 4] },
  { k: "acc", v: "lens", need: ["lv", 5] },
  { k: "shirt", v: "#9b5de5", need: ["lv", 6] },
  { k: "shoes", v: "sneaker", need: ["lv", 6] },
  { k: "shirt", v: "#f15bb5", need: ["lv", 7] },
  { k: "shirt", v: "#ffffff", need: ["lv", 8] },
  { k: "pants", v: "#5c7a3a", need: ["lv", 9] },
  { k: "hat", v: "crown", need: ["lv", 10] },
  { k: "shoulder", v: "bird", need: ["tree", "507806"] },   // 山櫻花：綠繡眼
  { k: "hat", v: "grad", need: ["tree", "507769"] },        // 鳳凰木：畢業帽
  { k: "hat", v: "kapok", need: ["tree", "508247"] },       // 木棉：木棉花
  { k: "shoes", v: "roots", need: ["tree", "507229"] },     // 榕樹：樹根靴（氣生根）
  // 累積澆水天數（一學期每天澆大約 60 天）：前密後疏，前兩週就有 3 個
  { k: "shirt", v: "#7cc8f0", need: ["water", 2] },
  { k: "acc", v: "can", need: ["water", 5] },
  { k: "hat", v: "rainhat", need: ["water", 10] },
  { k: "shoes", v: "boots", need: ["water", 15] },
  { k: "acc", v: "sprout", need: ["water", 20] },
  { k: "acc", v: "leafbrella", need: ["water", 30] },
  { k: "hat", v: "cloud", need: ["water", 60] },
  // 累積送出減碳任務天數（2026-12-08 使用者定 3／7／15 天）：只送配件，不給經驗值
  { k: "acc", v: "cup", need: ["carbon", 3] },
  { k: "back", v: "tote", need: ["carbon", 7] },
  { k: "shoes", v: "recycle", need: ["carbon", 10] },
  { k: "shoulder", v: "globe", need: ["carbon", 15] },
  // 2026-12-12 積木公仔新增（使用者交給 Claude 設計）：每一種拿法都分到一點，前面幾級補得比較密
  //   表情跟著等級走；圖案跟主題走：葉子＝入門、山櫻花／木棉花＝同一棵主角樹的第二份禮物、水滴＝澆水、大樹＝減碳
  { k: "print", v: "leaf", need: ["lv", 2] },
  { k: "face", v: "grin", need: ["lv", 3] },
  { k: "face", v: "wink", need: ["lv", 5] },
  { k: "face", v: "happy", need: ["lv", 8] },
  { k: "skin", v: "#f5c842", need: ["lv", 9] },
  { k: "print", v: "sakura", need: ["tree", "507806"] },   // 山櫻花
  { k: "print", v: "kapok", need: ["tree", "508247"] },    // 木棉
  { k: "print", v: "drop", need: ["water", 7] },
  { k: "print", v: "tree", need: ["carbon", 5] },
];
export const rewardKey = (r) => r.k + r.v;
export const rewardFor = (k, v, list = REWARDS) => list.find((r) => r.k === k && r.v === v);
export function rewardName(r) {
  if (COLOR_NAMES[r.v]) return COLOR_NAMES[r.v];
  const s = SLOTS[r.k];
  if (!s) return r.v;
  if (s.color) return `${s.name} ${r.v}`;
  return s.list.find(([v]) => v === r.v)?.[1] || r.v;
}
/* 這個造型現在能不能用。ctx＝{ lv, waterDays, carbonDays, unlocks }。沒有在 REWARDS 裡的（r 是 undefined）＝一開始就能用。 */
export function rewardOpen(r, ctx) {
  if (!r) return true;
  const [type, n] = r.need || [];
  if (type === "lv") return (ctx.lv || 0) >= n;
  if (type === "water") return (ctx.waterDays || 0) >= n;
  if (type === "carbon") return (ctx.carbonDays || 0) >= n;
  if (type === "tree") return !!ctx.unlocks?.[n];
  return false;
}
export const openRewards = (ctx, list = REWARDS) => new Set(list.filter((r) => rewardOpen(r, ctx)).map(rewardKey));
