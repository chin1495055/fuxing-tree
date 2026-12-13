// 隊徽：隊長從固定的選項裡挑（不能打字、不能上傳圖）。
// 前端（畫隊徽、編輯）和伺服器（src/api.js 檢查資料）共用這一份。
// 外框的成長（星星、月桂葉、金邊）不用選，依隊伍拼圖點亮幾塊自動長出來，不存資料。

export const BADGE_SHAPES = {
  shield: "M50 6 L88 18 L88 50 C88 72 72 88 50 96 C28 88 12 72 12 50 L12 18 Z",
  circle: "M50 6 A44 44 0 1 1 49.9 6 Z",
  hex: "M50 5 L89 27 L89 73 L50 95 L11 73 L11 27 Z",
  flag: "M14 10 L86 10 L86 90 L50 74 L14 90 Z",
};
// 分割：副色蓋在主色上的那一塊（none＝不分割）
export const BADGE_SPLITS = {
  none: "",
  v: "M0 0 H50 V100 H0 Z",
  h: "M0 0 H100 V50 H0 Z",
  diag: "M0 0 H100 L0 100 Z",
};
export const BADGE_COLORS = {
  green: "#3fa85a", teal: "#2aa5a0", blue: "#3a7fd5", purple: "#8a5cc9",
  pink: "#e46f9f", red: "#e0533d", orange: "#f08a2c", yellow: "#f2c230",
};
export const BADGE_COLORS2 = { ...BADGE_COLORS, white: "#fdf8ec" };
// 紋樣：半透明白色花紋，蓋在整個底色上（內容是 10×10 一格）
export const BADGE_PATTERNS = {
  none: "",
  stripe: `<rect width="5" height="10"/>`,
  dot: `<circle cx="5" cy="5" r="2.2"/>`,
  wave: `<path d="M0 6 Q2.5 2 5 6 T10 6 V8 Q7.5 4 5 8 T0 8 Z"/>`,
};
// 圖案畫在 0～100 的方框中間，自己帶顏色（深色描邊）；畫到隊徽上會墊奶油色圓底
export const BADGE_ICONS = {
  leaf: `<path d="M30 70 C30 44 46 28 72 28 C72 54 56 70 30 70 Z" fill="#5cbf5a"/><path d="M30 70 L56 44" fill="none"/>`,
  tree: `<rect x="45" y="56" width="10" height="20" rx="2" fill="#a0703f"/><circle cx="50" cy="44" r="20" fill="#5cbf5a"/>`,
  flower: `<g fill="#f59ac0"><circle cx="50" cy="34" r="9"/><circle cx="64" cy="45" r="9"/><circle cx="59" cy="62" r="9"/><circle cx="41" cy="62" r="9"/><circle cx="36" cy="45" r="9"/></g><circle cx="50" cy="50" r="7" fill="#ffd23f"/>`,
  bird: `<path d="M30 56 C30 42 42 34 54 36 L60 30 L64 38 C72 42 74 52 70 60 C64 70 44 72 30 56 Z" fill="#8fce5a"/><path d="M64 38 L74 40 L66 44 Z" fill="#f2a33a"/><circle cx="58" cy="42" r="2.5" fill="#222"/>`,
  sun: `<circle cx="50" cy="50" r="13" fill="#ffc93c"/><path d="M50 24 V32 M50 68 V76 M24 50 H32 M68 50 H76 M32 32 L37 37 M63 63 L68 68 M68 32 L63 37 M37 63 L32 68" fill="none"/>`,
  drop: `<path d="M50 26 C60 42 68 50 68 60 C68 70 60 77 50 77 C40 77 32 70 32 60 C32 50 40 42 50 26 Z" fill="#5fb3e8"/>`,
  star: `<path d="M50 26 L57 42 L74 44 L61 55 L65 72 L50 63 L35 72 L39 55 L26 44 L43 42 Z" fill="#ffd23f"/>`,
  mushroom: `<path d="M28 52 C28 36 38 28 50 28 C62 28 72 36 72 52 Z" fill="#e0533d"/><rect x="42" y="52" width="16" height="20" rx="4" fill="#fdf1dc"/><g fill="#fff" stroke="none"><circle cx="42" cy="40" r="3.5"/><circle cx="57" cy="37" r="3"/></g>`,
};
export const BADGE_RIBBONS = { none: "", on: "M18 86 L30 80 L70 80 L82 86 L70 92 L30 92 Z" };

// 每個欄位對應的選項表（cleanBadge 和編輯畫面共用）
export const BADGE_FIELDS = {
  shape: BADGE_SHAPES, split: BADGE_SPLITS, color: BADGE_COLORS, color2: BADGE_COLORS2,
  pattern: BADGE_PATTERNS, icon: BADGE_ICONS, ribbon: BADGE_RIBBONS,
};
// 新欄位的預設都是「沒有」，所以舊隊徽（只有 shape/color/icon）畫出來的底不變
export const BADGE_DEFAULT = { shape: "shield", split: "none", color: "green", color2: "yellow", pattern: "none", icon: "leaf", ribbon: "none" };

/** 檢查隊徽資料：不正確回傳 null；缺的欄位用預設值 */
export function cleanBadge(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  const out = { ...BADGE_DEFAULT };
  for (const [k, list] of Object.entries(BADGE_FIELDS)) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "string" || !Object.hasOwn(list, b[k])) return null;
    out[k] = b[k];
  }
  return out;
}

// 外框成長：依隊伍拼圖點亮幾塊（lit）分級
const GROWTH = [
  { min: 0, name: "" },
  { min: 1, name: "小星星" },
  { min: 4, name: "月桂葉框" },
  { min: 9, name: "金色月桂框" },
];
/** 回傳 {tier, name, next}：next 是下一級 {need 還要幾塊, name}，到頂是 null */
export function badgeGrowth(lit = 0) {
  let tier = 0;
  GROWTH.forEach((g, i) => { if (lit >= g.min) tier = i; });
  const n = GROWTH[tier + 1];
  return { tier, name: GROWTH[tier].name, next: n ? { need: n.min - lit, name: n.name } : null };
}

const INK = "#222", GOLD = "#f2c230";
const starPath = (cx, cy, r) => {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    d += `${i ? "L" : "M"}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)} `;
  }
  return d + "Z";
};
// 月桂葉：左邊一串，右邊鏡射
const LAUREL = [[4, 80, -40], [-3, 64, -18], [-5, 47, 0], [-3, 30, 18], [4, 15, 38]];
function laurelSvg(fill) {
  const side = LAUREL.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="9.5" transform="rotate(${r} ${x} ${y})"/>`).join("");
  return `<g fill="${fill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round">${side}<g transform="translate(100 0) scale(-1 1)">${side}</g></g>`;
}

let uid = 0;
/** 隊徽的 SVG 字串（size 是邊長 px；lit 是隊伍拼圖點亮幾塊，決定外框） */
export function badgeSvg(b, size = 64, lit = 0) {
  const c = cleanBadge(b) || { ...BADGE_DEFAULT };
  const id = `bdg${++uid}`;
  const shape = BADGE_SHAPES[c.shape];
  const main = BADGE_COLORS[c.color], sub = BADGE_COLORS2[c.color2];
  const { tier } = badgeGrowth(lit);
  const pat = BADGE_PATTERNS[c.pattern];
  const patDef = pat ? `<pattern id="${id}p" width="10" height="10" patternUnits="userSpaceOnUse"${c.pattern === "stripe" ? ` patternTransform="rotate(45)"` : ""}><g fill="#fff" fill-opacity=".24">${pat}</g></pattern>` : "";
  const stars = tier >= 3
    ? [[30, 2, 7], [50, -2, 9], [70, 2, 7]]
    : tier >= 1 ? [[50, 0, 9]] : [];
  // 畫布四周留空間給月桂葉和星星；沒有成長也用同一個畫布，隊徽大小才不會跳
  return `<svg class="crest" viewBox="-14 -14 128 128" width="${size}" height="${size}" aria-hidden="true">
    <defs><clipPath id="${id}c"><path d="${shape}"/></clipPath>${patDef}</defs>
    ${tier >= 2 ? laurelSvg(tier >= 3 ? GOLD : "#7cc36b") : ""}
    ${tier >= 3 ? `<path d="${shape}" fill="none" stroke="${INK}" stroke-width="18" stroke-linejoin="round"/><path d="${shape}" fill="none" stroke="${GOLD}" stroke-width="13" stroke-linejoin="round"/>` : ""}
    <g clip-path="url(#${id}c)">
      <rect x="0" y="0" width="100" height="100" fill="${main}"/>
      ${c.split !== "none" ? `<path d="${BADGE_SPLITS[c.split]}" fill="${sub}"/>` : ""}
      ${pat ? `<rect x="0" y="0" width="100" height="100" fill="url(#${id}p)"/>` : ""}
    </g>
    <path d="${shape}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3" transform="translate(50 50) scale(.86) translate(-50 -50)"/>
    <path d="${shape}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="50" cy="49" r="21" fill="#fff8e6" stroke="${INK}" stroke-width="3"/>
    <g stroke="${INK}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(50 49) scale(.6) translate(-50 -50)">${BADGE_ICONS[c.icon]}</g>
    ${c.ribbon === "on" ? `<path d="${BADGE_RIBBONS.on}" fill="${sub}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><g fill="#fff" stroke="${INK}" stroke-width="1.2"><circle cx="40" cy="86" r="2.4"/><circle cx="50" cy="86" r="2.4"/><circle cx="60" cy="86" r="2.4"/></g>` : ""}
    ${stars.map(([x, y, r]) => `<path d="${starPath(x, y, r)}" fill="${GOLD}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`).join("")}
  </svg>`;
}

// 編輯畫面的選項小圖：每一列只畫自己那一項（灰色示意），結果只在上面的預覽看
const G1 = "#d6d6d6", G2 = "#7a7a7a";
const box = (inner = "") => `<svg viewBox="0 0 26 26" width="28" height="28" aria-hidden="true"><rect x="1.5" y="1.5" width="23" height="23" rx="4" fill="${G1}" stroke="${INK}" stroke-width="2"/>${inner}</svg>`;
export function badgeOptionSvg(field, v) {
  switch (field) {
    case "shape":
      return `<svg viewBox="0 0 100 100" width="30" height="30" aria-hidden="true"><path d="${BADGE_SHAPES[v]}" fill="${G1}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/></svg>`;
    case "split":
      return box(v === "none" ? "" : `<g transform="translate(2.5 2.5) scale(.21)"><path d="${BADGE_SPLITS[v]}" fill="${G2}"/></g>`);
    case "color": case "color2":
      return `<span class="swatch" style="background:${BADGE_FIELDS[field][v]}"></span>`;
    case "pattern":
      if (v === "none") return box();
      return `<svg viewBox="0 0 26 26" width="28" height="28" aria-hidden="true"><defs><pattern id="opt-${v}" width="8" height="8" patternUnits="userSpaceOnUse"${v === "stripe" ? ` patternTransform="rotate(45)"` : ""}><g fill="${G2}" transform="scale(.8)">${BADGE_PATTERNS[v]}</g></pattern></defs><rect x="1.5" y="1.5" width="23" height="23" rx="4" fill="${G1}" stroke="${INK}" stroke-width="2"/><rect x="2.5" y="2.5" width="21" height="21" rx="3" fill="url(#opt-${v})"/></svg>`;
    case "icon":
      return `<svg viewBox="22 22 56 56" width="32" height="32" aria-hidden="true"><g stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${BADGE_ICONS[v]}</g></svg>`;
    case "ribbon":
      return v === "none"
        ? `<svg viewBox="0 0 30 20" width="32" height="22" aria-hidden="true"><path d="M5 10 H25" stroke="${G2}" stroke-width="2" stroke-dasharray="3 3"/></svg>`
        : `<svg viewBox="16 77 68 18" width="42" height="14" aria-hidden="true"><path d="${BADGE_RIBBONS.on}" fill="${G1}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></svg>`;
  }
  return "";
}
