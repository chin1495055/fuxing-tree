// 地面：高度沿用 terrain.js，顏色「畫在貼圖上」。鋪面邊緣因此是平滑的，也能畫草地深淺、石縫、球場線和建築腳下的柔和暗部，
// 而且全校地面只要畫兩次（校內一張、校外一張），手機比較輕鬆。座標一律用公尺，x 東、z 南。
import * as THREE from "three";
import { ringOf, inPoly, rng, Buf } from "./map-kit.js";
import { look, ISLE, isleK, SUN_DIR } from "./map-look.js";
import { GATE_PAD, STONE_PAD } from "./terrain.js";

const PZ = [[44.5, -43.5], [49, -40], [40, -24], [27, -15.5], [21, -13.6], [4, -13.2], [9, -31], [12, -40], [13.1, -39.6], [24.1, -60.7], [30.6, -59.4], [40.2, -54.9], [47, -50]]; // 中正堂門口廣場
const BRICK = [[-9.6, -79.5], [-6, -84], [33, -64.9], [30.6, -59.4], [24.1, -60.7], [-8.4, -77.5]]; // 圖書館與復興大樓之間的紅磚步道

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
  const { x0, z0, cell } = T.grid, hAt = T.gridH;
  const near = (x, z, m) => T.stairs.some((s) => { const t = (x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz, n = Math.abs(-(x - s.a[0]) * s.uz + (z - s.a[1]) * s.ux); return t > 0.1 - m && t < s.L + 0.2 + m && n < s.w / 2 + 0.2 + m; });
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
  const OUT = { x0: snap(-ISLE.rx, x0, Math.floor), x1: snap(ISLE.rx, x0, Math.ceil), z0: snap(-ISLE.rz, z0, Math.floor), z1: snap(ISLE.rz, z0, Math.ceil) };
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
    // 草地：底色＋大片深淺＋細碎草點
    fill(campus, "#9cc872");
    spray(campus, 300, ["#acd185", "#8bbb62", "#a6cf7c"], 3, 8, 0.2);
    spray(campus, 2400, ["#8bbb62", "#acd185", "#95c26b"], 0.5, 1.5, 0.45);
    clip(campus, () => {
      // 陡坡、擋土牆：越陡越像石頭色
      const st = 1.5;
      for (let z = IN.z0; z < IN.z1; z += st) for (let x = IN.x0; x < IN.x1; x += st) { const s = steepAt(x, z); if (s > 0.55 && inPoly(x, z, campus) && rimAt(x, z).d > 4) arc(x, z, 1.5, s > 1 ? "rgba(170,160,142,.6)" : `rgba(150,137,108,${Math.min(0.45, (s - 0.5) * 0.7)})`); }
      // 校內道路：先畫深一點的路緣，再畫淺色路面
      C.roads.forEach(([, l]) => line(l, "#cdc6b6", 5.6)); C.roads.forEach(([, l]) => line(l, "#ece7dc", 4.6));
    });
    // 操場：深綠外圍、藍色跑道、白色分道線
    C.areas.forEach((a) => {
      const p = ringOf(a.poly);
      if (a.kind === "track") {
        line(p, "#6fb07c", 5, true); fill(p, "#4fa3dc");
        // 分道線：沿著球場外緣一圈一圈往外推（畫粗線再蓋掉中間），彎道才會平行
        const q = C.areas.find((o) => o.kind === "pitch");
        if (q) clip(p, () => { const r = ringOf(q.poly); for (let i = 5; i > 0; i--) { line(r, "#eef6fa", 2.44 * i + 0.24, true); line(r, "#4fa3dc", 2.44 * i - 0.14, true); } });
        line(p, "#f4f1e8", 0.18, true);
      }
      if (a.kind === "pitch") { line(p, "#f0c765", 1, true); fill(p, "#d8785f"); }
      if (a.kind === "park") { fill(p, "#86bb60"); spray(p, 400, ["#95c86e", "#78ad54"], 0.6, 2.2, 0.35); }
    });
    paintCourts({ g, fill, line, arc, clip });
    // 校門口：柏油地面；上面是方石板廣場，縫裡長草（照片「圖書館正面」）
    fill(GATE_PAD, "#b9b6b1"); spray(GATE_PAD, 260, ["#c4c1bc", "#aeaba7"], 0.5, 2.4, 0.2); line(GATE_PAD, "#e6dfd0", 0.4, true);
    fill(STONE_PAD, "#93a573"); tiles(STONE_PAD, [0.889, 0.459], 1.3, 1.3, 0.06, false, (r) => ["#c9c4b8", "#d3cec2", "#beb9ad", "#dad6cb", "#c5c1b4"][Math.floor(r * 5)]); line(STONE_PAD, "#e6e0d3", 0.45, true);
    fill(BRICK, "#a97f6d"); tiles(BRICK, [0.898, 0.44], 0.8, 0.4, 0.03, true, (r) => ["#c9907c", "#bd8472", "#d39f8b", "#b9a497", "#c48b78"][Math.floor(r * 5)]);
    // 中正堂門口廣場：深灰石片＋淺色圓環＋三角校徽（照片「中正堂正面」）
    fill(PZ, "#8f8b8c"); tiles(PZ, [0.514, -0.858], 1, 0.75, 0.045, true, (r) => ["#a09c9d", "#aaa6a6", "#979395", "#b3afae"][Math.floor(r * 4)]);
    clip(PZ, () => {
      const [lx, lz] = [27.1, -36.2], tri = (r) => [0, 1, 2].map((i) => { const a = -1.571 + i * 2.094 - 0.54; return [lx + Math.cos(a) * r, lz + Math.sin(a) * r]; });
      arc(lx, lz, 8.4, "#e8e1d2", 0.9); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.52; arc(lx + Math.cos(a) * 2.9, lz + Math.sin(a) * 2.9, 4.6, "#ece5d7", 0.7); }
      fill(tri(3.9), "#f1ede3"); fill(tri(3.0), "#3f7fc0"); clip(tri(3.0), () => { arc(lx, lz, 0.5, "#e2604e", 0.45); arc(lx, lz, 1, "#f3c04b", 0.4); arc(lx, lz, 1.45, "#f1ede3", 0.3); arc(lx, lz, 2.2, "#f1ede3", 0.18); });
    });
    line(PZ, "#cfc9bc", 0.4, true);
    // 柔和暗部：建築牆腳一圈、樹底下一圈（等於把環境光遮蔽畫死在貼圖上，手機不用即時算）
    const aoN = quality < 2 ? 16 : 8, ao = Array.from({ length: aoN }, (_, i) => 7.2 * (1 - i / aoN) ** 1.35), aa = 0.62 / aoN; // 圈數多、每圈淡，才不會看到一圈一圈
    const hall = [[-26.75, -18.5], [-26.75, 18.5], [26.75, 18.5], [26.75, -18.5]].map(([L, s]) => [50.9 + 0.514 * L + 0.858 * s, -13.65 - 0.858 * L + 0.514 * s]);
    const houses = C.buildings.map((b) => ({ b, p: b.name === "中正堂" ? hall : ringOf(b.poly) }));
    if (!shadow) { // 低畫質沒有即時影子：直接把影子畫在地上
      const s = canvasFor(IN, cv.width > cv.height ? cv.width / 2 : cv.height / 2), q = pen(s.g), ux = -SUN_DIR[0] / SUN_DIR[1], uz = -SUN_DIR[2] / SUN_DIR[1];
      houses.forEach(({ b, p }) => { const h = Math.min(16, b.top - hAt(b.c[0], b.c[1])); for (let t = 0; t <= h; t += 0.8) q.fill(p.map(([x, z]) => [x + ux * t, z + uz * t]), "#2c3a2a"); });
      spots.forEach(({ x, z, r, h }) => { for (let t = 1; t < 5; t++) q.arc(x + ux * t * h, z + uz * t * h, r * 0.75, "#2c3a2a"); });
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.42; g.drawImage(s.cv, 0, 0, cv.width, cv.height); g.restore(); s.cv.width = s.cv.height = 1;
    }
    houses.forEach(({ p }) => ao.forEach((w) => line(p, `rgba(44,50,36,${aa})`, w, true)));
    spots.forEach(({ x, z, r }) => { const q = g.createRadialGradient(x, z, 0, x, z, r * 1.15); q.addColorStop(0, "rgba(34,52,24,.5)"); q.addColorStop(0.6, "rgba(34,52,24,.24)"); q.addColorStop(1, "rgba(34,52,24,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, z, r * 1.15, 0, 6.3); g.fill(); });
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
      fill(court, "#3fa79c");
      arc(...c, 1.8, "#dd6a55"); arc(...c, 1.8, W, lw); line([K.at(k, -hw, 0), K.at(k, hw, 0)], W, lw);
      for (const s of [-1, 1]) {
        const ft = s * (hl - 5.8), hoop = K.at(k, 0, s * (hl - 1.575)), f = K.at(k, 0, ft), R3 = Math.min(6.75, hw - 0.6);
        fill(r(k, 0, s * (hl - 2.9), 2.45, 2.9), "#dd6a55"); line(r(k, 0, s * (hl - 2.9), 2.45, 2.9), W, lw, true);
        arc(...f, 1.8, W, lw, base + (s > 0 ? Math.PI / 2 : -Math.PI / 2), base + (s > 0 ? Math.PI * 1.5 : Math.PI / 2)); // 罰球圈
        clip(court, () => arc(...hoop, R3, W, lw, base + (s > 0 ? Math.PI / 2 : -Math.PI / 2), base + (s > 0 ? Math.PI * 1.5 : Math.PI / 2)));                   // 三分線
        for (const q of [-1, 1]) line([K.at(k, q * R3, s * hl), K.at(k, q * R3, s * (hl - 1.575))], W, lw);
      }
      line(court, W, 0.16, true);
    }
  }
  /* ---------- 校外：島上其他地方，灰綠色的草地和淺色的路，讓鮮綠的校園跳出來 ---------- */
  function outside(g, R) {
    const { line, arc } = pen(g), r = rng(19);
    g.fillStyle = "#c3cdb1"; g.fillRect(R.x0, R.z0, R.x1 - R.x0, R.z1 - R.z0);
    for (let i = 0; i < 2200; i++) { const x = -ISLE.rx + r() * ISLE.rx * 2, z = -ISLE.rz + r() * ISLE.rz * 2; arc(x, z, 0.8 + r() * 1.6, i % 2 ? "#b7c2a4" : "#cdd5bd"); }
    C.roads.forEach(([kd, l]) => line(l, "#cdc6b6", (roadCols[kd] || 6) + 1.2)); C.roads.forEach(([kd, l]) => line(l, "#ece7dc", roadCols[kd] || 6));
    (C.water || []).forEach(([, l]) => line(l, "#8ec5d6", 5));
  }

  // 近看時地面的細紋：一小張重複的雜點乘上去，貼圖不用做到很大也不會糊成一片
  const detail = (() => {
    const N = 256, cv = document.createElement("canvas"), g = cv.getContext("2d"), r = rng(31); cv.width = cv.height = N;
    g.fillStyle = "#808080"; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 5200; i++) { const v = r() < 0.5 ? 70 + r() * 40 : 150 + r() * 50, x = r() * N, y = r() * N, w = 1 + r() * 2.4; g.fillStyle = `rgba(${v},${v},${v},.55)`; for (const ox of [0, -N]) for (const oy of [0, -N]) g.fillRect(x + ox, y + oy, w, w); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = quality < 2 ? 4 : 1; return t;
  })();
  const matOf = (map, fine) => {
    return look(new THREE.MeshLambertMaterial({ map }), { wet: true, clouds: quality < 2, extra: fine ? (s) => {
      s.uniforms.uDetail = { value: detail }; s.uniforms.uRep = { value: new THREE.Vector2((IN.x1 - IN.x0) / 5, (IN.z1 - IN.z0) / 5) };
      s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform sampler2D uDetail; uniform vec2 uRep;\nvoid main() {")
        .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb *= 0.86 + 0.28 * texture2D(uDetail, vMapUv * uRep).r;");
    } : null });
  };

  /* ---------- 網格：2 公尺一格；樓梯、校界圍牆附近細分成半公尺，邊緣才會貼齊 ---------- */
  const rim = []; // 島的邊緣：超出橢圓的點往內收到橢圓上，再順著這一圈做土層
  function mesh(R, skip, map, fine) {
    const pos = [], uv = [], idx = [], at = new Map(), off = (x, z) => isleK(x, z) >= 1, key = (x, z) => Math.round(x * 4) * 100003 + Math.round(z * 4);
    const vert = (x, z) => { const k = key(x, z); let i = at.get(k); if (i === undefined) { i = pos.length / 3; at.set(k, i); const q = isleK(x, z); if (q > 1) { x /= q; z /= q; } const y = hDraw(x, z); if (q > 1) rim.push([x, y, z]); pos.push(x, y, z); uv.push((x - R.x0) / (R.x1 - R.x0), (z - R.z0) / (R.z1 - R.z0)); } return i; };
    for (let z = R.z0; z < R.z1 - 0.1; z += cell) for (let x = R.x0; x < R.x1 - 0.1; x += cell) {
      if (skip && x >= IN.x0 && x < IN.x1 && z >= IN.z0 && z < IN.z1) continue;
      if (off(x, z) && off(x + cell, z) && off(x, z + cell) && off(x + cell, z + cell)) continue;
      const n = fine && (near(x + 1, z + 1, 2.2) || (steepAt(x + 1, z + 1) > 0.25 && rimAt(x + 1, z + 1).d < 1.5)) ? 4 : 1, s = cell / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = vert(x + i * s, z + j * s), b = vert(x + (i + 1) * s, z + j * s), c = vert(x + i * s, z + (j + 1) * s), d = vert(x + (i + 1) * s, z + (j + 1) * s); idx.push(a, c, b, b, c, d); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const o = new THREE.Mesh(geo, matOf(map, fine)); o.receiveShadow = shadow; scene.add(o); return o;
  }
  const inner = mesh(IN, false, paintCampus(), true);
  const oc = canvasFor(OUT, quality < 2 ? 1536 : 1024); outside(oc.g, OUT);
  const outer = mesh(OUT, true, toTex(oc.cv), false);
  // 島的側面：一層草皮、四層土，往下稍微內縮
  {
    const B = new Buf(), P = rim.sort((a, b) => Math.atan2(a[2], a[0]) - Math.atan2(b[2], b[0])).filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[2] - l[i - 1][2]) > 0.05), n = P.length;
    const rows = [[0, 1], [0.05, 1.004], [0.28, 0.992], [0.54, 0.974], [0.78, 0.95], [1, 0.92]], cols = [0x8fbf68, 0xa27a55, 0x8d6a4a, 0xb08a62, 0x7d5d40];
    const at = (p, [t, f], k) => { const a = Math.atan2(p[2], p[0]), w = k ? 1 + (Math.sin(a * 23 + k * 2) * 0.004 + Math.sin(a * 9 + k * 5) * 0.006) * t : 1, dy = k && k < 5 ? Math.sin(a * 14 + k * 3) * 0.7 * Math.min(1, t * 4) : 0; return [p[0] * f * w, p[1] + (ISLE.bottom - p[1]) * t + dy, p[2] * f * w]; };
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(a[0], a[2]), N = [a[0] / l, 0.1, a[2] / l]; cols.forEach((c, k) => B.quad(at(a, rows[k + 1], k + 1), at(b, rows[k + 1], k + 1), at(b, rows[k], k), at(a, rows[k], k), N, c)); }
    scene.add(new THREE.Mesh(B.build(), look(new THREE.MeshLambertMaterial({ vertexColors: true }), { clouds: false })));
  }  return { meshes: [inner, outer], inner };
}
