// 隊徽：隊長從固定的形狀、顏色、圖案裡挑（不能打字、不能上傳圖）。
// 前端（畫隊徽、編輯）和伺服器（src/api.js 檢查資料）共用這一份。

export const BADGE_SHAPES = {
  shield: "M50 6 L88 18 L88 50 C88 72 72 88 50 96 C28 88 12 72 12 50 L12 18 Z",
  circle: "M50 6 A44 44 0 1 1 49.9 6 Z",
  hex: "M50 5 L89 27 L89 73 L50 95 L11 73 L11 27 Z",
  flag: "M14 10 L86 10 L86 90 L50 74 L14 90 Z",
};
export const BADGE_COLORS = {
  green: "#3fa85a", teal: "#2aa5a0", blue: "#3a7fd5", purple: "#8a5cc9",
  pink: "#e46f9f", red: "#e0533d", orange: "#f08a2c", yellow: "#f2c230",
};
// 圖案畫在 0～100 的方框中間（白色填色＋深色描邊）
export const BADGE_ICONS = {
  leaf: `<path d="M30 70 C30 44 46 28 72 28 C72 54 56 70 30 70 Z"/><path d="M30 70 L56 44" fill="none"/>`,
  tree: `<rect x="45" y="56" width="10" height="20" rx="2"/><circle cx="50" cy="44" r="20"/>`,
  flower: `<circle cx="50" cy="34" r="9"/><circle cx="64" cy="45" r="9"/><circle cx="59" cy="62" r="9"/><circle cx="41" cy="62" r="9"/><circle cx="36" cy="45" r="9"/><circle cx="50" cy="50" r="7" fill="#ffd23f"/>`,
  bird: `<path d="M30 56 C30 42 42 34 54 36 L60 30 L64 38 C72 42 74 52 70 60 C64 70 44 72 30 56 Z"/><path d="M64 38 L74 40 L66 44 Z"/><circle cx="58" cy="42" r="2.5" fill="#222"/>`,
  sun: `<circle cx="50" cy="50" r="13"/><path d="M50 24 V32 M50 68 V76 M24 50 H32 M68 50 H76 M32 32 L37 37 M63 63 L68 68 M68 32 L63 37 M37 63 L32 68" fill="none"/>`,
  drop: `<path d="M50 26 C60 42 68 50 68 60 C68 70 60 77 50 77 C40 77 32 70 32 60 C32 50 40 42 50 26 Z"/>`,
  star: `<path d="M50 26 L57 42 L74 44 L61 55 L65 72 L50 63 L35 72 L39 55 L26 44 L43 42 Z"/>`,
  mushroom: `<path d="M28 52 C28 36 38 28 50 28 C62 28 72 36 72 52 Z"/><rect x="42" y="52" width="16" height="20" rx="4"/>`,
};
export const BADGE_DEFAULT = { shape: "shield", color: "green", icon: "leaf" };

/** 檢查隊徽資料：不正確回傳 null；缺的欄位用預設值 */
export function cleanBadge(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  const out = { ...BADGE_DEFAULT };
  for (const [k, list] of [["shape", BADGE_SHAPES], ["color", BADGE_COLORS], ["icon", BADGE_ICONS]]) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "string" || !Object.hasOwn(list, b[k])) return null;
    out[k] = b[k];
  }
  return out;
}

/** 隊徽的 SVG 字串（size 是邊長 px） */
export function badgeSvg(b, size = 64) {
  const { shape, color, icon } = { ...BADGE_DEFAULT, ...(cleanBadge(b) || {}) };
  return `<svg class="crest" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <path d="${BADGE_SHAPES[shape]}" fill="${BADGE_COLORS[color]}" stroke="#222" stroke-width="5" stroke-linejoin="round"/>
    <path d="${BADGE_SHAPES[shape]}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3" transform="translate(50 50) scale(.86) translate(-50 -50)"/>
    <g fill="#fff" stroke="#222" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${BADGE_ICONS[icon]}</g></svg>`;
}
