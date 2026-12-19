// 地面：高度沿用 terrain.js，顏色「畫在貼圖上」。鋪面邊緣因此是平滑的，也能畫草地深淺、石縫、球場線和建築腳下的柔和暗部，
// 而且全校地面只要畫兩次（校內一張、校外一張），手機比較輕鬆。座標一律用公尺，x 東、z 南。
import * as THREE from "three";
import { ringOf, inPoly, rng } from "./map-kit.js";
import { pkAt, PK_PAVE, PK_BED, FX_HOLE, libAt, PARK_HOLE, parkRoad, awAt, suAt, SLOPE_TOP_WALL, LAWN, LAWN_RIM, LAWN_CONC, nxAt, NX_BED, PLANTERS, GATE_PAD, STONE_PAD, WATER_TOWER, laneAt, LANE_TOP, PLAZA, LIB_TERRACE, RED_LANDING, RED_ASPHALT, RED_BED, rsAt, HEX_PATH, HEX_PATH2, ZJ_FRONT, ZJ_YARD, FLAG_PAD, MEET_PIT, QX_DRIVE, SLOPE_PTS, offsetLine, zjAt, FX_PLANTER, FX_WALK, COVERWAY, QX_LINK, QX_FRONT, QX_WEST, XZ_PAVE, XZ_FRONT, QX_ASPHALT, LOW_ROAD, dmAt, slAt, GATE_T, SLOPE_DN, SIDE_PAD, fxAt, hkAt, zqAt, dxAt, bend, APRON, EG, EG_PATH, EG_END, EG_YARD, zbAt, ZB, ZB_TOP, ZB_LOW, bdAt, SG_PATH, SG_YARD, scAt, SC, FK, fkAt, gdAt } from "./terrain.js";

const PZ = PLAZA; // 中正堂門口廣場
const BRICK = [[-9.6, -79.5], [-6, -84], [33, -64.9], [30.6, -59.4], [24.1, -60.7], [-8.4, -77.5]]; // 圖書館與復興大樓之間的紅磚步道
// 三角校徽的圖樣（從照片「中正堂正面」換算成平面）：x＝面對中正堂時的右邊、y＝往中正堂；三個角在半徑 1 的圓上
const EMBLEM = [
  ["#3f78b5", [[-0.8, 0.03], [-0.48, 0.25], [-0.42, 0.18], [-0.62, 0.05], [-0.53, 0], [-0.58, -0.1], [-0.77, -0.01]], [[-0.57, -0.1], [-0.45, 0.01], [0.03, -0.32], [0.06, -0.45]], [[-0.27, 0.36], [0.34, 0.66], [0.36, 0.62], [0.24, 0.49], [-0.09, 0.34], [-0.19, 0.33]], [[-0.21, 0.15], [0.03, 0.3], [-0.02, 0.18], [-0.08, 0.11]],
    [[0.07, 0.13], [0.06, 0.33], [0.36, 0.45], [0.38, 0.28], [0.23, 0.28], [0.22, 0.19], [0.37, 0.21], [0.38, 0.01], [0.26, 0.01], [0.26, 0.13]], [[0.07, -0.18], [0.06, 0.05], [0.24, 0.07], [0.24, -0.09], [0.38, -0.08], [0.4, -0.3], [0.24, -0.31], [0.27, -0.21], [0.25, -0.17]], [[0.08, -0.47], [0.06, -0.25], [0.21, -0.24], [0.22, -0.39], [0.39, -0.37], [0.42, -0.65], [0.34, -0.63], [0.15, -0.5], [0.28, -0.5], [0.27, -0.45]]],
  ["#cf5f57", [[-0.44, 0.36], [-0.39, 0.41], [-0.22, 0.33], [-0.07, 0.25], [-0.04, 0.18], [-0.11, 0.16], [-0.26, 0.2], [-0.4, 0.29], [-0.34, 0.3]]],
  ["#dd9440", [[-0.46, 0.24], [-0.41, 0.29], [-0.29, 0.22], [-0.15, 0.12], [0, 0.06], [0.03, 0.02], [0, -0.02], [-0.14, 0], [-0.23, 0.03], [-0.34, 0.04], [-0.31, 0.11]]],
  ["#8fa04c", [[-0.51, 0.08], [-0.5, 0.15], [-0.41, 0.12], [-0.24, -0.01], [-0.09, -0.07], [-0.04, -0.14], [-0.07, -0.18], [-0.19, -0.16], [-0.34, -0.08]]],
];
export const SUN_DIR = [-150, 190, 95]; // 太陽方向（午後，從西南邊照過來）

/** 操場中間三面籃球場：中心、長短軸、尺寸（地面畫線、籃架共用） */
export function courtsOf(C) {
  const a = C.areas.find((q) => q.kind === "pitch");
  if (!a) return null;
  const p = ringOf(a.poly), cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
  let sxx = 0, szz = 0, sxz = 0;
  p.forEach(([x, z]) => { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); });
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), L = [Math.cos(ang), Math.sin(ang)], S = [-L[1], L[0]];
  const span = (v) => { const d = p.map(([x, z]) => (x - cx) * v[0] + (z - cz) * v[1]); return Math.min(-Math.min(...d), Math.max(...d)); };
  const len = Math.min(28, span(S) * 1.72), wid = len * 0.54, gap = wid + 2.2; // 球場長邊橫跨操場，沿操場長邊排三面
  return { len, wid, gap, L, S, at: (k, a2, b) => [cx + L[0] * (k * gap + a2) + S[0] * b, cz + L[1] * (k * gap + a2) + S[1] * b] };
}

export function makeGround({ scene, C, T, spots, quality, shadow, maxTex = 4096 }) {
  const { x0, z0, cell, nx, nz } = T.grid, hAt = T.gridH;
  const near = (x, z, m) => T.stairs.some((s) => { if (s.flush || s.front) return false; const t = (x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz, n = Math.abs(-(x - s.a[0]) * s.uz + (z - s.a[1]) * s.ux); return t > 0.1 - m && t < s.L + 0.2 + m && n < s.w / 2 + 0.2 + m; });
  const campus = ringOf(C.boundary);
  // 離校界最近的點、距離、朝外的方向：圍牆兩側的地面要在牆的位置一刀切開，不能斜斜地穿過牆
  const rimAt = (x, z) => {
    let r = { d: 1e9 };
    campus.forEach((a, i) => { const b = campus[(i + 1) % campus.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), q = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(x - q[0], z - q[1]); if (d < r.d) r = { d, q }; });
    return r;
  };
  const hDraw = (x, z) => {
    if (near(x, z, 0)) return hAt(x, z) - 0.8; // 樓梯底下往下壓，草不會蓋住階梯
    const r = rimAt(x, z), h = hAt(x, z);
    if (r.d > 2.8 || r.d < 0.01) return h;
    const low = r.d < 0.2 && inPoly(x, z, campus) ? -1 : 1; // 緊貼牆內側的點算外面那一側，落差剛好藏在圍牆厚度裡
    const k = (low * 3.2) / r.d, w = Math.min(1, Math.max(0, (r.d - 1.4) / 1.4)); // 靠牆的地方改用往自己那一側退 3.2 公尺的高度
    return hAt(r.q[0] + (x - r.q[0]) * k, r.q[1] + (z - r.q[1]) * k) * (1 - w) + h * w;
  };
  const bx = campus.map((p) => p[0]), bz = campus.map((p) => p[1]);
  const snap = (v, o, f) => o + f((v - o) / cell) * cell;
  const IN = { x0: snap(Math.min(...bx) - 4, x0, Math.floor), x1: snap(Math.max(...bx) + 4, x0, Math.ceil), z0: snap(Math.min(...bz) - 4, z0, Math.floor), z1: snap(Math.max(...bz) + 4, z0, Math.ceil) };
  const OUT = { x0, x1: x0 + (nx - 1) * cell, z0, z1: z0 + (nz - 1) * cell };
  const roadCols = { primary: 12, secondary: 10, tertiary: 9, residential: 6, service: 4, pedestrian: 4 };
  const steepAt = (x, z) => Math.hypot(hAt(x + 1, z) - hAt(x - 1, z), hAt(x, z + 1) - hAt(x, z - 1)) / 2;

  function canvasFor(R, W) {
    const k = W / Math.max(R.x1 - R.x0, R.z1 - R.z0), cv = document.createElement("canvas");
    cv.width = Math.round((R.x1 - R.x0) * k); cv.height = Math.round((R.z1 - R.z0) * k);
    const g = cv.getContext("2d");
    g.setTransform(k, 0, 0, k, -R.x0 * k, -R.z0 * k); // 之後一律用「公尺」畫
    return { cv, g, k };
  }
  const pen = (g) => {
    const path = (p, close = true) => { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); if (close) g.closePath(); };
    return {
      path, fill: (p, c) => { path(p); g.fillStyle = c; g.fill(); },
      line: (p, c, w, close = false) => { path(p, close); g.strokeStyle = c; g.lineWidth = w; g.lineJoin = g.lineCap = "round"; g.stroke(); },
      clip: (p, fn) => { g.save(); path(p); g.clip(); fn(); g.restore(); },
      arc: (x, z, r, c, w, a0 = 0, a1 = 6.2832) => { g.beginPath(); g.arc(x, z, r, a0, a1); if (w) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); } else { g.fillStyle = c; g.fill(); } },
    };
  };
  const toTex = (cv) => {
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = quality < 2 ? 4 : 2; t.flipY = false;
    t.onUpdate = () => { cv.width = cv.height = 1; t.onUpdate = null; }; // 傳到顯示晶片後就把畫布的記憶體還給手機
    return t;
  };

  /* ---------- 校內 ---------- */
  function paintCampus() {
    const { cv, g, k } = canvasFor(IN, Math.min(maxTex, [4096, 3072, 2048][quality] || 2048)), { fill, line, clip, arc } = pen(g), rnd = rng(7);
    const box = (p) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; };
    const spray = (p, n, cols, r0, r1, alpha) => clip(p, () => { const [X, Z, X1, Z1] = box(p); g.globalAlpha = alpha; for (let i = 0; i < n; i++) arc(X + rnd() * (X1 - X), Z + rnd() * (Z1 - Z), r0 + rnd() * (r1 - r0), cols[i % cols.length]); g.globalAlpha = 1; });
    const tiles = (p, u, w, h, gap, stagger, pick) => clip(p, () => { // 沿 u 方向鋪磚
      const v = [-u[1], u[0]], [X, Z, X1, Z1] = box(p), c = [(X + X1) / 2, (Z + Z1) / 2], R = Math.hypot(X1 - X, Z1 - Z) / 2 + 2;
      for (let j = Math.floor(-R / h); j < R / h; j++) for (let i = Math.floor(-R / w); i < R / w; i++) {
        const a = (i + (stagger && j & 1 ? 0.5 : 0)) * w, b = j * h, x = c[0] + u[0] * a + v[0] * b, z = c[1] + u[1] * a + v[1] * b;
        if (x < X - 2 || x > X1 + 2 || z < Z - 2 || z > Z1 + 2) continue;
        const q = (s, t) => [x + u[0] * s + v[0] * t, z + u[1] * s + v[1] * t]; fill([q(gap, gap), q(w - gap, gap), q(w - gap, h - gap), q(gap, h - gap)], pick(rnd()));
      }
    });
    outside(g, IN);
    // 草地：2026-12-12 使用者要求先用單純的綠色區塊表示（原本的深淺斑塊與草點先拿掉）
    fill(campus, "#a9c978");
    clip(campus, () => {
      // 陡坡、擋土牆：越陡越像石頭色
      const st = 1.5;
      for (let z = IN.z0; z < IN.z1; z += st) for (let x = IN.x0; x < IN.x1; x += st) { const s = steepAt(x, z); if (s > 0.55 && inPoly(x, z, campus) && rimAt(x, z).d > 4 && !T.cutAt(x, z)) arc(x, z, 1.5, s > 1 ? "rgba(170,160,142,.6)" : `rgba(150,137,108,${Math.min(0.45, (s - 0.5) * 0.7)})`); }
      // 校內道路：先畫淺色路緣，再畫柏油
      C.roads.forEach(([, l]) => line(l, "#ddd7c9", 5.3)); C.roads.forEach(([, l]) => line(l, "#9b9b9d", 4.5));
    });
    // 操場：外圍是草地綠（12/17 使用者：操場旁只有一種綠）、藍色跑道、白色分道線
    C.areas.forEach((a) => {
      const p = ringOf(a.poly);
      if (a.kind === "track") {
        line(p, "#a9c978", 5, true); fill(p, "#5ea9d6");
        // 分道線：沿著球場外緣一圈一圈往外推（畫粗線再蓋掉中間），彎道才會平行
        const q = C.areas.find((o) => o.kind === "pitch");
        if (q) clip(p, () => { const r = ringOf(q.poly); for (let i = 5; i > 0; i--) { line(r, "#d8ecf5", 2.44 * i + 0.14, true); line(r, "#5ea9d6", 2.44 * i - 0.14, true); } });
        line(p, "#f4f1e8", 0.18, true);
      }
      if (a.kind === "pitch") { line(p, "#e6c069", 1, true); fill(p, "#cf8375"); }
      if (a.kind === "park") fill(p, "#a9c978");
    });
    { // 12/16 使用者藍線：中庭靠水塔、男生宿舍這一半都是石板（跟藍色樓梯前一樣），藍線右邊才是草地；樹留圓形樹穴
      const yard = [laneAt(-4.2, 7.75), laneAt(-27, 6.7), nxAt(0, -1), [17.4, -83.7], [21.6, -91.2], [27.9, -88.8], [33.8, -102.2], [37, -105], [40.8, -103.5], laneAt(0.3, 0), laneAt(LANE_TOP, 0.1), laneAt(LANE_TOP, 4.7), laneAt(-4.2, 4.7)];
      fill(yard, "#c9c4b8"); tiles(yard, [0.5, -0.866], 1.5, 1.1, 0.06, true, (r) => ["#c9c4b8", "#bdb8ac", "#d3cec2", "#b4afa3"][Math.floor(r * 4)]);
      line([laneAt(-4.2, 7.75), laneAt(-27, 6.7)], "#97989a", 0.3);
      clip(yard, () => spots.forEach(({ x, z }) => { if ((x - 17.4) * 0.448 - (z + 83.7) * 0.894 < NX_BED.w + 0.6) return; arc(x, z, 1.05, "#a8a397"); arc(x, z, 0.9, "#93a868"); }));
    }
    { // 男宿圍牆：牆內草地、牆前鋪樹皮的花圃（照片左邊）
      fill([laneAt(-5.3, -4.4), laneAt(0.5, -4.4), laneAt(1.9, -16.6), laneAt(-5.1, -16.6)], "#93a868");
      for (const p of PLANTERS.filter((q) => q.kind === "mulch")) { const b = [...p.rim, ...p.inner]; fill(b, "#8d634a"); spray(b, 900, ["#a37456", "#734c38", "#b58a68"], 0.08, 0.28, 0.6); }
    }
    for (const [s0, s1] of [[NX_BED.s0 - 0.3, 82], [-7.5, NX_BED.west[1] + 0.3]]) { const b = [nxAt(s0, -1), nxAt(s1, -1), nxAt(s1, NX_BED.w), nxAt(s0, NX_BED.w)]; fill(b, "#7f8a55"); spray(b, 260, ["#6d5a42", "#8a9a5c", "#5f7a45"], 0.3, 0.9, 0.4); } // 北牆低地花臺：泥土和雜草
    { // 水塔：一圈圈的石板（照片「水塔」）
      const [x, z] = WATER_TOWER; arc(x, z, 7.2, "#b9b4a8");
      for (const r of [4.4, 5.4, 6.4, 7.2]) arc(x, z, r, "#8f9a78", 0.12); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; line([[x + Math.cos(a) * 3.4, z + Math.sin(a) * 3.4], [x + Math.cos(a) * 7.2, z + Math.sin(a) * 7.2]], "#8f9a78", 0.1); }
    }
    paintCourts({ g, fill, line, arc, clip });
    // 校門口：柏油地面；上面是方石板廣場，縫裡長草（照片「圖書館正面」）
    fill(GATE_PAD, "#9b9b9d"); line(GATE_PAD, "#ddd7c9", 0.4, true); fill([[-33.6, -54.4], [-37.2, -56], [-42.8, -43.8], [-39.1, -42.2]], "#9b9b9d"); // 大門開口：柏油一路接到馬路
    { // 停車格（12/12 使用者截圖紅框）：勤學樓西南側，那排黃椰子和圍牆之間的柏油地，4 格、車頭朝圍牆
      const a = [-60.3, -33.2], u = [-0.622, 0.783], n = [0.783, 0.622], P = (s, d) => [a[0] + u[0] * s + n[0] * d, a[1] + u[1] * s + n[1] * d];
      fill([P(0.6, 0.3), P(14.6, 0.3), P(14.6, 5.2), P(0.6, 5.2)], "#9b9b9d");
      // 12/19：那 4 格照照片改成機車停車場和 1 格藍線汽車位（畫在下面）
      // （原本的白線已拿掉）
    }
    { // 復興大樓入口大樓梯前的無障礙車位（12/12 照片：藍線框、斜線區），在坡道右邊
      const c = [29.6, -47.2], u = [0.379, -0.926], n = [0.926, 0.379], P = (s, d) => [c[0] + u[0] * s + n[0] * d, c[1] + u[1] * s + n[1] * d];
      line([P(-2.8, -1.3), P(2.8, -1.3), P(2.8, 1.3), P(-2.8, 1.3)], "#4f9fd6", 0.14, true);
      line([P(-2.8, 1.3), P(-2.8, 2.6), P(2.8, 2.6), P(2.8, 1.3)], "#4f9fd6", 0.14, false);
      for (let s = -2.4; s < 2.8; s += 0.8) line([P(s, 1.4), P(s + 0.7, 2.5)], "#4f9fd6", 0.1);
    }
    { // 敬業樓和男生宿舍之間（12/16 照片）：石板坡道接中庭步道、右邊水泥地、花台旁的碎石空地、樓梯上面的水泥地
      const q = (s0, s1, d0, d1) => [laneAt(s0, d0), laneAt(s1, d0), laneAt(s1, d1), laneAt(s0, d1)];
      fill(q(-4.3, 3.6, 4.7, 9.5), "#8f8a76"); spray(q(-4.3, 3.4, 6.2, 9), 60, ["#7f9a58", "#a59d8c", "#b5826a"], 0.2, 0.6, 0.6);
      fill(q(LANE_TOP, 30, -0.5, 9), "#b5afa4"); line([laneAt(9, 7), laneAt(9.8, 24)], "#b5afa4", 3.4);
    }
    { // 12/14 影片：各段路的鋪面
      line(QX_LINK.map(([x, z]) => [x, z]), "#9b9b9d", 7.5); // 車道繞過勤學樓東北角接復興坡
      fill(QX_WEST, "#9b9b9d"); // 勤學樓西端外到圍牆：柏油
      fill(QX_FRONT, "#9b9b9d"); // 勤學樓前整片柏油
      fill([[-39.3, -40.2], [-41.7, -30.1], [-45.4, -25.8], [-57.9, -36], [-56, -37.2]], "#9b9b9d"); // 12/15 紅框：校門沿圍牆到停車格那段也是柏油平地
      { // 12/19 使用者照片：機車停車場——前半柏油畫藍線、後半淺色水泥畫白線和黃箭頭、靠圍牆花圃、1 格汽車位
        const L = (c, w, ...p) => line(p.map(([s, d]) => pkAt(s, d)), c, w), BL = "#4a7fc4", WH = "#f1eee6", YE = "#e8a92f";
        fill([pkAt(8, 0), pkAt(24, 0), pkAt(24.4, 7), pkAt(8, 7)], "#9b9b9d"); fill(PK_PAVE, "#c3bfb4"); spray(PK_PAVE, 260, ["#b5b1a6", "#cfcbc0", "#aba79c"], 0.1, 0.5, 0.35); fill(PK_BED, "#a9c978");
        for (const a of [5.5, 13.2]) { L(BL, 0.13, [a, 1], [a, 2.9], [a + 5, 2.9], [a + 5, 1]); for (let k = 1; k < 4; k++) L(BL, 0.08, [a + k * 1.25, 1], [a + k * 1.25, 2.9]); } // 中間留開口通到後棚
        L(BL, 0.13, [5.5, 6.6], [5.5, 4.8], [18.2, 4.8], [18.2, 6.6]);
        L(BL, 0.13, [-1.4, 4.1], [3.2, 4.1], [3.2, 6.5], [-1.4, 6.5], [-1.4, 4.1]);
        for (const [a, b] of [[13.1, 15.1], [17.8, 19.8], [19.9, 21.9]]) { L(WH, 0.1, [a, -0.8], [b, -0.8], [b, -8.8], [a, -8.8], [a, -0.8]); for (let d = -1.94; d > -8.7; d -= 1.14) L(WH, 0.07, [a, d], [b, d]); }
        const arrow = (s, d, q, v) => fill([[-0.9, -0.16], [0.1, -0.16], [0.1, -0.45], [0.9, 0], [0.1, 0.45], [0.1, 0.16], [-0.9, 0.16]].map(([x, y]) => (v ? pkAt(s + x * q, d + y) : pkAt(s + y, d + x * q))), YE);
        arrow(11.5, -1.6, 1); arrow(12.4, -3.2, -1); arrow(11.8, -7.6, -1); arrow(16.1, -2, 1); arrow(16.8, -5.4, -1);
      }
      fill(QX_DRIVE, "#9b9b9d"); // 勤學樓前柏油車道
      fill([[-28.4, -33.2], [-29.4, -35.6], [-30.5, -35.5], [-41.5, -38.6], [-41.2, -36.5], [-31.5, -31], [-28.2, -31.5]], "#9b9b9d"); // 校門柏油和車道的接縫：同一片柏油，不要白線和草
      fill(QX_ASPHALT, "#9b9b9d"); // 勤學樓東北角到復興坡：整片柏油（對空拍圖，沒有草地）
      { const p = [[-12.3, -20], [2.5, -12.3], [-5.9, -10.9], [-8.4, -9.2], [-12.4, -18.4]]; fill(p, "#c9c4b8"); tiles(p, [0.887, 0.462], 0.9, 0.9, 0.05, false, (r) => ["#c9c4b8", "#d3cec2", "#beb9ad"][Math.floor(r * 3)]); } // 行政大樓坡道旁花台之間的小石板走道
    for (const p of [XZ_PAVE, XZ_FRONT]) { fill(p, "#c9c4b8"); tiles(p, [0.889, 0.459], 1.3, 1.3, 0.06, false, (r) => ["#c9c4b8", "#d3cec2", "#beb9ad", "#dad6cb", "#c5c1b4"][Math.floor(r * 5)]); } // 行政大樓旁緩坡、樓梯頂：跟門口一樣的石板磚
      fill(LOW_ROAD, "#9b9b9d"); // 女生宿舍旁到科學館後面的柏油路（12/16 使用者：柏油全部同一色，不畫截水溝）
      const SL = (d) => offsetLine(SLOPE_PTS, d).map((p) => [p[0], p[1]]);
      const SP = (d) => offsetLine(SLOPE_PTS.slice(0, -2), d).map((p) => [p[0], p[1]]);
      line(SL(2.3), "#9b9b9d", 1.6); line(SL(3.65), "#cfc9bc", 1.3);
      const redTile = (p, u) => { fill(p, "#6e5c55"); tiles(p, u, 0.5, 0.5, 0.03, false, (r) => (r > 0.93 ? "#d9d3cc" : r > 0.8 ? "#c9a7a3" : ["#947a70", "#8a7067", "#9d8378"][Math.floor(r * 3.7)])); }; // 12/18 影片 IMG_7436：紅褐色地磚，夾幾塊粉紅、白色的
      { const a = SL(3.12), b = SL(4.3); for (let i = 0; i < a.length - 1; i++) { const L = Math.hypot(a[i + 1][0] - a[i][0], a[i + 1][1] - a[i][1]); redTile([a[i], a[i + 1], b[i + 1], b[i]], [(a[i + 1][0] - a[i][0]) / L, (a[i + 1][1] - a[i][1]) / L]); } line(a, "#c9c5ba", 0.22); } line(SP(5.75), "#7f9a55", 2.6); line(SP(7.05), "#b9b2a2", 0.3);
      fill([...SLOPE_DN, [-42.95, 60.4], [-40.95, 57], [-38.3, 52.8], [-35.2, 47.6], slAt(GATE_T[1], 7.9)], "#a9c978"); // 圍欄外面是操場邊的草地 // 復興坡：石板人行道、花台
      { // 12/15 篤行樓門口進操場的入口：綠色球場地面鋪到路邊、台階頂的平地是灰方磚、台階腳一條截水溝
        const q = (t0, t1, d0, d1) => [slAt(t0, d0), slAt(t1, d0), slAt(t1, d1), slAt(t0, d1)];
        fill(q(GATE_T[0], GATE_T[1], 4, 9), "#a9c978"); fill(q(GATE_T[0], GATE_T[1], 1.5, 4.2), "#9b9b9d"); line([slAt(GATE_T[0], 7.25), slAt(GATE_T[1], 7.25)], "#4d5250", 0.4);
      }
      fill([slAt(17.6, 1.5), slAt(31, 1.5), slAt(31, 4.3), slAt(17.6, 4.3)], "#9b9b9d"); // 12/19 照片：地下停車場入口前，柏油一路鋪到白磁磚牆腳
      const brick = (p, u) => { fill(p, "#a97f6d"); tiles(p, u, 0.8, 0.4, 0.03, true, (r) => ["#c9907c", "#bd8472", "#d39f8b", "#c48b78"][Math.floor(r * 4)]); };
      brick(RED_LANDING, [0.703, 0.711]); // 紅樓梯平台：紅磚
      fill(RED_ASPHALT, "#9b9b9d"); fill([rsAt(-1.2, -3), [2.6, -2.6], [-0.5, 2.5], [-1.5, 9.6], [6.6, 9.4], [8, 5.2], [12, -0.8], rsAt(-1.2, 4.7)], "#a9c978"); /* 樓梯腳到跑道：草地綠 */ fill(RED_BED, "#7f9a55"); spray(RED_BED, 60, ["#8fae5a", "#6f8a48", "#b5b04e"], 0.3, 0.9, 0.5); // 紅樓梯頂到廣場：整片柏油；樓梯左邊長花臺
      fill([awAt(-0.6, 0.4), awAt(20.4, 0.4), suAt(3.5, 0), suAt(12, 0), [12.5, -29]], "#9b9b9d"); // 行政大樓側面花台外緣到路面：柏油
      { // 12/17 使用者紅圈：花台、石板邊一路接到大紅樓梯旁
        const w = SLOPE_TOP_WALL, e = [SL(3)[0], suAt(2.6, 2.75), suAt(5.2, 2.6), suAt(12, 2.5)];
        fill([[-3.6, -7.3], suAt(0, 0.8), suAt(12, 0.8), suAt(12, 2.9), suAt(5.2, 2.9), suAt(2.6, 3), SL(3.05)[0], [-2.65, -5.65]], "#9b9b9d");
        fill([...w.slice(0, 4), rsAt(0, -4.6), rsAt(0, -3.1), [2.5, -3], SL(7.2)[0]], "#7f9a55"); spray([...w.slice(0, 4), rsAt(0, -3.1), [2.5, -3], SL(7.2)[0]], 70, ["#8fae5a", "#6f8a48", "#b5b04e"], 0.3, 0.9, 0.5);
        redTile([...e, ...w.slice(0, 4).reverse()], [0.853, -0.522]); line(e, "#c9c5ba", 0.22);
      }
      for (const [p, u] of [[HEX_PATH, [0.858, 0.514]], [HEX_PATH2, [0.95, 0.31]]]) { fill(p, "#86655a"); tiles(p, u, 0.52, 0.45, 0.035, true, (r) => ["#9b7464", "#8d695a", "#a47d6c", "#94705f"][Math.floor(r * 4)]); } // 咖啡紅六角磚小路
      for (const p of [ZJ_FRONT, ZJ_YARD]) fill(p, "#bdb8ad"); for (let s = 9; s < 53; s += 3) line([zjAt(s, -0.3), zjAt(s, 3.4)], "#a8705c", 0.14); line([zjAt(8.6, 1.7), zjAt(53, 1.7)], "#a8705c", 0.14); // 莊敬樓前：水泥地嵌紅磚線
      fill(FLAG_PAD, "#eeece6"); tiles(FLAG_PAD, [-0.513, 0.859], 0.6, 0.6, 0.025, false, (r) => ["#f1efea", "#e9e7e1", "#f4f2ee"][Math.floor(r * 3)]); // 升旗台：白方磁磚
      { // 12/18 使用者照片：自強樓、篤行樓前面的平台與人行道
        const G3 = (a) => (r) => a[Math.floor(r * a.length)], PV = G3(["#bab5aa", "#b0aba0", "#c3beb3", "#aaa59a"]), Zq = (s0, s1, d0, d1) => [zqAt(s0, d0), zqAt(s1, d0), zqAt(s1, d1), zqAt(s0, d1)], Dq = (s0, s1, d0, d1) => [dxAt(s0, d0), dxAt(s1, d0), dxAt(s1, d1), dxAt(s0, d1)], zu = [-0.4903, 0.8716], du = [-0.4878, 0.8729];
        const walk = offsetLine(SLOPE_PTS.slice(2, -1), -3.25).map((p) => [p[0], p[1]]); line(walk, "#d8d3c8", 1.5); line(walk, "#bfbab0", 1.2); // 人行道
        { // 12/18 使用者照片：兩棟之間的平台——靠馬路兩排方磚人行道和路緣，後面一片淺色水泥斜上去接草地
          const S = [19.1, 20.4, 21.6, 22.8, 24.2, 25.7], { f, b } = APRON, E = (g, k = 0) => S.map((s) => dxAt(s, g(s) + k)), ap = [...E(f), ...bend([...S].reverse().map((s) => dxAt(s, b(s))))];
          fill(ap, "#dad5c9"); g.save(); g.beginPath(); ap.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.clip(); spray(ap, 160, ["#e6e2d7", "#cbc6b9", "#d2cdc0", "#c2bdb0"], 0.15, 0.6, 0.35); g.restore();
          const wk = [...E(f), ...E(f, 1.24).reverse()], a = dxAt(19.1, f(19.1)), c = dxAt(25.7, f(25.7)), l = Math.hypot(c[0] - a[0], c[1] - a[1]); fill(wk, "#a9a499"); tiles(wk, [(c[0] - a[0]) / l, (c[1] - a[1]) / l], 0.62, 0.62, 0.035, false, G3(["#d0ccc2", "#c7c3b8", "#d8d4ca"])); line(E(f, 1.36), "#bdb8ac", 0.26); }
        { const p = [zqAt(-0.8, 0), zqAt(-0.8, 4.6), zqAt(1.6, 4.4), zqAt(1.3, 2), zqAt(7.85, 2), zqAt(7.6, 3.6), zqAt(7.6, 4.7), zqAt(10.4, 4.9), zqAt(13.1, 5.3), zqAt(13, -0.5), zqAt(11, -0.5)]; fill(p, "#a8a398"); tiles(p, zu, 0.6, 0.6, 0.03, false, PV); } // 自強樓平台：灰方磚
        fill([zqAt(13, 2.7), zqAt(18.4, 2.7), zqAt(18.4, 5.4), zqAt(13, 5.1)], "#bfbab0");
        fill([[18.4, 2.6], [25.4, 2.6], [25.4, 5.5], [21, 7], [17.2, 6.8], [17.2, 5.4], [18.4, 5]].map(([s, d]) => zqAt(s, d)), "#9b9b9d"); // 12/19 切掉的尖角補成柏油
        fill([[18.4, 2.6], [24.9, 2.6], [25.3, 2.6], [25.3, 3.4], [20.2, 3.9], [18.6, 5.2], [16.7, 5.9], [13.2, 5.75], [13.2, 4.9], [16.7, 4.6]].map(([s, d]) => zqAt(s, d)), "#bfbab0"); // 高台石牆腳到柏油路
        fill(Zq(11, 13.2, -54, 0.9), "#a3a192"); line([zqAt(12.75, -54), zqAt(12.75, -0.6)], "#bab8aa", 0.22); line([zqAt(13.22, -54), zqAt(13.22, 0.9)], "#8d7a5f", 0.12); // 影片：深灰水泥地，外側一條補過的排水溝
        { const p = Zq(7.95, 12.85, -0.6, 1); fill(p, "#bdbab0"); spray(p, 260, ["#d2cfc6", "#9c998f"], 0.03, 0.07, 0.7); } // 樓梯頂：洗石子 // 沿走廊的水泥地
        { const p = Dq(9.6, 14.5, -0.2, 2.5); fill(p, "#a8a398"); tiles(p, du, 0.6, 0.6, 0.03, false, PV); const b = Dq(0, 9.6, 0, 2); fill(b, "#a8a398"); tiles(b, [0.8729, 0.4878], 2, 0.5, 0.03, false, G3(["#c3beb3", "#b7b2a7", "#8f8c86"])); } // 公佈欄前：深淺條紋石板
        { // 12/18 三樓往下拍的照片：兩塊平台顏色不同。第一塊（靠樓梯）寬、深灰石磚、白卵石滾邊繞過大榕樹；往裡縮窄成第二塊，開頭一段淺灰新磚，再過去是中灰舊磚
          const A = [dxAt(13.9, -0.7), dxAt(18.6, -0.7), dxAt(18.2, -10.9), dxAt(16.4, -12.1), dxAt(13.9, -12.1)], small = (d) => { const b = Dq(13.9, 18.3, d - 0.3, d + 0.3); fill(b, "#5d6055"); tiles(b, du, 0.2, 0.2, 0.025, false, G3(["#85888a", "#797c7e", "#929495"])); };
          fill(A, "#595c55"); tiles(A, du, 0.95, 0.42, 0.04, true, G3(["#7d8083", "#73767a", "#888b8d", "#6b6e72"])); small(-5.6); small(-9.3);
          const N2 = Dq(13.9, 16.4, -16.6, -12.1), O2 = Dq(13.9, 16.4, -42, -16.6); fill(N2, "#b5b4ae"); tiles(N2, du, 0.95, 0.42, 0.03, true, G3(["#dddcd7", "#d3d2cd", "#e4e3de"])); fill(O2, "#8a877a"); tiles(O2, du, 0.8, 0.36, 0.035, true, G3(["#b0ada3", "#a5a298", "#bab7ad", "#9c998f"]));
          line([dxAt(18.2, -10.9), dxAt(16.4, -12.1), dxAt(16.4, -16.6)], "#efede6", 0.2); line([dxAt(13.9, -12.1), dxAt(16.4, -12.1)], "#c4c2ba", 0.1);
          const CM = Dq(11.4, 13.9, -50, 0.1); fill(Dq(13.8, 14.7, -1, 0.25), "#a19d91"); fill(CM, "#a19d91"); spray(CM, 300, ["#aeaa9e", "#938f84"], 0.1, 0.5, 0.35); line([dxAt(13, -50), dxAt(13, 0)], "#87837a", 0.07); // 走廊外兩道水泥地
          const soil = bend([[13.95, -1], [15.3, -1.1], [16.4, -1.3], [16.3, -2.1], [15.9, -3.1], [16.1, -4.2], [17, -4.9], [17.8, -5.4], [18.2, -6.4], [18.3, -8.6], [18.2, -10.9]].map(([s, d]) => dxAt(s, d)));
          fill([...soil, dxAt(19, -11.4), dxAt(19, -0.6), dxAt(13.95, -0.6)], "#7c664c"); line(soil, "#b9b4a6", 0.5);
          for (let i = 0; i < soil.length - 1; i++) { const [a, b] = [soil[i], soil[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.16)); for (let k = 0; k < n; k++) for (const w of [-0.15, 0, 0.15]) { const t = (k + rnd() * 0.5) / n; arc(a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / L) * w, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / L) * w, 0.06 + rnd() * 0.025, rnd() > 0.5 ? "#fbf9f2" : "#eeeade"); } } } // 白色卵石滾邊
      }
      line(COVERWAY, "#cfc9bc", 3.2); line(COVERWAY, "#c6c0b3", 0.08); // 風雨走廊底下的步道
      fill(FX_WALK, "#9b9b9d"); // 中正堂與復興大樓之間的路（12/19 照片：柏油）
      { // 東側門前：一整片柏油，鐵門裡面地上畫黃色網狀線（照片）
        fill(SIDE_PAD, "#9b9b9d"); { // 12/19 使用者照片＋影片：東門下來的小路，左邊柏油斜坡、右邊草磚路接深灰方磚
          const G = (a) => (r) => a[Math.floor(r * a.length)], R = [hkAt(23.7, 9.1), ...EG.S(20, -17, 14).map((s) => hkAt(s, EG.c(s))), [66.9, 24], [62.9, 32.2]], u = [-0.514, 0.858], Q = (s0, s1, f, h) => [...EG.S(s0, s1, 8).map((s) => hkAt(s, f(s))), ...EG.S(s1, s0, 8).map((s) => hkAt(s, h(s)))], I = EG.in;
          fill(Q(20.3, -21.2, () => 0, (s) => EG.c(s) + 2.6), "#a9c978"); line(R.slice(3), "#ddd7c9", 5.8); line(R, "#9b9b9d", 5.3); { const p = Q(-20.4, -21.2, (s) => I(s) - 0.4, (s) => EG.out(s) + 0.4); fill(p, "#a4a9ab"); tiles(p, u, 0.5, 0.5, 0.035, false, G(["#626a73", "#59616a"])); } line(EG.S(19.4, -20.6, 16).map((s) => hkAt(s, EG.out(s) + 0.22)), "#c9c5ba", 0.4);
          { const p = Q(19.8, 2, (s) => I(s) - 4.6, (s) => I(s) - 2.4); fill(p, "#bdb7a6"); tiles(p, [0.243, 0.97], 0.42, 0.42, 0.13, false, G(["#8fae5a", "#86a052", "#9a9a78", "#93a868"])); }
          { const p = Q(19.8, 2.2, (s) => I(s) - 2.3, (s) => I(s) - 0.7); fill(p, "#dcd8cc"); spray(p, 60, ["#cfcabd", "#e6e2d7", "#c4c8a8"], 0.1, 0.4, 0.5); } // 靠花台一條補過的水泥
          const SL = G(["#626a73", "#59616a", "#6b737c", "#5f6870"]);
          for (const p of [Q(2, -3.4, (s) => 2.2 - s * 0.09, I), Q(-3.4, -21.2, () => 6.4, I), EG_END]) { fill(p, "#a4a9ab"); tiles(p, u, 0.5, 0.5, 0.035, false, SL); }
          { const p = [hkAt(EG_YARD.s0, 0), hkAt(EG_YARD.s1, 0), hkAt(EG_YARD.s1, EG_YARD.o), hkAt(EG_YARD.s0, EG_YARD.o)]; fill(p, "#9b9b9d"); fill([fxAt(46, 11.7), fxAt(53.5, 12.2), fxAt(53.5, 15), fxAt(46, 15)], "#9b9b9d"); }
          { // 藝術大樓前面：深褐色石磚路，靠莊敬樓那側一條鐵格柵
            const K = [[65.2, 28], [62.9, 32.2], [55, 53], [48, 71], [44.6, 80], [41, 89.8], [36, 107]], P = (d) => offsetLine(K, d).map((q) => [q[0], q[1]]), a = P(-2.6), b = P(2.6); for (let i = 0; i < K.length - 1; i++) { const L = Math.hypot(K[i + 1][0] - K[i][0], K[i + 1][1] - K[i][1]), p = [a[i], a[i + 1], b[i + 1], b[i]]; fill(p, "#85827e"); tiles(p, [(K[i + 1][0] - K[i][0]) / L, (K[i + 1][1] - K[i][1]) / L], 0.42, 0.42, 0.03, false, G(["#989592", "#93908c", "#9d9a96", "#959390"])); } // 12/19 使用者：影片裡偏黑是因為潮濕，乾的時候跟柏油差不多
            for (let s = -2.4; s < 76; s += 4.6) { let r = s, i = 0, L = 0; for (; i < K.length - 2; i++) { L = Math.hypot(K[i + 1][0] - K[i][0], K[i + 1][1] - K[i][1]); if (r < L) break; r -= L; } L = Math.hypot(K[i + 1][0] - K[i][0], K[i + 1][1] - K[i][1]); if (r < 0) continue; const m = (A) => [A[i][0] + ((A[i + 1][0] - A[i][0]) * r) / L, A[i][1] + ((A[i + 1][1] - A[i][1]) * r) / L]; line([m(a), m(b)], "#aba8a2", 0.34); } // 每隔幾公尺一排淺色壓花磚
            { const g = [zbAt(-0.6, -2.8), zbAt(-0.6, -1.6), zbAt(6, -1.85), zbAt(12, -2.5), zbAt(12, -3.6), zbAt(6, -3.2)]; fill(g, "#a9c978"); line(g.slice(1, 4), "#77756f", 0.16); } // 藝術大樓牆腳的草地（指示牌立在這裡）
            const w = a[1][0] < b[1][0] ? -1 : 1; line(P(w * 2.5), "#c4c0b4", 1); line(P(w * 2.5), "#565b5e", 0.62); line(P(w * 2.5), "#83898b", 0.05); line(P(w * 2.32), "#83898b", 0.04); line(P(w * 2.68), "#83898b", 0.04); line(P(w * -2.6), "#c9c5ba", 0.3);
            { // 12/19 影片：科學館南側石板路、水泥空地、雙黃線柏油路、地下停車場口
              const q = (t0, t1, d0, d1) => [bdAt(t0, d0), bdAt(t1, d0), bdAt(t1, d1), bdAt(t0, d1)], Y = "#e0b23c", a = offsetLine(SG_PATH, -0.95), b = offsetLine(SG_PATH, 0.95);
              fill(SG_YARD, "#c6bfb0"); spray(SG_YARD, 120, ["#d3cdbf", "#b4ad9e", "#bdb6a7"], 0.3, 1.2, 0.35); { const p = q(50, 56, 2.6, 6.4); fill(p, "#bdb6a8"); spray(p, 40, ["#cbc5b7", "#aca596"], 0.2, 0.7, 0.4); }
              fill(q(7, 50, 0.1, 1.35), "#c2beb1"); line([bdAt(7, 1.4), bdAt(50, 1.4)], "#dedacd", 0.22); // 對面的水泥人行道和路緣
              for (const o of [-0.17, 0.17]) line([bdAt(10, 3.5 + o), bdAt(42.5, 3.5 + o)], "#f4b91f", 0.17); // 12/19 使用者：雙黃線（影片：從停車場口前到小南門轉角前）
              line([bdAt(49.9, 1.5), bdAt(49.9, 4.1)], "#eeece4", 0.28); // 斜坡底的白線
              { const p = q(44.2, 49.8, 4.2, 6.35); fill(p, "#8f9c86"); line(p, Y, 0.12, true); clip(p, () => { for (let k = -4; k < 8; k += 1.1) { line([bdAt(44.2 + k, 4.2), bdAt(46.4 + k, 6.35)], Y, 0.08); line([bdAt(44.2 + k, 6.35), bdAt(46.4 + k, 4.2)], Y, 0.08); } }); }
              { // 12/19 影片 IMG_7410／7411：科學館中庭——深灰壓花水泥、灰紅相間方磚、樓梯上下的水泥地、水溝蓋
                const S = (...a) => a.map((p) => scAt(...p)), court = S([36.9, 2.4], [37, 5.7], [43.6, 5.7], [43.6, 16.6], [20, 17.1], [18.6, 14.9], [18.6, 12.4], [23.6, 11.8], [23.6, 7.2], [31, 2.8]), u = [0.529, -0.849];
                fill(S([43.3, 8.7], [51, 8.5], [51, 5.6], [60.5, 5.6], [60.5, 11.6], [54.5, 11.6], [54.5, 13.4], [43.3, 13.6]), "#c2bfb5"); fill(S([8, 0.7], [36.9, 0.7], [36.9, 3.2], [8, 3.2]), "#c6bfb0");
                fill(court, "#8f9188"); spray(court, 160, ["#7f8278", "#9b9d93", "#868c74"], 0.25, 1, 0.4);
                tiles(S([43.6, 8.9], [43.6, 13.1], [34.5, 12.6], [32.6, 11.2], [32.6, 9.4], [34, 8]), u, 0.5, 0.5, 0.03, false, (r) => ["#c9c5ba", "#bfbbb0", "#cfcbc1", "#c4c0b5", "#c9c5ba", "#bfbbb0", "#c4a195"][Math.floor(r * 7)]);
                for (const [s, d] of [[38, 13.9], [29, 10.5]]) { const p = S([s, d], [s + 1.1, d], [s + 1.1, d + 0.8], [s, d + 0.8]); fill(p, "#4d5250"); for (let i = 1; i < 5; i++) line(S([s + i * 0.22, d], [s + i * 0.22, d + 0.8]), "#8d928f", 0.05); }
              }
              { // 12/19 照片：小田園（泥土、菜、紅磚小徑）、路左邊的花床、欄杆和石板路之間的落葉地
                const g = FK.garden; fill(g, "#7d6148"); spray(g, 120, ["#8f7154", "#6b5039", "#7f9a4f", "#93ad5c"], 0.15, 0.6, 0.6); for (const s of [27, 31]) { const p = [gdAt(s, 2.2), gdAt(s + 0.7, 2.2), gdAt(s + 0.7, 5.6), gdAt(s, 5.6)]; tiles(p, [0.874, 0.487], 0.4, 0.2, 0.04, true, G(["#b0604a", "#a35542", "#bc6f57"])); }
                fill(FK.bed, "#6f8a48"); spray(FK.bed, 70, ["#86a356", "#5c7439", "#97b465"], 0.15, 0.6, 0.6);
                const m = [fkAt(3, 3.2), fkAt(18.5, 3.2), fkAt(18.5, 7.5), fkAt(10, 7), fkAt(4, 4.6)]; spray(m, 160, ["#a8794d", "#8c6440", "#b98a58", "#7d8f4c"], 0.08, 0.24, 0.7);
              }
              for (let i = 0; i < SG_PATH.length - 1; i++) { const [p, r] = [SG_PATH[i], SG_PATH[i + 1]], L = Math.hypot(r[0] - p[0], r[1] - p[1]), s = [a[i], a[i + 1], b[i + 1], b[i]].map((v) => [v[0], v[1]]); fill(s, "#93a868"); tiles(s, [-(r[1] - p[1]) / L, (r[0] - p[0]) / L], 1.05, 0.46, 0.07, true, G(["#8f918c", "#7b7e7a", "#a3a49d", "#6f7370"])); }
            }
            // 往莊敬樓後面的樓梯頂平台、下面的草磚地（落葉）、後面的草地
            fill(ZB_LOW, "#a9c978"); const B = [zbAt(0, 3.75), zbAt(9.4, 3.75), zbAt(9.4, 9), zbAt(6, 15.6), zbAt(0, 15)]; fill(B, "#b3ab98"); tiles(B, [0.243, 0.97], 0.42, 0.42, 0.13, false, G(["#8c9a62", "#a3805f", "#94956e", "#9c8a68"])); spray(B, 160, ["#b0704a", "#9a5f40", "#c48a5a"], 0.04, 0.1, 0.8);
            fill(ZB_TOP, "#a4a9ab"); tiles(ZB_TOP, [-0.355, 0.935], 0.5, 0.5, 0.035, false, G(["#626a73", "#59616a", "#6b737c", "#5f6870"]));
          } }
        { const E = [fxAt(54.2, 6.7), fxAt(55.2, 5.6), fxAt(57, 4.9), fxAt(60, 4.8), fxAt(63, 5), fxAt(65, 4.4), [103.6, -28.3]], V = [...E, [101.5, -28.4], fxAt(62, 2.2), fxAt(54.2, 0.9)]; fill(V, "#a09a74"); spray(V, 150, ["#b3a77c", "#8d9560", "#8f8468"], 0.15, 0.5, 0.6); line(E, "#c4c0b6", 0.5); line(E, "#c2604a", 0.14); } // 牌子牆前的草地、路緣、紅線
        fill([fxAt(51, 2), fxAt(54.1, 2), fxAt(54.1, 7.3), fxAt(51, 7.3)], "#9b9b9d"); const q = [fxAt(50, 7.2), fxAt(53.6, 7.2), fxAt(53.6, 11.2), fxAt(50, 11.2)], Y = "#e0b23c"; fill(q, "#9b9b9d"); line(q, Y, 0.13, true);
        clip(q, () => { for (let k = -8; k < 8; k++) { line([fxAt(50 + k, 7.2), fxAt(54 + k, 11.2)], Y, 0.09); line([fxAt(50 + k, 11.2), fxAt(54 + k, 7.2)], Y, 0.09); } });
      }
      fill([fxAt(-0.5, 4.8), fxAt(24.1, 3.4), fxAt(24.1, 8), fxAt(-0.5, 8)], "#9b9b9d"); // 12/19 照片：石牆直接落在柏油上
      fill(FX_PLANTER, "#6f8f4c"); spray(FX_PLANTER, 90, ["#7d9c57", "#62803f"], 0.4, 1.6, 0.3); // 復興大樓前花台
    }
    fill(STONE_PAD, "#93a573"); tiles(STONE_PAD, [0.889, 0.459], 1.3, 1.3, 0.06, false, (r) => ["#c9c4b8", "#d3cec2", "#beb9ad", "#dad6cb", "#c5c1b4"][Math.floor(r * 5)]); line(STONE_PAD, "#e6e0d3", 0.45, true);
    // 圖書館前水泥平台（要畫在石板地後面，不然被石板地的綠縫蓋掉）
    fill(LIB_TERRACE, "#cdc8bd"); tiles(LIB_TERRACE, [0.888, 0.459], 2.4, 2.4, 0.03, false, (r) => ["#cdc8bd", "#c6c1b5", "#d3cec3"][Math.floor(r * 3)]);
    fill(BRICK, "#a97f6d"); tiles(BRICK, [0.898, 0.44], 0.8, 0.4, 0.03, true, (r) => ["#c9907c", "#bd8472", "#d39f8b", "#b9a497", "#c48b78"][Math.floor(r * 5)]);
    // 中正堂門口（12/16 使用者空拍照）：柏油地上一朵四瓣花——四片深色石片花瓣、淺色水泥框，兩個交叉的梭形圍出中間的圓，圓裡是三角校徽
    fill(PZ, "#9b9b9d");
    // 12/17 使用者：草坪外圍的洗石子水泥地（畫在四瓣花之前，花在上面）
    fill([libAt(35.5, -6.3), libAt(43, -6.3), libAt(43, 4), libAt(35.5, 4)], "#9b9b9d");
      { const q = [libAt(31, -7), libAt(38.9, -7), libAt(38.9, 4.2), libAt(35, 4.2), libAt(35, 0), libAt(31, 0)]; fill(q, "#cdc8bd"); tiles(q, [0.888, 0.459], 1.8, 1.8, 0.03, false, (r) => ["#cdc8bd", "#c6c1b5", "#d3cec3"][Math.floor(r * 3)]); } // 12/19 側門左邊樓梯腳的低走道
      fill(LAWN_CONC, "#b9b4a8"); spray(LAWN_CONC, 1500, ["#a49f93", "#cdc8bc", "#938e84", "#d8d4c9"], 0.04, 0.11, 0.6);
    for (const [a, b] of [[[28.9, -56.5], [25.5, -56.6]], [[27.3, -52.2], [24.9, -52.5]], [[25.4, -49.2], [22.9, -49.2]], [[22, -46], [20.9, -47.4]]]) line([a, b], "#97928797", 0.07);
    line(LAWN_RIM, "#dad6ca", 0.22);
    clip(PZ, () => {
      const [lx, lz] = [25.55, -33.6] /* 12/17 使用者：往下移到白塔旁邊（空拍圖：圖騰上緣對到白塔中間） */, K = 0.84, R = 7.6 * K /* 12/17 使用者：圖騰縮小一點，跟洗石子地分開 */, at = ([a, b], r) => [lx + (-0.514 * a + 0.858 * b) * r, lz + (0.858 * a + 0.514 * b) * r], CON = "#c4c0b3"; // a＝照片的下、b＝照片的右（往中正堂）
      const q = (p, c, e) => Array.from({ length: 16 }, (_, i) => { const t = i / 16, m = 1 - t; return at([m * m * p[0] + 2 * m * t * c[0] + t * t * e[0], m * m * p[1] + 2 * m * t * c[1] + t * t * e[1]], R); });
      const N = [[-1, 0], [0, 1], [1, 0], [0, -1]], rim = N.flatMap((p, i) => { const e = N[(i + 1) % 4], k = [(p[0] + e[0]) * 1.1, (p[1] + e[1]) * 1.1], out = (u, v, n) => [(u[0] + v[0]) / 2 + n[0] * 0.24, (u[1] + v[1]) / 2 + n[1] * 0.24]; return [...q(p, out(p, k, p), k), ...q(k, out(k, e, e), e)]; });
      fill(rim, "#6f6f75"); tiles(rim, [0.514, -0.858], 0.62, 0.46, 0.035, true, (r) => ["#7b7b81", "#84848a", "#74747a", "#8b8a8f"][Math.floor(r * 4)]);
      clip(rim, () => line(rim, CON, 2.1 * K, true)); line(rim, "#dedacc", 0.16, true);
      for (const [p, e, c] of [[N[0], N[2], [0, 0.98]], [N[0], N[2], [0, -0.98]], [N[3], N[1], [-0.98, 0]], [N[3], N[1], [0.98, 0]]]) { const l = [...q(p, c, e), at(e, R)]; line(l, "#dedacc", 0.8 * K + 0.22); line(l, CON, 0.8 * K); }
      arc(lx, lz, R * 0.5, CON);
      const tri = (r) => [Math.PI, Math.PI / 3, -Math.PI / 3].map((a) => at([Math.cos(a) + 0.08, Math.sin(a)], r));
      const tr = tri(2.35 * K); line(tr, "#77767a", 1.35 * K, true); line(tr, "#f6f4ee", 0.95 * K, true); fill(tr, "#f6f4ee"); // 灰框、白底
      EMBLEM.forEach(([c, ...ps]) => ps.forEach((p) => { const o = p.map((v) => at([v[0] + 0.05, v[1]], 3.1 * K)); fill(o, c); line(o, c, 0.05, true); }));
    });
    // 12/12 使用者：圖書館東側白色圍欄圍起來的地方鋪草地
    fill(LAWN, "#a9c978");
    // 柔和暗部：建築牆腳一圈、樹底下一圈（等於把環境光遮蔽畫死在貼圖上，手機不用即時算）
    const ao = quality < 2 ? [7, 5.4, 4, 2.8, 1.7, 0.8] : [6, 3.6, 1.8], aa = quality < 2 ? 0.075 : 0.12;
    const hall = [[-26.75, -18.5], [-26.75, 18.5], [26.75, 18.5], [26.75, -18.5]].map(([L, s]) => [50.9 + 0.514 * L + 0.858 * s, -13.65 - 0.858 * L + 0.514 * s]);
    const houses = C.buildings.map((b) => ({ b, p: b.name === "中正堂" ? hall : ringOf(b.poly) }));
    if (!shadow) { // 低畫質沒有即時影子：直接把影子畫在地上
      const s = canvasFor(IN, cv.width > cv.height ? cv.width / 2 : cv.height / 2), q = pen(s.g), ux = -SUN_DIR[0] / SUN_DIR[1], uz = -SUN_DIR[2] / SUN_DIR[1];
      houses.forEach(({ b, p }) => { const h = Math.min(16, b.top - hAt(b.c[0], b.c[1])); for (let t = 0; t <= h; t += 0.8) q.fill(p.map(([x, z]) => [x + ux * t, z + uz * t]), "#3a3650"); });
      spots.forEach(({ x, z, r, h }) => { for (let t = 1; t < 5; t++) q.arc(x + ux * t * h, z + uz * t * h, r * 0.75, "#3a3650"); });
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.3; g.drawImage(s.cv, 0, 0, cv.width, cv.height); g.restore(); s.cv.width = s.cv.height = 1;
    }
    g.save(); // 12/16 使用者：柏油都要同一色——牆腳的暗部不畫在柏油上
    const FXP = [[12.5, -29], [10.3, -16.1], ...SLOPE_PTS], FXR = [...offsetLine(FXP, -2.3), ...offsetLine(FXP, 2.6).reverse()]; // 復興坡路面
    for (const a of [LOW_ROAD, QX_FRONT, QX_DRIVE, QX_WEST, PK_PAVE, QX_ASPHALT, GATE_PAD, RED_ASPHALT, SIDE_PAD, PZ, FXR, [awAt(-0.6, 2.2), awAt(16.5, 2.2), awAt(19.8, 1), awAt(20.4, 0.4), [12.5, -29]]]) { g.beginPath(); g.rect(IN.x0 - 9, IN.z0 - 9, IN.x1 - IN.x0 + 18, IN.z1 - IN.z0 + 18); a.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); g.clip("evenodd"); }
    houses.forEach(({ p }) => ao.forEach((w) => line(p, `rgba(62,58,84,${aa})`, w, true)));
    g.restore();
    spots.forEach(({ x, z, r }) => { const q = g.createRadialGradient(x, z, 0, x, z, r * 1.15); q.addColorStop(0, "rgba(44,62,52,.42)"); q.addColorStop(0.6, "rgba(44,62,52,.2)"); q.addColorStop(1, "rgba(44,62,52,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, z, r * 1.15, 0, 6.3); g.fill(); });
    return toTex(cv);
  }
  // 三面籃球場（照空拍圖與現場照片）：藍綠球場、紅色禁區和中圈、三分線、白色邊線
  function paintCourts({ fill, line, arc, clip }) {
    const K = courtsOf(C);
    if (!K) return;
    const W = "#f7f5ee", lw = 0.13, hl = K.len / 2, hw = K.wid / 2, base = Math.atan2(K.S[1], K.S[0]);
    const r = (k, a, b, ha, hb) => [[-ha, -hb], [ha, -hb], [ha, hb], [-ha, hb]].map(([p, q]) => K.at(k, a + p, b + q));
    for (const k of [-1, 0, 1]) {
      const court = r(k, 0, 0, hw, hl), c = K.at(k, 0, 0);
      fill(court, "#4fa39f");
      arc(...c, 1.8, "#cf7467"); arc(...c, 1.8, W, lw); line([K.at(k, -hw, 0), K.at(k, hw, 0)], W, lw);
      for (const s of [-1, 1]) {
        const ft = s * (hl - 5.8), hoop = K.at(k, 0, s * (hl - 1.575)), f = K.at(k, 0, ft), R3 = Math.min(6.75, hw - 0.6);
        fill(r(k, 0, s * (hl - 2.9), 2.45, 2.9), "#cf7467"); line(r(k, 0, s * (hl - 2.9), 2.45, 2.9), W, lw, true);
        arc(...f, 1.8, W, lw, base + (s > 0 ? Math.PI / 2 : -Math.PI / 2), base + (s > 0 ? Math.PI * 1.5 : Math.PI / 2)); // 罰球圈
        clip(court, () => arc(...hoop, R3, W, lw, base + (s > 0 ? Math.PI / 2 : -Math.PI / 2), base + (s > 0 ? Math.PI * 1.5 : Math.PI / 2)));                   // 三分線
        for (const q of [-1, 1]) line([K.at(k, q * R3, s * hl), K.at(k, q * R3, s * (hl - 1.575))], W, lw);
      }
      line(court, W, 0.16, true);
    }
    // 12/16 使用者空拍照：三面籃球場的兩頭各一面長方形排球場（18×9 公尺，長邊一樣橫跨操場）
    for (const s of [-1, 1]) {
      const a = s * (K.gap + hw + 1.3 + 4.5), v = r(0, a, 0, 4.5, 9);
      fill(v, "#4fa39f"); for (const b of [-3, 0, 3]) line([K.at(0, a - 4.5, b), K.at(0, a + 4.5, b)], W, lw); line(v, W, 0.16, true);
    }
  }
  /* ---------- 校外：像白色的卡紙底座，只留淡淡的路 ---------- */
  function outside(g, R) {
    const { line } = pen(g);
    g.fillStyle = "#efe9dd"; g.fillRect(R.x0, R.z0, R.x1 - R.x0, R.z1 - R.z0);
    C.roads.forEach(([kd, l]) => line(l, "#dcd5c8", roadCols[kd] || 6));
    (C.water || []).forEach(([, l]) => line(l, "#cfdcdc", 6));
  }

  // 近看時地面的細紋：一小張重複的雜點乘上去，貼圖不用做到很大也不會糊成一片
  const detail = (() => {
    const N = 256, cv = document.createElement("canvas"), g = cv.getContext("2d"), r = rng(31); cv.width = cv.height = N;
    g.fillStyle = "#808080"; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 5200; i++) { const v = r() < 0.5 ? 70 + r() * 40 : 150 + r() * 50, x = r() * N, y = r() * N, w = 1 + r() * 2.4; g.fillStyle = `rgba(${v},${v},${v},.55)`; for (const ox of [0, -N]) for (const oy of [0, -N]) g.fillRect(x + ox, y + oy, w, w); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = quality < 2 ? 4 : 1; return t;
  })();
  const matOf = (map, fine) => {
    const m = new THREE.MeshLambertMaterial({ map });
    if (fine) m.onBeforeCompile = (s) => {
      s.uniforms.uDetail = { value: detail }; s.uniforms.uRep = { value: new THREE.Vector2((IN.x1 - IN.x0) / 5, (IN.z1 - IN.z0) / 5) };
      s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform sampler2D uDetail; uniform vec2 uRep;\nvoid main() {")
        .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb *= 0.78 + 0.44 * texture2D(uDetail, vMapUv * uRep).r;");
    };
    return m;
  };

  /* ---------- 網格：2 公尺一格；樓梯、校界圍牆附近細分成半公尺，邊緣才會貼齊 ---------- */
  function mesh(R, skip, map, fine) {
    const pos = [], uv = [], idx = [], at = new Map(), key = (x, z) => Math.round(x * 4) * 100003 + Math.round(z * 4);
    // 細格子（4×4）和粗格子相鄰的那條邊：中間的點拉回直線上，兩邊才接得起來，不會漏出白色細縫
    const memo = new Map(), fineAt = (x, z) => {
      if (!fine || x < R.x0 - 0.1 || z < R.z0 - 0.1 || x > R.x1 - 0.1 || z > R.z1 - 0.1) return false;
      const k = key(x, z); let v = memo.get(k);
      if (v === undefined) { v = !!(T.cutAt(x + 1, z + 1) || near(x + 1, z + 1, 2.2) || (rimAt(x + 1, z + 1).d < 1.7 && (steepAt(x + 1, z + 1) > 0.25 || drop(x, z)))); memo.set(k, v); }
      return v;
    };
    const yAt = (x, z) => {
      const i = (x - R.x0) / cell, j = (z - R.z0) / cell, i0 = Math.floor(i + 1e-6), j0 = Math.floor(j + 1e-6), u = i - i0, v = j - j0, X = R.x0 + i0 * cell, Z = R.z0 + j0 * cell;
      if (u < 1e-4 && v > 1e-4 && !(fineAt(X, Z) && fineAt(X - cell, Z))) return hDraw(X, Z) * (1 - v) + hDraw(X, Z + cell) * v;
      if (v < 1e-4 && u > 1e-4 && !(fineAt(X, Z) && fineAt(X, Z - cell))) return hDraw(X, Z) * (1 - u) + hDraw(X + cell, Z) * u;
      return hDraw(x, z);
    };
    const vert = (x, z) => { const k = key(x, z); let i = at.get(k); if (i === undefined) { i = pos.length / 3; at.set(k, i); pos.push(x, yAt(x, z), z); uv.push((x - R.x0) / (R.x1 - R.x0), (z - R.z0) / (R.z1 - R.z0)); } return i; };
    const drop = (x, z) => { const q = [hDraw(x, z), hDraw(x + cell, z), hDraw(x, z + cell), hDraw(x + cell, z + cell)]; return Math.max(...q) - Math.min(...q) > 0.4; }; // 圍牆兩側有高低差的格子要細分，不然會切成鋸齒
    // 跨過擋土牆的三角形：沿牆切成兩半，各用自己那一側的高度（T.cutAt）
    const tri = (...v) => {
      const P = v.map((i) => [pos[i * 3], pos[i * 3 + 2]]), B = P.map(([x, z]) => T.cutAt(x, z));
      if (B.some((b) => !b || b.d > 1) || B.every((b) => b.pr >= 0) || B.every((b) => b.pr < 0)) { idx.push(...v); return; }
      for (const s of [1, -1]) {
        const out = [];
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3, di = B[i].pr * s, dj = B[j].pr * s;
          if (di >= 0) out.push([...P[i], T.cutH(B[i], ...P[i], s)]);
          if ((di >= 0) !== (dj >= 0)) { const t = di / (di - dj), x = P[i][0] + (P[j][0] - P[i][0]) * t, z = P[i][1] + (P[j][1] - P[i][1]) * t; out.push([x, z, T.cutH({ ...B[i], c: [x, z], d: 0 }, x, z, s)]); }
        }
        const k0 = pos.length / 3; out.forEach(([x, z, y]) => { pos.push(x, y, z); uv.push((x - R.x0) / (R.x1 - R.x0), (z - R.z0) / (R.z1 - R.z0)); });
        for (let i = 1; i < out.length - 1; i++) idx.push(k0, k0 + i, k0 + i + 1);
      }
    };
    for (let z = R.z0; z < R.z1 - 0.1; z += cell) for (let x = R.x0; x < R.x1 - 0.1; x += cell) {
      if (skip && x >= IN.x0 && x < IN.x1 && z >= IN.z0 && z < IN.z1) continue;
      const ct = fine && T.cutAt(x + 1, z + 1), cutN = ct && ct.d < 2, n = fineAt(x, z) ? 4 : 1, s = cell / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = vert(x + i * s, z + j * s), b = vert(x + (i + 1) * s, z + j * s), c = vert(x + i * s, z + (j + 1) * s), d = vert(x + (i + 1) * s, z + (j + 1) * s); if (cutN) { tri(a, c, b); tri(b, c, d); } else idx.push(a, c, b, b, c, d); }
    }
    let keep = idx;
    if (fine) { // 地下停車場入口：把地面沿四邊形挖掉，才看得到往下的樓梯
      for (const Q of [PARK_HOLE, FX_HOLE]) { const idx = keep, cx = (Q[0][0] + Q[2][0]) / 2, cz = (Q[0][1] + Q[2][1]) / 2, xs = Q.map((p) => p[0]), zs = Q.map((p) => p[1]), bx = [Math.min(...xs), Math.max(...xs)], bz = [Math.min(...zs), Math.max(...zs)], E = Q.map((a, i) => { const b = Q[(i + 1) % 4], f = (x, z) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]), s = Math.sign(f(cx, cz)); return (p) => f(p[0], p[2]) * s; });
      keep = [];
      for (let t = 0; t < idx.length; t += 3) {
        let rem = [idx[t], idx[t + 1], idx[t + 2]].map((k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]);
        const X = rem.map((p) => p[0]), Z = rem.map((p) => p[2]);
        if (Math.max(...X) < bx[0] || Math.min(...X) > bx[1] || Math.max(...Z) < bz[0] || Math.min(...Z) > bz[1]) { keep.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
        for (const f of E) {
          const inn = [], out = [];
          rem.forEach((p, i) => { const q = rem[(i + 1) % rem.length], a = f(p), b = f(q); (a >= 0 ? inn : out).push(p); if (a >= 0 !== b >= 0) { const u = a / (a - b), m = p.map((v, k) => v + (q[k] - v) * u); inn.push(m); out.push(m); } });
          if (out.length > 2) { const k0 = pos.length / 3; out.forEach(([x, y, z]) => { pos.push(x, y, z); uv.push((x - R.x0) / (R.x1 - R.x0), (z - R.z0) / (R.z1 - R.z0)); }); for (let i = 1; i < out.length - 1; i++) keep.push(k0, k0 + i, k0 + i + 1); }
          rem = inn; if (rem.length < 3) break;
        }
      } }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(keep); geo.computeVertexNormals();
    const o = new THREE.Mesh(geo, matOf(map, fine)); o.receiveShadow = shadow; scene.add(o); return o;
  }
  const inner = mesh(IN, false, paintCampus(), true);
  const oc = canvasFor(OUT, 1024); outside(oc.g, OUT);
  { // 最外圈的路漸漸淡掉，看不出地圖的邊
    const g = oc.g, M = 34, { x0: a, x1: b, z0: c, z1: d } = OUT;
    [[a, c, a + M, c, a, c, M, d - c], [b, c, b - M, c, b - M, c, M, d - c], [a, c, a, c + M, a, c, b - a, M], [a, d, a, d - M, a, d - M, b - a, M]].forEach(([p, q, r, s, x, z, w, h]) => { const f = g.createLinearGradient(p, q, r, s); f.addColorStop(0, "rgba(239,233,221,1)"); f.addColorStop(1, "rgba(239,233,221,0)"); g.fillStyle = f; g.fillRect(x, z, w, h); });
  }
  const outer = mesh(OUT, true, toTex(oc.cv), false);
  // 更遠的平地：中間挖掉地形那一塊（校園有些地方比它低，不挖會浮出一片）
  const fs = new THREE.Shape().absarc(0, 0, 3200, 0, Math.PI * 2), hole = new THREE.Path();
  [[OUT.x0 + 0.5, -OUT.z0 - 0.5], [OUT.x1 - 0.5, -OUT.z0 - 0.5], [OUT.x1 - 0.5, -OUT.z1 + 0.5], [OUT.x0 + 0.5, -OUT.z1 + 0.5]].forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
  fs.holes.push(hole);
  const far = new THREE.Mesh(new THREE.ShapeGeometry(fs, 24).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xefe9dd })); far.position.y = T.far - 0.02; scene.add(far);
  return { meshes: [inner, outer], inner };
}
