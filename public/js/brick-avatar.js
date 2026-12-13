/* 積木公仔角色（2026-12-12 定案：C 可動關節＋A 的可愛比例；試穿頁與規格在 美術/角色系統/06_試穿頁、角色系統規格.md 第 9 節）
   造型清單與解鎖條件在 rewards.js（face 表情、print 衣服圖案是 12/12 新增的欄位）。
   全身和所有配件都是一格一格的積木：先把造型填進格子，再自動切成 2×4、2×2、1×3… 的積木，朝上露出的格子長凸點。
   對外介面跟遊戲 world.js 的 buildAvatar 一樣：{ root, body, legL, legR, armL, armR, set(cfg) }，正面朝 +z、腳底 y=0、頭頂約 3.0。
   每個部位已經合成一塊網格（頂點顏色），整隻只有 6 次繪製，地圖上不用再跑 mergeAvatar。 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* ---------- 造型清單（髮型髮色膚色上衣褲子沿用遊戲 rewards.js；face、print 是新欄位草案） ---------- */
export const AVATAR_DEFAULT = { shirt: "#2f7a4f", pants: "#3b4a6b", skin: "#f1c9a0", hat: "none", hair: "short", hairColor: "#3a2a20", acc: "none", back: "none", shoulder: "none", shoes: "none", face: "smile", print: "none" };
export function normAvatar(cfg = {}) {
  const c = { ...AVATAR_DEFAULT, ...cfg };
  if (c.acc === "bag") { if (c.back === "none") c.back = "bag"; c.acc = "none"; }
  if (c.acc === "bird") { if (c.shoulder === "none") c.shoulder = "bird"; c.acc = "none"; }
  return c;
}

/* ---------- 格子 ---------- */
const K = (i, j, k) => i + "," + j + "," + k;
class Grid {
  constructor() { this.m = new Map(); this.deco = []; }
  fill(x0, x1, y0, y1, z0, z1, col, when, empty = false) {
    for (let i = x0; i < x1; i++) for (let j = y0; j < y1; j++) for (let k = z0; k < z1; k++) {
      if (when && !when(i, j, k)) continue;
      const id = K(i, j, k);
      if (empty && this.m.has(id)) continue;
      if (col === null) this.m.delete(id); else this.m.set(id, col);
    }
    return this;
  }
  cell(i, j, k, col) { this.m.set(K(i, j, k), col); return this; }
  // 橢圓盤（帽簷、雲、葉傘）：中心 (cx,cz)，半徑 rx rz，p 越大越方
  disc(cx, cz, rx, rz, y, col, p = 2.4) {
    for (let i = Math.floor(cx - rx); i < Math.ceil(cx + rx); i++) for (let k = Math.floor(cz - rz); k < Math.ceil(cz + rz); k++)
      if (Math.abs((i + 0.5 - cx) / rx) ** p + Math.abs((k + 0.5 - cz) / rz) ** p <= 1) this.m.set(K(i, y, k), col);
    return this;
  }
  // 正面看過去最前面那一格換顏色
  front(x0, x1, y0, y1, col) {
    const best = new Map();
    for (const id of this.m.keys()) { const [i, j, k] = id.split(",").map(Number); if (i >= x0 && i < x1 && j >= y0 && j < y1) { const q = i + "," + j; if (!best.has(q) || best.get(q) < k) best.set(q, k); } }
    best.forEach((k, q) => this.m.set(q + "," + k, col));
    return this;
  }
  // 圓片、小薄板（五官、衣服圖案、關節）：t＝dot 或 tile；ax＝朝哪個方向（z 正面、x 側面）
  dot(x, y, z, r, col, d = 0.14, ax = "z") { this.deco.push({ t: "dot", x, y, z, r, col, d, ax }); return this; }
  tile(x, y, z, w, h, col, d = 0.14, rot = 0) { this.deco.push({ t: "tile", x, y, z, w, h, col, d, rot }); return this; }
  bricks() {
    const used = new Set(), out = [];
    const cells = [...this.m].map(([id, col]) => [...id.split(",").map(Number), col]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
    const X = [[4, 2], [3, 2], [2, 2], [4, 1], [3, 1], [2, 1], [1, 2], [1, 1]], Z = X.map(([a, b]) => [b, a]);
    for (const [i, j, k, col] of cells) {
      if (used.has(K(i, j, k))) continue;
      for (const [w, d] of ((j % 2) + 2) % 2 ? Z : X) {   // 一層橫一層直，磚縫才會交錯
        let ok = true;
        for (let a = 0; a < w && ok; a++) for (let b = 0; b < d && ok; b++) { const id = K(i + a, j, k + b); if (used.has(id) || this.m.get(id) !== col) ok = false; }
        if (!ok) continue;
        const studs = []; let seen = false;
        for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
          const x = i + a, z = k + b; used.add(K(x, j, z));
          const up = this.m.has(K(x, j + 1, z));
          if (!up) studs.push([x, z]);
          if (!up || !this.m.has(K(x, j - 1, z)) || !this.m.has(K(x + 1, j, z)) || !this.m.has(K(x - 1, j, z)) || !this.m.has(K(x, j, z + 1)) || !this.m.has(K(x, j, z - 1))) seen = true;
        }
        if (seen) out.push({ i, j, k, w, d, col, studs });  // 完全被包在裡面的積木不畫
        break;
      }
    }
    return out;
  }
}

/* ---------- 格子變網格：所有積木合成一塊，顏色寫進頂點 ---------- */
const geoCache = new Map(), tmpC = new THREE.Color();
function painted(g, col, tx, ty, tz) {
  const q = g.clone(); q.translate(tx, ty, tz);
  tmpC.set(col);   // three 0.160 的 Color.set 已經轉成線性色，不能再轉一次（會變暗）
  const n = q.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
  q.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return q;
}
/* 倒角方塊：6 個面＋12 條斜邊＋8 個角＝44 個三角形（圓角版要 200 多個），看起來一樣有塑膠積木的邊光 */
function chamferBox(w, h, d, r) {
  const x = w / 2, y = h / 2, z = d / 2, p = [], n = [];
  const V = (a, b, c) => [a, b, c];
  const tri = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(...nn) || 1; p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) n.push(nn[0] / L, nn[1] / L, nn[2] / L); };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  // 每個角落附近的三個點：sx sy sz 是角落方向；面上的點往內縮 r
  const P = (sx, sy, sz, f) => V(sx * (f === 0 ? x : x - r), sy * (f === 1 ? y : y - r), sz * (f === 2 ? z : z - r));
  const S = [-1, 1];
  // 六個面
  for (const s of S) {
    quad(P(s, -1, -1, 0), P(s, 1, -1, 0), P(s, 1, 1, 0), P(s, -1, 1, 0));
    quad(P(-1, s, -1, 1), P(-1, s, 1, 1), P(1, s, 1, 1), P(1, s, -1, 1));
    quad(P(-1, -1, s, 2), P(1, -1, s, 2), P(1, 1, s, 2), P(-1, 1, s, 2));
  }
  // 12 條斜邊
  for (const a of S) for (const b of S) {
    quad(P(a, b, -1, 0), P(a, b, 1, 0), P(a, b, 1, 1), P(a, b, -1, 1));
    quad(P(a, -1, b, 0), P(a, 1, b, 0), P(a, 1, b, 2), P(a, -1, b, 2));
    quad(P(-1, a, b, 1), P(1, a, b, 1), P(1, a, b, 2), P(-1, a, b, 2));
  }
  // 8 個角
  for (const a of S) for (const b of S) for (const c of S) tri(P(a, b, c, 0), P(a, b, c, 1), P(a, b, c, 2));
  // 統一朝外：法線跟「中心到三角形中心」方向相反就翻過來
  for (let i = 0; i < p.length; i += 9) {
    const cx = p[i] + p[i + 3] + p[i + 6], cy = p[i + 1] + p[i + 4] + p[i + 7], cz = p[i + 2] + p[i + 5] + p[i + 8];
    if (n[i] * cx + n[i + 1] * cy + n[i + 2] * cz < 0) {
      for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
      for (let k = 0; k < 9; k++) n[i + k] = -n[i + k];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((p.length / 3) * 2).fill(0), 2));
  return g;
}
const cached = (key, make) => { if (!geoCache.has(key)) { const g = make(); g.deleteAttribute("uv"); geoCache.set(key, g.index ? g.toNonIndexed() : g); } return geoCache.get(key); };
function bake(grid, pivot, st) {
  const parts = [], list = grid.bricks(), G = 0.05;
  for (const b of list) {
    const box = cached(`b${b.w}${b.d}`, () => chamferBox(b.w - G, 1 - G * 0.7, b.d - G, 0.06));
    parts.push(painted(box, b.col, b.i + b.w / 2 - pivot[0], b.j + 0.5 - pivot[1], b.k + b.d / 2 - pivot[2]));
    const stud = cached("s", () => new THREE.CylinderGeometry(0.3, 0.3, 0.18, 10, 1, true).translate(0, 0, 0).toNonIndexed());
    const cap = cached("c", () => new THREE.CircleGeometry(0.3, 10).rotateX(-Math.PI / 2).translate(0, 0.09, 0));
    for (const [x, z] of b.studs) parts.push(painted(cap, b.col, x + 0.5 - pivot[0], b.j + 1.07 - pivot[1], z + 0.5 - pivot[2]));
    for (const [x, z] of b.studs) parts.push(painted(stud, b.col, x + 0.5 - pivot[0], b.j + 1.07 - pivot[1], z + 0.5 - pivot[2]));
    st.studs += b.studs.length;
  }
  for (const d of grid.deco) {
    let g;
    if (d.t === "dot") { g = cached(`d${d.r}${d.d}${d.ax}`, () => { const c = new THREE.CylinderGeometry(d.r, d.r, d.d, 14); return d.ax === "z" ? c.rotateX(Math.PI / 2) : c.rotateZ(Math.PI / 2); }); }
    else g = cached(`t${d.w}${d.h}${d.d}${d.rot}`, () => chamferBox(d.w, d.h, d.d, Math.min(d.w, d.h, d.d) * 0.25).rotateZ(d.rot));
    const off = d.ax === "x" ? [Math.sign(d.x) * d.d / 2, 0, 0] : [0, 0, d.d / 2];
    parts.push(painted(g, d.col, d.x + off[0] - pivot[0], d.y - pivot[1], d.z + off[2] - pivot[2]));
  }
  st.bricks += list.length;
  if (!parts.length) return null;
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  st.tris += g.attributes.position.count / 3;
  return g;
}

/* ---------- 比例（格子單位）：腿 3、身體 4、頭 6、頭髮 1 ＝ 14 格，約 2.3 頭身 ---------- */
export const U = 0.212;                 // 一格多大（模型單位）：14 格 ≈ 3.0，跟遊戲現在的小人一樣高
const LEG = 3, YH = 7, TOP = 13, HAT = 14;
const C = { dark: "#231d1b", white: "#ffffff", pink: "#f29a95", mouth: "#9c4038", grey: "#8d949c", straw: "#e8c565", red: "#cf3f36", orange: "#e58a2e", brown: "#8a5a2b",
  blue: "#3f9fe0", navy: "#2469a5", olive: "#9bc53d", oliveD: "#6f9a2a", cream: "#f6edc6", yellow: "#f6c624", leaf: "#4fa83f", lime: "#a6d94a", black: "#2c2c34", gold: "#f2c230",
  clay: "#c8683c", soil: "#5a3b26", tan: "#d8b98a", sky: "#cfeaf5", shoe: "#4a4038", sole: "#f4f1ea" };

/* 衣服圖案：6×6 的小薄板（每片半格），畫在胸口 */
const PRINTS = {
  leaf: ["....LL", "..LLLL", ".LLLL.", ".LLL..", "L.L...", "L....."],
  tree: [".GGGG.", "GGGGGG", "GGGGGG", ".GGGG.", "..BB..", "..BB.."],
  sakura: ["..Q...", ".PPP..", "PPPPP.", ".P.P..", ".Y.Y..", "......"],
  kapok: [".O..O.", "OOOOOO", ".OYYO.", ".OYYO.", "OOOOOO", ".O..O."],
  drop: ["..B...", ".BBB..", "BBBBB.", "BBWBB.", "BBBBB.", ".BBB.."],
};
const PRINT_COL = { L: C.lime, P: "#e0528a", Q: C.leaf, Y: C.yellow, O: "#e8642c" };
const printCol = (name, ch) => (name === "drop" ? { B: C.blue, W: C.white } : name === "tree" ? { G: C.leaf, B: C.brown } : PRINT_COL)[ch];

export function buildAvatar(shadow = false) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0 });
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); body.scale.setScalar(U);
  const mk = (pivot) => { const g = new THREE.Group(); g.position.set(...pivot); body.add(g); return g; };
  const legL = mk([-1.5, LEG, 0]), legR = mk([1.5, LEG, 0]), armL = mk([-4, 6.5, 0]), armR = mk([4, 6.5, 0]), torso = mk([0, 0, 0]), head = mk([0, YH, 0]);
  const slots = [[torso, [0, 0, 0]], [legL, [-1.5, LEG, 0]], [legR, [1.5, LEG, 0]], [armL, [-4, 6.5, 0]], [armR, [4, 6.5, 0]], [head, [0, YH, 0]]];
  let stats = {};

  function draw(c) {
    const T = new Grid(), Ls = [new Grid(), new Grid()], As = [new Grid(), new Grid()], H = new Grid();
    /* 身體：寬 6、高 4、厚 4；肩膀灰色關節 */
    T.fill(-3, 3, LEG, YH, -2, 2, c.shirt);
    T.fill(-3, 3, LEG, LEG + 1, -2, 2, c.pants, (i, j, k) => !(Math.abs(i + 0.5) > 2 && Math.abs(k + 0.5) > 1));
    T.fill(-1, 1, YH - 1, YH, 1, 2, c.skin);                                   // 領口露一點脖子
    if (c.print !== "none" && PRINTS[c.print]) PRINTS[c.print].forEach((row, r) => [...row].forEach((ch, q) => { const col = printCol(c.print, ch); if (col) T.tile(-1.5 + q * 0.5 + 0.25, YH - 1.35 - r * 0.5, 2, 0.46, 0.46, col, 0.1); }));
    /* 背上 */
    if (c.back === "bag") {
      T.fill(-2, 2, LEG + 1, YH, -4, -2, C.orange); T.fill(-1, 1, LEG + 1, LEG + 3, -5, -4, C.brown); T.fill(-2, 2, YH - 1, YH, -4, -2, "#c96f1f");
      T.front(-2, -1, LEG + 1, YH, C.brown); T.front(1, 2, LEG + 1, YH, C.brown);
    } else if (c.back === "tote") {
      T.fill(-1, 3, LEG, YH - 1, -3, -2, "#efe3c4"); T.cell(1, LEG + 1, -4, C.lime); T.cell(0, YH - 1, -3, C.leaf); T.cell(2, YH - 1, -3, C.lime);
      [[2, 6], [1, 5], [0, 4], [-1, 3]].forEach(([x, y]) => T.front(x, x + 1, y, y + 1, "#6aa84f"));
    }
    /* 肩膀：右肩（+x）上 */
    if (c.shoulder === "bird") {          // 綠繡眼：黃綠背、黃喉、白肚、白眼圈
      T.fill(4, 6, YH, YH + 2, -1, 2, C.olive); T.fill(4, 6, YH, YH + 1, 1, 2, C.cream); T.fill(4, 6, YH + 1, YH + 2, 1, 2, C.yellow);
      T.fill(5, 7, YH + 2, YH + 4, 0, 2, C.olive); T.fill(4, 6, YH + 1, YH + 2, -2, -1, C.oliveD);
      [5.5, 6.5].forEach((x) => { T.dot(x, YH + 3.1, 2, 0.36, C.white, 0.1); T.dot(x, YH + 3.1, 2.08, 0.17, C.dark, 0.1); });
      T.tile(6, YH + 2.45, 2, 0.4, 0.3, C.orange, 0.45);
    } else if (c.shoulder === "globe") {  // 小地球：藍海綠陸＋笑臉＋嫩芽
      T.fill(5, 7, YH, YH + 1, -1, 1, C.tan);
      T.fill(4, 8, YH + 1, YH + 5, -2, 2, C.blue, (i, j, k) => !((i === 4 || i === 7) && (j === YH + 1 || j === YH + 4)) && !((k === -2 || k === 1) && (i === 4 || i === 7)));
      [[5, YH + 4, -1], [6, YH + 3, 1], [4, YH + 2, 0], [7, YH + 2, -1], [5, YH + 1, 1], [6, YH + 4, 0]].forEach(([x, y, z]) => T.cell(x, y, z, C.leaf));
      [5.4, 6.6].forEach((x) => T.dot(x, YH + 3.2, 2, 0.2, C.dark, 0.1)); T.tile(6, YH + 2.4, 2, 0.8, 0.22, C.dark, 0.1);
      T.fill(6, 7, YH + 5, YH + 6, 0, 1, C.leaf); T.tile(5.5, YH + 6.2, 0.5, 0.9, 0.3, C.lime, 0.4, 0.4); T.tile(7.4, YH + 6.2, 0.5, 0.9, 0.3, C.lime, 0.4, -0.4);
    }

    /* 腿：每隻寬 3、高 3、厚 4，鞋子在最下面一層，鞋尖往前多一格；外側灰色關節 */
    Ls.forEach((L, n) => {
      const x0 = n ? 0 : -3;
      L.fill(x0, x0 + 3, 0, LEG, -2, 2, c.pants);
      const sh = { none: [C.shoe, C.shoe, 1], canvas: ["#d9483b", C.sole, 1], sneaker: [C.white, C.lime, 1], boots: [C.yellow, C.yellow, 2], roots: ["#9a6a42", "#9a6a42", 2], recycle: ["#d9dcd6", "#4f9a3a", 1] }[c.shoes] || [C.shoe, C.shoe, 1];
      L.fill(x0, x0 + 3, 0, sh[2], -2, 2, sh[0]); L.fill(x0, x0 + 3, 0, 1, 2, 3, sh[1]);
      if (c.shoes === "canvas" || c.shoes === "sneaker") L.fill(x0, x0 + 3, 0, 1, -2, 2, sh[0]);
      if (c.shoes === "roots") { [[x0, 1, -2], [x0 + 2, 1, 1], [x0 + 1, 0, -2]].forEach(([x, y, z]) => L.cell(x, y, z, "#4a2c18")); L.tile(x0 + 1.5, 1.1, 3, 0.7, 0.3, C.lime, 0.12, 0.3); }
      if (c.shoes === "recycle") ["#e8642c", "#4aa8e8", "#f2c94c", "#ef7fb0"].forEach((col, q) => L.dot(n ? x0 + 3 : x0, 0.5, -1.5 + q, 0.18, col, 0.06, "x"));
      if (c.shoes === "boots") L.fill(x0, x0 + 3, 1, 2, -2, 2, "#e0a800", (i, j, k) => k === -2 || k === 1 || i === x0 || i === x0 + 2);
      L.dot(n ? 3 : -3, LEG - 0.6, 0, 0.75, C.grey, 0.18, "x");
    });

    /* 手臂：寬 2、高 4、厚 2，手掌一層膚色；肩膀外側灰色關節。手上的東西拿在右手（+x） */
    As.forEach((A, n) => {
      const x0 = n ? 3 : -5;
      A.fill(x0, x0 + 2, LEG, YH, -1, 1, c.shirt); A.fill(x0, x0 + 2, LEG, LEG + 1, -1, 1, c.skin);
      A.dot(n ? 5 : -5, YH - 0.7, 0, 0.62, C.grey, 0.16, "x");
      if (!n) return;
      const a = c.acc;
      if (a === "lens") { A.fill(4, 5, LEG, LEG + 1, 1, 3, C.brown); A.fill(3, 6, LEG - 1, LEG + 2, 3, 4, C.gold, (i, j) => !(i === 4 && j === LEG)); A.tile(4.5, LEG + 0.5, 3.3, 0.9, 0.9, C.sky, 0.3); }
      else if (a === "can") {
        // 澆水壺：壺身 2×2×2 吊在手下，提把在手掌前，壺嘴斜斜往前上
        A.fill(3, 5, LEG - 3, LEG - 1, 1, 3, C.blue); A.fill(4, 5, LEG - 1, LEG, 1, 2, C.navy);
        A.fill(4, 5, LEG - 2, LEG - 1, 3, 4, C.blue); A.fill(4, 5, LEG - 1, LEG, 4, 5, C.blue); A.fill(3, 5, LEG, LEG + 1, 4, 5, C.navy);
      } else if (a === "sprout") {
        A.fill(3, 5, LEG - 1, LEG, 2, 4, C.clay); A.disc(4, 3, 1.6, 1.6, LEG, C.clay, 3); A.fill(3, 5, LEG, LEG + 1, 2, 4, C.soil);
        A.fill(4, 5, LEG + 1, LEG + 3, 2, 3, C.leaf); A.fill(2, 4, LEG + 3, LEG + 4, 2, 3, C.lime); A.fill(5, 7, LEG + 3, LEG + 4, 2, 3, C.lime);
      } else if (a === "leafbrella") {
        A.fill(4, 5, LEG + 1, 17, 0, 1, C.oliveD);
        A.disc(0.5, 0.5, 6.5, 5.5, 17, C.lime, 2.2); A.disc(0.5, 0.5, 4, 3.4, 18, C.lime, 2.4); A.fill(-5, 6, 18, 19, 0, 1, C.leaf); A.fill(-2, 3, 19, 20, 0, 1, C.leaf);
      } else if (a === "cup") {
        A.fill(3, 5, LEG - 2, LEG - 1, 1, 3, C.leaf); A.fill(3, 5, LEG - 1, LEG, 1, 3, C.tan); A.fill(3, 5, LEG, LEG + 1, 1, 3, C.leaf); A.fill(3, 5, LEG + 1, LEG + 2, 1, 3, C.white); A.tile(4, LEG + 2.05, 2.6, 0.5, 0.2, "#3b8a52", 0.4);
      }
    });

    /* 頭：寬 8、高 6、厚 6，前面兩個下角切掉 */
    H.fill(-4, 4, YH, TOP, -3, 3, c.skin, (i, j, k) => !(j < YH + 3 && k === 2 && (i === -4 || i === 3)) && !(j === YH && (i === -4 || i === 3)));
    hair(H, c);
    face(H, c.face);
    hat(H, c);

    stats = { bricks: 0, studs: 0, tris: 0, calls: 0 };
    [T, Ls[0], Ls[1], As[0], As[1], H].forEach((g, n) => {
      const [grp, pv] = slots[n];
      grp.children.forEach((m) => m.geometry.dispose()); grp.clear();
      const geo = bake(g, pv, stats);
      if (geo) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = shadow; grp.add(m); stats.calls++; }
    });
  }

  function hair(H, c) {
    const col = c.hairColor, s = c.hair, long = s === "long", pony = s === "pony";
    // 外殼比頭大一格：前面只有瀏海（兩排，下排有缺口），兩側到耳朵上方，後面到後頸
    H.fill(-5, 5, YH + 1, HAT, -4, 4, col, (i, j, k) => {
      if (j === TOP) return true;
      if (k === 3) return !pony && j === TOP - 1 && ![-2, 1].includes(i);     // 瀏海只有一排，留兩個缺口，額頭才露得出來；馬尾往後梳、沒有瀏海
      if (i === -5 || i === 4) {
        if (pony) return k < 3 && j >= YH + 4;                                // 馬尾：兩側收短，正面輪廓跟短髮不一樣
        return k < 3 && j >= (k >= 1 ? YH + 3 : YH + 2) || (long && k < 1);
      }
      if (k === -4) return true;
      return false;
    }, true);
    if (long) {
      // 12/13 改：兩側只垂到下巴（頭的最下層），不再往下伸進肩膀和手臂
      H.fill(-5, -4, YH, YH + 1, -4, 1, col); H.fill(4, 5, YH, YH + 1, -4, 1, col); H.fill(-5, 5, YH, YH + 1, -4, -3, col);
      // 後面貼著背垂到上背，寬度跟身體一樣（x -3～3），碰不到手臂；背上有東西時只留到脖子，不跟背包疊在一起
      if (!c.back || c.back === "none") H.fill(-3, 3, YH - 3, YH, -4, -2, col);
    }
    if (pony) {
      // 頭頂後方沒被帽子蓋住時綁高馬尾：頭頂後面翹起一撮＋紅髮圈，正面看得到；再往後彎、垂到後頸
      if (["none", "kapok", "leaf", "cloud"].includes(c.hat)) {
        H.fill(-1, 1, HAT, HAT + 1, -4, -2, C.red);
        H.fill(-1, 1, HAT + 1, HAT + 2, -5, -2, col);
        H.fill(-1, 1, HAT, HAT + 2, -6, -5, col);
        H.fill(-1, 1, YH + 2, HAT, -6, -5, col);
      } else {   // 戴大帽子：馬尾從帽子下面的後腦伸出來
        H.fill(-1, 1, YH + 2, TOP, -6, -4, col); H.fill(-1, 1, YH, YH + 2, -6, -5, col); H.fill(-1, 1, TOP - 1, TOP, -5, -4, C.red);
      }
    }
  }

  function face(H, f) {
    const z = 3, ey = YH + 3.4;
    const eye = (x) => { H.dot(x, ey, z, 0.68, C.dark); H.dot(x - 0.24, ey + 0.24, z + 0.06, 0.22, C.white, 0.12); H.dot(x + 0.22, ey - 0.26, z + 0.06, 0.09, C.white, 0.12); };
    const closed = (x) => { H.tile(x - 0.28, ey, z, 0.7, 0.24, C.dark, 0.12, 0.5); H.tile(x + 0.28, ey, z, 0.7, 0.24, C.dark, 0.12, -0.5); };
    if (f === "happy") { closed(-1.7); closed(1.7); } else if (f === "wink") { eye(-1.7); H.tile(1.7, ey, z, 1, 0.24, C.dark); } else { eye(-1.7); eye(1.7); }
    [-2.85, 2.85].forEach((x) => H.dot(x, YH + 2.25, z, 0.45, C.pink, 0.08));
    if (f === "grin") { H.tile(0, YH + 1.55, z, 2.0, 0.85, C.mouth); H.tile(0, YH + 1.82, z + 0.04, 1.6, 0.26, C.white, 0.12); }
    else { H.tile(0, YH + 1.4, z, 1.1, 0.26, C.dark); [-1, 1].forEach((k) => H.tile(k * 0.72, YH + 1.6, z, 0.62, 0.26, C.dark, 0.14, k * 0.7)); }   // 彎彎的笑嘴：中間一片、兩邊往上斜
  }

  function hat(H, c) {
    const k = c.hat;
    if (k === "leaf") {
      H.fill(0, 1, HAT, HAT + 2, 0, 1, C.leaf); H.fill(-2, 0, HAT + 2, HAT + 3, 0, 1, C.lime); H.fill(-3, -1, HAT + 3, HAT + 4, 0, 1, C.lime);
      H.fill(1, 3, HAT + 2, HAT + 3, 0, 1, C.lime); H.fill(2, 4, HAT + 3, HAT + 4, 0, 1, C.lime);
    } else if (k === "cap") {
      H.disc(0, 0, 5.2, 4.4, HAT, c.shirt, 4); H.disc(0, 0, 4, 3.4, HAT + 1, c.shirt, 4); H.fill(-4, 4, HAT, HAT + 1, 4, 7, c.shirt, (i, j, kk) => !(kk === 6 && (i === -4 || i === 3))); H.cell(-1, HAT + 2, 0, c.shirt);
    } else if (k === "straw") {
      H.disc(0, 0, 7.4, 6.4, HAT, C.straw); H.disc(0, 0, 4.8, 4, HAT + 1, C.red, 5); H.disc(0, 0, 4.8, 4, HAT + 2, C.straw, 5); H.disc(0, 0, 3.6, 3, HAT + 3, C.straw, 4);
    } else if (k === "rainhat") {
      H.disc(0, 0, 7.2, 6.2, TOP, C.yellow); H.disc(0, 0, 5.2, 4.4, HAT, "#e0a800", 5); H.disc(0, 0, 4.6, 3.8, HAT + 1, C.yellow, 4); H.disc(0, 0, 3, 2.4, HAT + 2, C.yellow, 3);
    } else if (k === "kapok") {     // 木棉花髮飾：頭的左前上方一朵五瓣橙紅花
      [[2, TOP, 3], [1, TOP - 1, 3], [3, TOP - 1, 3], [1, TOP - 2, 3], [3, TOP - 2, 3]].forEach(([x, y, z]) => H.cell(x, y, z, "#e8642c")); H.cell(2, TOP - 1, 4, C.yellow);
    } else if (k === "grad") {
      H.fill(-4, 4, HAT, HAT + 1, -3, 3, C.black); H.fill(-6, 6, HAT + 1, HAT + 2, -5, 5, C.black); H.cell(-1, HAT + 2, -1, C.gold);
      H.fill(5, 6, HAT - 2, HAT + 1, 4, 5, C.gold);
    } else if (k === "crown") {
      H.fill(-5, 5, HAT, HAT + 1, -4, 4, null);
      for (let i = -5; i < 5; i++) for (let kk = -4; kk < 4; kk++) {
        const edge = i === -5 || i === 4 || kk === -4 || kk === 3; if (!edge) continue;
        H.cell(i, HAT, kk, (i + kk) % 3 === 0 ? C.gold : C.lime); if ((i + kk) % 2 === 0) H.cell(i, HAT + 1, kk, (i + kk) % 3 === 0 ? C.gold : C.leaf);
      }
    } else if (k === "cloud") {
      H.disc(0, 0, 4.6, 1.6, HAT + 3, C.white, 3); H.disc(-1.2, 0, 3, 1.4, HAT + 4, C.white, 2.4); H.disc(1.6, 0, 2.4, 1.3, HAT + 4, C.white, 2.4); H.disc(-0.4, 0, 2, 1.2, HAT + 5, C.white, 2);
      [-3, 0, 3].forEach((x, n) => H.cell(x, HAT + 1 + (n % 2), 0, C.blue));
    }
  }

  let cur = null;
  function set(cfg) { const c = normAvatar(cfg); if (cur && JSON.stringify(c) === JSON.stringify(cur)) return; cur = c; draw(c); }
  set(AVATAR_DEFAULT);
  return { root, body, legL, legR, armL, armR, head, set, get stats() { return stats; } };
}
