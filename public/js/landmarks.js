// 建築特色第一批（2026-12-11）：照 地圖/校園地圖照片JPG、鳥瞰圖、空拍圖、空拍影片，用 Q 版卡通的大色塊做出每棟的辨識點。
// 原則：零件少、不加貼圖，手機跑得動優先。座標：公尺，x 東、z 南；y 用地形高度 gh(x, z)。
import * as THREE from "three";

const FLOOR = 3.6;
const C_WHITE = 0xf7f6f1, C_GOLD = 0xd9a92b, C_YELLOW = 0xf2c84b, C_BLUE = 0x3b78c4, C_RED = 0xc9564f;

export function addLandmarks({ scene, C, T, gh, quality = 1 }) {
  const mats = new Map();
  const mat = (c, extra) => {
    const k = c.toString(16) + (extra ? JSON.stringify(extra) : "");
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true, ...extra }));
    return mats.get(k);
  };
  const shadow = quality < 2;
  const put = (geo, color, x, y, z, ry = 0, extra) => {
    const m = new THREE.Mesh(geo, mat(color, extra));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    scene.add(m);
    return m;
  };
  // 方塊：中心 (x, z)，底部在 y0；沿 u 方向長 a、沿法線方向長 b、高 h
  const box = (x, z, y0, a, b, h, u, color, extra) =>
    put(new THREE.BoxGeometry(a, h, b), color, x, y0 + h / 2, z, -Math.atan2(u[1], u[0]), extra);
  const B = (name) => C.buildings.find((b) => b.name === name);

  // 用主軸（PCA）把多邊形近似成一個長方形：中心 c、長軸 L、短軸 S、半長 hl、半寬 hs
  function obb(poly) {
    const p = poly.length > 2 && poly[0][0] === poly.at(-1)[0] && poly[0][1] === poly.at(-1)[1] ? poly.slice(0, -1) : poly;
    const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
    let sxx = 0, szz = 0, sxz = 0;
    p.forEach(([x, z]) => { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); });
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), L = [Math.cos(ang), Math.sin(ang)], S = [-L[1], L[0]];
    const da = p.map(([x, z]) => (x - cx) * L[0] + (z - cz) * L[1]), db = p.map(([x, z]) => (x - cx) * S[0] + (z - cz) * S[1]);
    const a0 = Math.min(...da), a1 = Math.max(...da), b0 = Math.min(...db), b1 = Math.max(...db);
    const c = [cx + L[0] * (a0 + a1) / 2 + S[0] * (b0 + b1) / 2, cz + L[1] * (a0 + a1) / 2 + S[1] * (b0 + b1) / 2];
    return { c, L, S, hl: (a1 - a0) / 2, hs: (b1 - b0) / 2 };
  }
  const at = (o, a, b) => [o.c[0] + o.L[0] * a + o.S[0] * b, o.c[1] + o.L[1] * a + o.S[1] * b];
  // 多邊形外圍的一圈色帶（貼在牆外 0.12 公尺）：黃色橫帶、綠色窗帶用
  function band(poly, y0, y1, color) {
    const p = poly[0][0] === poly.at(-1)[0] && poly[0][1] === poly.at(-1)[1] ? poly.slice(0, -1) : poly;
    let area = 0;
    p.forEach(([x1, z1], i) => { const [x2, z2] = p[(i + 1) % p.length]; area += x1 * z2 - x2 * z1; });
    const sgn = Math.sign(area) || 1;
    p.forEach(([x1, z1], i) => {
      const [x2, z2] = p[(i + 1) % p.length], len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.5) return;
      const u = [(x2 - x1) / len, (z2 - z1) / len], n = [u[1] * sgn, -u[0] * sgn];
      box((x1 + x2) / 2 + n[0] * 0.12, (z1 + z2) / 2 + n[1] * 0.12, y0, len + 0.24, 0.22, y1 - y0, u, color);
    });
  }
  // 牆面朝向：多邊形的哪個 OBB 面最靠近某一點
  const faceToward = (o, [px, pz]) => {
    const d = [[o.L, o.hl], [[-o.L[0], -o.L[1]], o.hl], [o.S, o.hs], [[-o.S[0], -o.S[1]], o.hs]];
    let best = d[0], bs = -Infinity;
    for (const f of d) { const s = (px - o.c[0]) * f[0][0] + (pz - o.c[1]) * f[0][1] - f[1]; if (s > bs) { bs = s; best = f; } }
    return { n: best[0], half: best[1], along: best[0] === o.L || (best[0][0] === -o.L[0] && best[0][1] === -o.L[1]) ? o.hs : o.hl };
  };

  /* ---------- 中正堂：拱形屋頂、正門兩座白塔、朝操場那面的白色壁柱 ---------- */
  const zz = B("中正堂");
  if (zz) {
    // 主廳四角直接用空拍圖量的（OSM 輪廓有側翼，算出來的長短軸會顛倒）：長邊朝門口廣場、短邊朝司令台
    const o = { c: [50.9, -13.65], L: [0.514, -0.858], S: [0.858, 0.514], hl: 26.75, hs: 18.5 };
    // 拱形屋頂：橫跨短邊拱起 3.5 公尺，沿長邊延伸（端面看得到拱形）
    const N = 14, rise = 6, y0 = zz.top, pos = [];
    const P = (a, b, y) => { const [x, z] = at(o, a, b); return [x, y, z]; };
    const yb = (k) => y0 + rise * (1 - (2 * k / N - 1) ** 2);
    for (let k = 0; k < N; k++) {
      const b0 = -o.hs + (2 * o.hs * k) / N, b1 = -o.hs + (2 * o.hs * (k + 1)) / N;
      const q = [P(-o.hl, b0, yb(k)), P(o.hl, b0, yb(k)), P(o.hl, b1, yb(k + 1)), P(-o.hl, b1, yb(k + 1))];
      pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
      for (const sa of [-1, 1]) { // 兩端的拱形山牆
        const e0 = P(sa * o.hl, b0, y0), e1 = P(sa * o.hl, b1, y0), t0 = P(sa * o.hl, b0, yb(k)), t1 = P(sa * o.hl, b1, yb(k + 1));
        pos.push(...e0, ...t0, ...t1, ...e0, ...t1, ...e1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const roof = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.7, flatShading: true, side: THREE.DoubleSide }));
    roof.castShadow = roof.receiveShadow = shadow;
    scene.add(roof);
    // 拱頂上的金色字帶（兩端）
    for (const sa of [-1, 1]) {
      const [x, z] = at(o, sa * (o.hl + 0.15), 0);
      box(x, z, y0 + rise - 1.4, o.hs * 0.7, 0.2, 0.7, o.S, C_GOLD);
    }
    // 朝操場那一端：灰色牆面＋白色直條壁柱
    const stage = B("司令台");
    const toward = stage ? stage.c : [20, 10];
    const sa = ((toward[0] - o.c[0]) * o.L[0] + (toward[1] - o.c[1]) * o.L[1]) > 0 ? 1 : -1;
    const [fx, fz] = at(o, sa * (o.hl + 0.1), 0);
    box(fx, fz, zz.floor + 1, o.hs * 2 - 2, 0.15, zz.top - zz.floor - 1.5, o.S, 0x9a958d);
    for (let b = -o.hs + 1.5; b <= o.hs - 1.4; b += 2.6) {
      const [x, z] = at(o, sa * (o.hl + 0.35), b);
      box(x, z, zz.floor, 0.8, 0.6, zz.top - zz.floor, o.S, C_WHITE);
    }
    // 正門（朝門口廣場那一面）兩側的白色方塔
    const plaza = (T.pads || []).find((p) => p.logo);
    if (plaza) {
      const f = faceToward(o, plaza.logo);
      const side = [-f.n[1], f.n[0]];
      // 正門正對廣場校徽：兩座塔夾著正門，間隔 14 公尺
      const s0 = Math.max(-f.along + 9, Math.min(f.along - 9, (plaza.logo[0] - o.c[0]) * side[0] + (plaza.logo[1] - o.c[1]) * side[1]));
      for (const s of [-1, 1]) {
        const off = s0 + s * 7;
        const x = o.c[0] + f.n[0] * (f.half - 1.5) + side[0] * off, z = o.c[1] + f.n[1] * (f.half - 1.5) + side[1] * off;
        box(x, z, zz.floor, 4.2, 4.2, zz.top + 4 - zz.floor, side, C_WHITE);
        // 塔上的小窗：一條深色直縫
        box(x + f.n[0] * 2.15, z + f.n[1] * 2.15, zz.top - 9, 0.8, 0.1, 9, side, 0x6f7a80);
      }
    }
  }

  /* ---------- 司令台：白色平台、往操場伸出的屋簷、紅磚矮牆、舞台開口、國旗 ---------- */
  const st = B("司令台");
  if (st) {
    const o = obb(st.poly), y = st.floor;
    const fr = st.front || o.S;
    const f = { n: fr, half: Math.abs(fr[0] * o.S[0] + fr[1] * o.S[1]) > 0.7 ? o.hs : o.hl };
    const side = [-f.n[1], f.n[0]], along = f.half === o.hs ? o.hl : o.hs;
    const F = (d, s) => [o.c[0] + f.n[0] * d + side[0] * s, o.c[1] + f.n[1] * d + side[1] * s];
    let [x, z] = F(f.half + 1.2, 0);
    box(x, z, st.top - 0.45, along * 2 + 1.2, 2.6, 0.45, side, 0xeeeee8);          // 屋簷
    [x, z] = F(f.half + 0.05, 0);
    box(x, z, y + 0.9, along * 2 - 3, 0.12, st.top - y - 1.6, side, 0x5c636b);      // 舞台開口
    [x, z] = F(f.half + 1.8, 0);
    box(x, z, y, along * 2 + 1, 0.5, 0.9, side, 0xb85a48);                           // 紅磚矮牆
    [x, z] = F(f.half - 0.5, along + 1.6);
    put(new THREE.CylinderGeometry(0.09, 0.12, 11, 8), 0xdedede, x, y + 5.5, z);     // 旗桿
    box(x + side[0] * 1.05, z + side[1] * 1.05, y + 9.3, 2, 0.06, 1.35, side, 0xd2312c); // 國旗
  }

  /* ---------- 行政大樓：校門口廣場的白色拱門雕塑 ---------- */
  {
    const [x, z] = [-21.6, -31.0]; // 空拍圖上的白色雕塑位置
    const g = new THREE.TorusGeometry(2.6, 0.32, 8, 20, Math.PI);
    put(g, C_WHITE, x, gh(x, z), z, 0.52);
  }

  /* ---------- 復興大樓（12/11 照正面照片）：
     穿堂上方是一座白色入口塔（直書金字「復興大樓」），塔的左邊（從廣場看）是黃框玻璃電梯；
     每層樓板外緣一條黃帶，黃帶上一排藍色小方塊。 ---------- */
  const fx = B("復興大樓");
  if (fx) {
    const levels = Math.round((fx.top - fx.floor) / FLOOR);
    for (let f = 1; f <= levels; f++) band(fx.poly, fx.floor + f * FLOOR - 0.55, fx.floor + f * FLOOR - 0.05, C_YELLOW);
    // 藍色小方塊：沿每一面、每條黃帶，每 3 公尺一塊（一次畫完：InstancedMesh）
    const p = fx.poly[0][0] === fx.poly.at(-1)[0] && fx.poly[0][1] === fx.poly.at(-1)[1] ? fx.poly.slice(0, -1) : fx.poly;
    let area = 0;
    p.forEach(([x1, z1], i) => { const [x2, z2] = p[(i + 1) % p.length]; area += x1 * z2 - x2 * z1; });
    const sgn = Math.sign(area) || 1, spots = [];
    p.forEach(([x1, z1], i) => {
      const [x2, z2] = p[(i + 1) % p.length], len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 3) return;
      const u = [(x2 - x1) / len, (z2 - z1) / len], n = [u[1] * sgn, -u[0] * sgn];
      for (let s = 1.5; s < len - 1; s += 3) spots.push([x1 + u[0] * s + n[0] * 0.3, z1 + u[1] * s + n[1] * 0.3, Math.atan2(u[1], u[0])]);
    });
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.6, 0.35), mat(C_BLUE), spots.length * levels);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    let k = 0;
    for (let f = 1; f <= levels; f++) for (const [x, z, a] of spots) {
      inst.setMatrixAt(k++, m4.compose(new THREE.Vector3(x, fx.floor + f * FLOOR - 0.25, z), q.setFromAxisAngle(up, -a), one));
    }
    inst.castShadow = shadow;
    scene.add(inst);

    const pas = T.passages.find((pp) => pp.bldg === "復興大樓");
    if (pas) {
      const u = [pas.ux, pas.uz];            // 從廣場往裡走的方向
      const left = [u[1], -u[0]];            // 從廣場看過去的左手邊
      const tw = pas.w + 4;                  // 入口塔寬
      // 入口塔：二樓以上（一樓是穿堂開口），往廣場凸出 1 公尺、比屋頂高 1.5 公尺
      const tx = pas.a[0] - u[0] * 0.2, tz = pas.a[1] - u[1] * 0.2;
      box(tx, tz, fx.floor + FLOOR, tw, 2.4, fx.top - fx.floor - FLOOR + 1.5, left, C_WHITE);
      // 一樓開口兩側的白柱
      const pb = Math.min(fx.floor, gh(tx - u[0] * 1.2, tz - u[1] * 1.2)) - 0.2;
      for (const s of [-1, 1]) box(tx + left[0] * s * (tw / 2 - 0.6), tz + left[1] * s * (tw / 2 - 0.6), pb, 1.2, 2.4, fx.floor + FLOOR - pb, left, C_WHITE);
      // 直書金字「復興大樓」：四個金色小方塊
      for (let c = 0; c < 4; c++) {
        box(tx - u[0] * 1.25, tz - u[1] * 1.25, fx.top - 1.2 - c * 2.2, 0.9, 0.1, 0.9, left, C_GOLD);
      }
      // 黃框玻璃電梯：緊貼入口塔左邊，往廣場凸出
      const ex = tx + left[0] * (tw / 2 + 1.7) - u[0] * 0.4, ez = tz + left[1] * (tw / 2 + 1.7) - u[1] * 0.4;
      const eb = Math.min(fx.floor, gh(ex - u[0] * 1.5, ez - u[1] * 1.5)) - 0.2; // 凸出去那一側地面比較低，底部接到地
      const eh = fx.top + 1 - eb;
      box(ex, ez, eb, 3.0, 3.0, eh, left, 0xbfe0e6, { transparent: true, opacity: 0.55, roughness: 0.2, metalness: 0.1 });
      for (const s of [-1, 1]) for (const d of [-1, 1]) {   // 四根黃色框柱
        box(ex + left[0] * s * 1.45 + u[0] * d * 1.45, ez + left[1] * s * 1.45 + u[1] * d * 1.45, eb, 0.35, 0.35, eh, left, C_YELLOW);
      }
      box(ex, ez, eb + eh - 0.6, 3.3, 3.3, 0.6, left, C_YELLOW); // 頂框
    }
  }

  /* ---------- 圖書館：粉紅磁磚（牆色在 world.js）、綠色窗帶、前面的波浪矮牆（紅線＋玻璃欄杆） ---------- */
  const lib = B("圖書館");
  if (lib) {
    band(lib.poly, lib.floor + FLOOR + 1.0, lib.floor + FLOOR + 2.7, 0x4f9a6a);
    // 波浪矮牆：沿著朝勤學樓那一面、離牆 3.5 公尺，避開入口樓梯
    const p0 = [-19.4, -56.4], p1 = [13.1, -39.6];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), u = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len], n = [u[1], -u[0]];
    const out = n[1] > 0 ? n : [-n[0], -n[1]]; // 朝南（建築外）
    const segs = 22;
    for (let k = 0; k < segs; k++) {
      const t = 0.42 + (0.56 * k) / segs, t2 = 0.42 + (0.56 * (k + 1)) / segs;
      const off = (tt) => 3.5 + Math.sin(tt * 40) * 0.9;
      const a = [p0[0] + u[0] * len * t + out[0] * off(t), p0[1] + u[1] * len * t + out[1] * off(t)];
      const b = [p0[0] + u[0] * len * t2 + out[0] * off(t2), p0[1] + u[1] * len * t2 + out[1] * off(t2)];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, y = gh(mx, mz);
      box(mx, mz, y - 0.3, L + 0.1, 0.35, 1.3, du, 0xd9d3c7);
      box(mx, mz, y + 0.95, L + 0.1, 0.38, 0.1, du, C_RED);
      box(mx, mz, y + 1.05, L + 0.1, 0.06, 0.8, du, 0xbfe3ee, { transparent: true, opacity: 0.45 });
    }
  }

  /* ---------- 藝術大樓：上翹的塔頂、彩色直條 ---------- */
  const art = B("藝術大樓");
  if (art) {
    const o = obb(art.poly);
    const campus = [0, 0];
    // 塔：靠校園那一端
    const sa = ((campus[0] - o.c[0]) * o.L[0] + (campus[1] - o.c[1]) * o.L[1]) > 0 ? 1 : -1;
    const [tx, tz] = at(o, sa * (o.hl - 4), 0);
    box(tx, tz, art.floor, 6, 6, art.top - art.floor + 5, o.L, 0xf2efe8);
    const cap = new THREE.CylinderGeometry(5.6, 3.2, 2.4, 4, 1);
    put(cap, 0xe9e4da, tx, art.top + 6.2, tz, Math.PI / 4 - Math.atan2(o.L[1], o.L[0]));
    // 彩色直條：朝校園那一長面
    const sb = ((campus[0] - o.c[0]) * o.S[0] + (campus[1] - o.c[1]) * o.S[1]) > 0 ? 1 : -1;
    const COLORS = [0xe76f51, 0xf4a261, 0xe9c46a, 0x2a9d8f, 0x4f86c6, 0xb56fb5];
    let k = 0;
    // 只做塔旁邊一段（約 18 公尺），整面都做太花
    const a0 = sa > 0 ? o.hl - 28 : -o.hl + 10;
    for (let a = a0; a <= a0 + 18; a += 1.6, k++) {
      const [x, z] = at(o, a, sb * (o.hs + 0.3));
      box(x, z, art.floor + FLOOR, 0.55, 0.5, art.top - art.floor - FLOOR - 0.5, o.L, COLORS[k % COLORS.length]);
    }
  }

  /* ---------- 校門口：白色彎曲門柱＋金色弧線＋綠色伸縮門；東門：彩色舞者剪影板 ---------- */
  const ring = C.boundary;
  function edgeAt(px, pz) {
    let best = null, bd = Infinity;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, z1] = ring[i], [x2, z2] = ring[i + 1], dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / L2));
      const d = Math.hypot(x1 + dx * t - px, z1 + dz * t - pz);
      if (d < bd) { bd = d; const L = Math.sqrt(L2); best = { p: [x1 + dx * t, z1 + dz * t], u: [dx / L, dz / L] }; }
    }
    return best;
  }
  {
    const e = edgeAt(-38, -48), y = gh(e.p[0] + 2, e.p[1] + 2);
    for (const s of [-1, 1]) {
      const x = e.p[0] + e.u[0] * s * 5.5, z = e.p[1] + e.u[1] * s * 5.5;
      const g = new THREE.TorusGeometry(3.2, 0.45, 8, 14, Math.PI * 0.6);
      put(g, C_WHITE, x, y, z, -Math.atan2(e.u[1], e.u[0]) + (s > 0 ? Math.PI : 0));
    }
    const sw = new THREE.TorusGeometry(6.5, 0.14, 6, 28, Math.PI * 0.75);
    put(sw, C_GOLD, e.p[0], y + 1.2, e.p[1], -Math.atan2(e.u[1], e.u[0])).rotation.z = Math.PI * 0.12;
    box(e.p[0], e.p[1], y, 9, 0.35, 1.0, e.u, 0x3f8f5a);
  }
  {
    const e = edgeAt(84, -12), y = gh(e.p[0] - 2, e.p[1]);
    const COLORS = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xb56fb5];
    COLORS.forEach((c, k) => {
      const s = (k - 2) * 2.1, x = e.p[0] + e.u[0] * s, z = e.p[1] + e.u[1] * s;
      box(x, z, y, 1.8, 0.2, 2.6, e.u, c);
      // 舞者剪影：頭＋身體（白色）
      put(new THREE.SphereGeometry(0.22, 8, 6), C_WHITE, x, y + 2.05, z);
      box(x, z, y + 0.9, 0.35, 0.26, 0.95, [e.u[0] * 0.9 + e.u[1] * 0.4 * (k % 2 ? 1 : -1), e.u[1] * 0.9 - e.u[0] * 0.4 * (k % 2 ? 1 : -1)], C_WHITE);
    });
  }
}

// 建築牆色、屋頂色（world.js 用）
export const BLDG_STYLE = {
  中正堂: { wall: 0xeeebe4, windows: false },
  司令台: { wall: 0xf7f7f3, roof: 0xe4e2dc, windows: false, label: false },
  復興大樓: { wall: 0xf6f5f0 },
  圖書館: { wall: 0xe9b8b1, roof: 0x9fa79a },
  行政大樓: { wall: 0xf2eee6 },
  藝術大樓: { wall: 0xf0ede6 },
};
