// 建築：照片裡看得到的凹凸都做成真的凹凸（內凹窗、走廊、直柱、女兒牆、懸挑）。
// 每棟合成兩個網格（牆、玻璃），鏡頭沒照到的那幾棟整棟不畫，手機才順。
import * as THREE from "three";
import { Buf, M4, orient, inset, frame, offset, inPoly, rng } from "./map-kit.js";
import { courtsOf } from "./map-ground.js";
import { isleK } from "./map-look.js";

const FH = 3.6, WHITE = 0xfaf6ec, STONE = 0xbcb3a0, MAUVE = 0xd3aa9b;

export function makeBuildings({ scene, C, T, mats, shadow }) {
  const hAt = T.gridH, rnd = rng(5);
  let W = new Buf(), Gs = new Buf();
  const flush = () => { for (const [b, m] of [[W, mats.solid], [Gs, mats.glass]]) { if (!b.p.length) continue; const o = new THREE.Mesh(b.build(), m); o.castShadow = shadow; o.receiveShadow = shadow; scene.add(o); } W = new Buf(); Gs = new Buf(); };
  const UP = [0, 1, 0], DN = [0, -1, 0];
  const N3 = (n, s = 1) => [n[0] * s, 0, n[1] * s], U3 = (f, s = 1) => [f.u[0] * s, 0, f.u[1] * s];
  const ao = (p) => 0.62 + 0.38 * Math.min(1, Math.max(0, (p[1] - hAt(p[0], p[2])) / 5.5)); // 牆腳暗、往上變亮
  // 牆上一塊矩形
  const rect = (f, s0, s1, y0, y1, d, col, k = 1, B = W, sh = null) => {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    const v = [f.P(s0, y0, d), f.P(s1, y0, d), f.P(s1, y1, d), f.P(s0, y1, d)];
    B.quad(...v, N3(f.n), col, sh || v.map((p) => ao(p) * k));
  };
  const box = (f, s0, s1, y0, y1, d0, d1, col, k = 1) => {
    const P = f.P, q = (a, b, c, d, n, m = 1) => W.quad(a, b, c, d, n, col, [a, b, c, d].map((p) => ao(p) * k * m));
    q(P(s0, y0, d1), P(s1, y0, d1), P(s1, y1, d1), P(s0, y1, d1), N3(f.n));
    q(P(s0, y0, d0), P(s1, y0, d0), P(s1, y1, d0), P(s0, y1, d0), N3(f.n, -1));
    q(P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0), U3(f, -1), 0.95);
    q(P(s1, y0, d0), P(s1, y0, d1), P(s1, y1, d1), P(s1, y1, d0), U3(f), 0.95);
    q(P(s0, y1, d0), P(s1, y1, d0), P(s1, y1, d1), P(s0, y1, d1), UP);
    q(P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1), DN, 0.6);
  };
  const glass = (f, s0, s1, y0, y1, d, tint = 0x7fb0bd) => rect(f, s0, s1, y0, y1, d, tint, 1, Gs, [1.18, 1.1, 0.5, 0.55]);
  // 一格牆＋內凹窗：窗框四面有厚度，玻璃上緣有窗楣的暗影
  function cell(f, s0, s1, y0, y1, w, col, { depth = 0.32, frameCol = WHITE, tint, mull = 1 } = {}) {
    const [a, b, c, d] = w; // 窗：s a~b、y c~d
    rect(f, s0, s1, y0, c, 0, col); rect(f, s0, s1, d, y1, 0, col); rect(f, s0, a, c, d, 0, col); rect(f, b, s1, c, d, 0, col);
    const P = f.P, D = -depth;
    W.quad(P(a, d, 0), P(b, d, 0), P(b, d, D), P(a, d, D), DN, frameCol, [0.62, 0.62, 0.42, 0.42]);
    W.quad(P(a, c, 0), P(b, c, 0), P(b, c, D), P(a, c, D), UP, frameCol, [1, 1, 0.8, 0.8]);
    W.quad(P(a, c, 0), P(a, d, 0), P(a, d, D), P(a, c, D), U3(f), frameCol, [0.9, 0.9, 0.62, 0.62]);
    W.quad(P(b, c, 0), P(b, d, 0), P(b, d, D), P(b, c, D), U3(f, -1), frameCol, [0.9, 0.9, 0.62, 0.62]);
    glass(f, a, b, c, d, D, tint);
    for (let i = 1; i <= mull; i++) { const m = a + ((b - a) * i) / (mull + 1); rect(f, m - 0.05, m + 0.05, c, d, D + 0.05, frameCol, 0.9); }
    rect(f, a, b, c + (d - c) * 0.68, c + (d - c) * 0.68 + 0.08, D + 0.05, frameCol, 0.88);
  }
  function windows(f, y0, y1, col, o = {}) {
    const fl = Math.max(1, Math.round((y1 - y0) / FH)), h = (y1 - y0) / fl, n = Math.floor((f.L - 0.8) / (o.bay || 3.1));
    if (n < 1) return rect(f, 0, f.L, y0, y1, 0, col);
    const m = 0.4, bw = (f.L - 2 * m) / n, w = Math.min(o.ww || 1.9, bw * 0.68);
    rect(f, 0, m, y0, y1, 0, col); rect(f, f.L - m, f.L, y0, y1, 0, col);
    for (let i = 0; i < fl; i++) for (let k = 0; k < n; k++) { const s0 = m + k * bw, c = s0 + bw / 2, b = y0 + i * h; cell(f, s0, s0 + bw, b, b + h, [c - w / 2, c + w / 2, b + (o.sill || 1.05), b + h - (o.head || 0.65)], col, o); }
  }
  // 校舍走廊：白色矮牆、凹進去的陰影、後面的教室門窗
  function corridor(f, y0, y1, col, { blocks = 0, railTop = null, door = 0x7fa7a0, back = 0xe9dfcb } = {}) {
    const fl = Math.max(1, Math.round((y1 - y0) / FH)), h = (y1 - y0) / fl, D = -1.9, n = Math.max(1, Math.round(f.L / 4.2)), bw = f.L / n, P = f.P;
    for (let i = 0; i < fl; i++) {
      const b = y0 + i * h, rail = i ? 1.15 : 0.35, top = b + h - 0.3;
      rect(f, 0, f.L, b - 0.02, b + rail, 0, col); rect(f, 0, f.L, top, b + h, 0, col, 0.96);
      W.quad(P(0, b + rail, 0), P(f.L, b + rail, 0), P(f.L, b + rail, -0.18), P(0, b + rail, -0.18), UP, railTop ?? col);
      if (railTop !== null && i) box(f, 0, f.L, b + rail, b + rail + 0.12, -0.16, 0.06, railTop);
      W.quad(P(0, top, 0), P(f.L, top, 0), P(f.L, top, D), P(0, top, D), DN, back, [0.7, 0.7, 0.42, 0.42]);
      W.quad(P(0, b + 0.05, 0), P(f.L, b + 0.05, 0), P(f.L, b + 0.05, D), P(0, b + 0.05, D), UP, 0xcfc4b0, [0.8, 0.8, 0.55, 0.55]);
      for (const [s, m] of [[0, 1], [f.L, -1]]) W.quad(P(s, b, 0), P(s, top, 0), P(s, top, D), P(s, b, D), U3(f, m), back, [0.85, 0.75, 0.5, 0.55]);
      rect(f, 0, f.L, b, top, D, back, 1, W, [0.72, 0.72, 0.5, 0.5]);
      for (let k = 0; k < n; k++) {
        const s = k * bw; rect(f, s + 0.35, s + 1.3, b + 0.05, b + 2.4, D + 0.04, door, 0.72);
        rect(f, s + 1.7, s + bw - 0.4, b + 1.05, b + 2.5, D + 0.04, 0x8fb9c2, 1, Gs, [0.95, 0.95, 0.5, 0.5]);
        if (k) box(f, s - 0.2, s + 0.2, b + rail, top, -0.4, 0, col, 0.97);
      }
      if (blocks && i) for (let s = 1.6; s < f.L - 1; s += 3.2) box(f, s, s + 0.8, b + 0.25, b + 0.95, 0, 0.28, blocks);
    }
  }
  // 直柱立面：高窗之間一根根凸出的白色直柱（行政大樓、勤學樓）
  function fins(f, y0, y1, col, { bay = 2.2, fin = WHITE, proud = 0.5, base = 0.9 } = {}) {
    const fl = Math.max(1, Math.round((y1 - y0) / FH)), h = (y1 - y0) / fl, n = Math.max(1, Math.floor(f.L / bay)), bw = f.L / n;
    for (let i = 0; i < fl; i++) for (let k = 0; k < n; k++) cell(f, k * bw, (k + 1) * bw, y0 + i * h, y0 + (i + 1) * h, [k * bw + 0.4, (k + 1) * bw - 0.4, y0 + i * h + 0.75, y0 + (i + 1) * h - 0.45], col, { mull: 0, depth: 0.28, frameCol: col });
    for (let k = 0; k <= n; k++) { const s = Math.min(f.L - 0.16, Math.max(0.16, k * bw)); box(f, s - 0.15, s + 0.15, y0 + base, y1 + 0.35, 0, proud, fin); }
  }
  const flat = (ring, y, col, k = 1, n = UP) => THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []).forEach((t) => W.tri(...t.map((i) => [ring[i][0], y, ring[i][1]]), n, col, [k, k, k]));
  // 屋頂：女兒牆有厚度，牆內側地面有一圈暗部，再放幾個水塔、冷氣
  function roof(ring, y, col, { para = 0.9, cap = WHITE, stuff = 4 } = {}) {
    const a = inset(ring, 0.32), b = inset(ring, 1.5);
    ring.forEach((p, i) => {
      const j = (i + 1) % ring.length, q = ring[j], f = frame(p, q);
      rect(f, 0, f.L, y, y + para, 0, cap);
      W.quad([p[0], y + para, p[1]], [q[0], y + para, q[1]], [a[j][0], y + para, a[j][1]], [a[i][0], y + para, a[i][1]], UP, cap);
      W.quad([a[i][0], y + para, a[i][1]], [a[j][0], y + para, a[j][1]], [a[j][0], y, a[j][1]], [a[i][0], y, a[i][1]], N3(f.n, -1), cap, [0.95, 0.95, 0.66, 0.66]);
      W.quad([a[i][0], y + 0.02, a[i][1]], [a[j][0], y + 0.02, a[j][1]], [b[j][0], y + 0.02, b[j][1]], [b[i][0], y + 0.02, b[i][1]], UP, col, [0.7, 0.7, 1, 1]);
    });
    flat(b, y + 0.02, col);
    const f = ring.map((p, i) => frame(p, ring[(i + 1) % ring.length])).sort((p, q) => q.L - p.L)[0];
    for (let i = 0; i < stuff; i++) { const s = f.L * (0.12 + (0.76 * (i + rnd() * 0.5)) / stuff), d = -2.6 - rnd() * 2.2, p = f.P(s, 0, d); if (!inPoly(p[0], p[2], b)) continue; if (i % 3 === 1) { W.geo(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 14), 0xd9dde0, M4(p[0], y + 1.15, p[2])); box(f, s - 0.6, s + 0.6, y, y + 0.4, d - 0.6, d + 0.6, 0xb8b2a6); } else box(f, s - 0.6, s + 0.6, y, y + 0.85, d - 0.4, d + 0.4, 0xe4e2db); }
  }
  const plinth = (f, floor, col = STONE) => { const n = Math.max(1, Math.ceil(f.L / 6)); for (let i = 0; i < n; i++) { const s0 = (f.L * i) / n, s1 = (f.L * (i + 1)) / n, lo = Math.min(...[s0, s1].map((s) => { const p = f.P(s, 0, 0.6); return hAt(p[0], p[2]); })) - 0.8; if (lo < floor) rect(f, s0, s1, lo, floor, 0, col); } };
  const edges = (ring) => ring.map((p, i) => frame(p, ring[(i + 1) % ring.length])).filter((f) => f.L > 0.1);
  const sign = (text, f, s, y, size, { vertical = false, color = "#c08a1e", d = 0.12 } = {}) => {
    const n = text.length, cv = document.createElement("canvas"); cv.width = vertical ? 128 : 128 * n; cv.height = vertical ? 128 * n : 128;
    const g = cv.getContext("2d"); g.font = "900 104px 'Noto Serif TC','Microsoft JhengHei','PingFang TC',serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color;
    [...text].forEach((c, i) => g.fillText(c, vertical ? 64 : 64 + i * 128, vertical ? 70 + i * 128 : 70));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? size : size * n, vertical ? size * n : size), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4 })); // 中文招牌
    const p = f.P(s, y, d); m.position.set(...p); m.rotation.y = Math.atan2(f.n[0], f.n[1]); scene.add(m);
  };

  // 藝術大樓：靠校園那一端的高塔、上翹的塔頂、直書校名、彩色直條（照片「藝術大樓正面」「科學館」）
  function artTower(b, ring) {
    const es = edges(ring).filter((f) => f.L > 14).sort((p, q) => (p.a[0] + p.b[0]) * p.n[0] + (p.a[1] + p.b[1]) * p.n[1] - ((q.a[0] + q.b[0]) * q.n[0] + (q.a[1] + q.b[1]) * q.n[1]));
    const f = es[0], s0 = Math.hypot(...f.a) < Math.hypot(...f.b) ? 1 : f.L - 8, yT = b.top + 5; // 朝校園中央的那一面
    box(f, s0, s0 + 7, b.floor - 1, yT, -6.5, 0.9, 0xf2eee5);
    cell(offset(f, 0.92, s0, s0 + 7), 4.9, 6.6, b.top - 2, yT - 0.6, [5.1, 6.4, b.top - 1, b.top + 2], 0xf2eee5, { mull: 0 });
    sign("藝術大樓", offset(f, 0.9, s0, s0 + 7), 2.9, yT - 4.2, 1.35, { vertical: true, color: "#4d4a48" });
    const N = 10, y = (t) => yT + 0.2 + 2.1 * (2 * t - 1) ** 2, P = (t, d, up) => f.P(s0 - 1.2 + 9.4 * t, y(t) + up, d);
    for (let i = 0; i < N; i++) { const a = i / N, c = (i + 1) / N; W.quad(P(a, 1.9, 0.5), P(c, 1.9, 0.5), P(c, -7.4, 0.5), P(a, -7.4, 0.5), UP, 0xdcd7cc); W.quad(P(a, 1.9, 0), P(c, 1.9, 0), P(c, -7.4, 0), P(a, -7.4, 0), DN, 0xc9c3b7, [0.7, 0.7, 0.7, 0.7]); W.quad(P(a, 1.9, 0), P(c, 1.9, 0), P(c, 1.9, 0.5), P(a, 1.9, 0.5), N3(f.n), 0xf4f0e6); W.quad(P(a, -7.4, 0), P(c, -7.4, 0), P(c, -7.4, 0.5), P(a, -7.4, 0.5), N3(f.n, -1), 0xf4f0e6); }
    for (const [t, m] of [[0, -1], [1, 1]]) W.quad(P(t, 1.9, 0), P(t, -7.4, 0), P(t, -7.4, 0.5), P(t, 1.9, 0.5), U3(f, m), 0xf4f0e6);
    const CO = [0xe08a6f, 0xefb070, 0xeacb7e, 0x74b5a6, 0x7ea6cf, 0xc193bf], from = s0 < f.L / 2 ? s0 + 8.5 : s0 - 17.5;
    for (let i = 0; i < 11; i++) { const s = from + i * 1.6; if (s > 0.3 && s < f.L - 0.6) box(f, s, s + 0.45, b.floor + FH, b.top - 0.6, 0.05, 0.45, CO[i % 6]); }
  }

  /* ================= 一般校舍 ================= */
  const STY = {
    實踐樓: { wall: 0xe9e3d6, kind: "corridor", o: { railTop: 0xe9a79b } }, 敬業樓: { wall: 0xf0dfae, kind: "corridor", o: { door: 0xb07a5a } }, 樂群樓: { wall: 0xece5d4 }, 男生宿舍: { wall: 0xf3e6d3 }, 女生宿舍: { wall: 0xf0ede4 },
    勤學樓: { wall: 0xcf9f94, kind: "fins" }, 篤行樓: { wall: 0xf2eadb, kind: "corridor", o: { railTop: 0x7cb9a8 } }, 自強樓: { wall: 0xf6f0e8, kind: "corridor", o: { railTop: 0x7cb9a8 } }, 科學館: { wall: 0xe6e3da, kind: "fins", o: { fin: 0xf4f1e8, bay: 2.8 } }, 莊敬樓: { wall: 0xc9ced2, kind: "fins", o: { fin: 0xe9ebea } }, 藝術大樓: { wall: 0xe6e2da },
  };
  // 屋頂：磚紅和藍灰交錯，遠看每棟分得出來（不是實際顏色，2026-12-11 使用者選的風格）
  const RED = 0xcf7f60, BLUE = 0x9fb4bd, ROOF = { 男生宿舍: RED, 女生宿舍: RED, 敬業樓: BLUE, 實踐樓: RED, 樂群樓: BLUE, 勤學樓: RED, 篤行樓: BLUE, 自強樓: RED, 科學館: RED, 莊敬樓: BLUE, 藝術大樓: BLUE };
  C.buildings.forEach((b) => {
    const s = STY[b.name]; if (!s) return;
    const ring = orient(b.poly);
    edges(ring).forEach((f) => { plinth(f, b.floor); if (s.kind && f.L > 18) (s.kind === "corridor" ? corridor : fins)(f, b.floor, b.top, s.wall, s.o); else windows(f, b.floor, b.top, s.wall); });
    roof(ring, b.top, ROOF[b.name], { cap: s.wall, stuff: Math.min(6, 2 + Math.round(b.poly.length / 4)) });
    if (b.name === "藝術大樓") artTower(b, ring);
    flush();
  });
  const B = (n) => C.buildings.find((b) => b.name === n);

  /* ================= 圖書館（照片 3、26）：二樓懸挑、整排直柱窗、磚紅磁磚、白色女兒牆 ================= */
  {
    const b = B("圖書館"), ring = orient(b.poly), lo = b.floor, mid = lo + 4.2, w0 = mid + 1.7, w1 = w0 + 2.3, top = w1 + 1.5;
    const inner = inset(ring, 2.8);
    edges(inner).forEach((f) => { plinth(f, lo, 0xcac2b2); windows(f, lo, mid, 0xc79c8e, { bay: 3.4, ww: 2.3, sill: 0.7, head: 0.7, tint: 0x6fb3ad }); });
    flat(inner.map((p, i) => [p[0], p[1]]), mid, 0xe8e0d2, 0.6, DN); flat(ring, mid, 0xeee7da, 0.62, DN);
    edges(ring).forEach((f) => {
      rect(f, 0, f.L, mid, w0, 0, MAUVE, 1); rect(f, 0, f.L, w1, top, 0, MAUVE, 1);
      for (let y = mid + 0.42; y < top; y += 0.42) if (y < w0 - 0.1 || y > w1 + 0.1) rect(f, 0, f.L, y, y + 0.045, 0.012, 0xb98f82, 1); // 橫向磁磚縫
      const n = Math.round(f.L / 1.75), bw = f.L / n;
      for (let k = 0; k < n; k++) { glass(f, k * bw, (k + 1) * bw, w0, w1, -0.28, 0x79c4bd); rect(f, k * bw, (k + 1) * bw, w0 + 1.45, w0 + 1.55, -0.2, WHITE, 0.9); for (const y of [0.35, 0.75, 1.1]) box(f, k * bw, (k + 1) * bw, w0 + y, w0 + y + 0.07, -0.02, 0.06, 0x4c8a84); }
      W.quad(f.P(0, w1, 0), f.P(f.L, w1, 0), f.P(f.L, w1, -0.3), f.P(0, w1, -0.3), DN, MAUVE, [0.6, 0.6, 0.4, 0.4]); W.quad(f.P(0, w0, 0), f.P(f.L, w0, 0), f.P(f.L, w0, -0.3), f.P(0, w0, -0.3), UP, 0xe4ddd0, [1, 1, 0.7, 0.7]);
      for (let k = 0; k <= n; k++) { const s = Math.min(f.L - 0.12, Math.max(0.12, k * bw)); box(f, s - 0.12, s + 0.12, w0 - 0.3, w1 + 0.12, -0.28, 0.42, 0xe9e4d8); }
      // 一樓柱子＋往上張開的托座
      const m = Math.max(2, Math.round(f.L / 8)); for (let k = 0; k <= m; k++) { const s = 1.6 + ((f.L - 3.2) * k) / m; box(f, s - 0.32, s + 0.32, lo - 1.2, mid, -2.9, -2.2, 0xf0eadf); for (let q = 0; q < 4; q++) box(f, s - 0.26, s + 0.26, mid - 0.2 - q * 0.22, mid - q * 0.22, -2.3, -0.5 - q * 0.5, 0xf0eadf, 0.92); }
    });
    roof(ring, top, RED, { para: 0.75, stuff: 6 });
    // 正面（朝校門石板廣場）：招牌、入口、白色雨庇、毛石擋土牆與花台
    const f = edges(ring).sort((p, q) => q.n[1] - p.n[1] || 0).filter((e) => e.L > 30)[0];
    const st = T.stairs.find((s) => s.name === "圖書館入口"), sOf = (x, z) => (x - f.a[0]) * f.u[0] + (z - f.a[1]) * f.u[1], sc = sOf(st.b[0], st.b[1]);
    sign("圖書館", f, sc, mid + 0.85, 1.05);
    box(f, sc - 3.4, sc + 3.4, lo + 3.0, lo + 3.3, -2.8, 1.6, WHITE); rect(f, sc - 2.4, sc + 2.4, lo, lo + 2.9, -2.74, 0x5d8f96, 1, Gs, [1.2, 1.2, 0.5, 0.5]); for (const s of [-1.2, 0, 1.2]) box(f, sc + s - 0.06, sc + s + 0.06, lo, lo + 2.9, -2.74, -2.66, WHITE);
    flat(ring, lo + 0.03, 0xd9d2c4, 0.9);
    for (const [s0, s1] of [[1, sc - 3.6], [sc + 3.6, f.L - 2]]) { if (Math.abs(s1 - s0) < 2) continue; const [p, q] = [Math.min(s0, s1), Math.max(s0, s1)]; const g0 = f.P((p + q) / 2, 0, 3); for (let s = p; s < q; s += 1.15) { const e = Math.min(q, s + 1.15), y = lo + 0.12 + ((s * 7) % 1) * 0.12; box(f, s, e - 0.05, hAt(g0[0], g0[2]) - 0.8, y, 2.2, 2.75, [0xb5ad9a, 0xa69e8b, 0xc3bba8][Math.round(s) % 3]); } box(f, p, q, lo - 1.5, lo + 0.02, 0, 2.3, 0x8c7558); }
    makeBuildings.libFront = { f, sc, lo }; flush();
  }

  /* ================= 行政大樓（照片 24、64）：淡磚色、白色直柱、正面白柱門廊 ================= */
  {
    const b = B("行政大樓"), ring = orient(b.poly);
    edges(ring).forEach((f) => { plinth(f, b.floor); if (f.L > 5) fins(f, b.floor, b.top, 0xe3bdae, { bay: 2.5 }); else windows(f, b.floor, b.top, 0xe3bdae); rect(f, 0, f.L, b.top - 0.35, b.top, 0.02, 0xf2ddd0); });
    roof(ring, b.top, BLUE, { cap: 0xf4e6da, stuff: 5 });
    const f = edges(ring).filter((e) => e.L > 12).sort((p, q) => p.n[0] - q.n[0])[0], c = f.L / 2, y = b.floor;
    box(f, c - 6, c + 6, y + 6.4, y + 7.2, 0, 2.1, 0xfaf3e8); box(f, c - 5, c + 5, y + 5.75, y + 6.4, 1.6, 1.8, 0xb2453c);
    for (let k = 0; k < 6; k++) box(f, c - 5.4 + k * 2.16 - 0.28, c - 5.4 + k * 2.16 + 0.28, y - 0.5, y + 6.4, 1.35, 1.9, WHITE);
    rect(f, c - 2.4, c + 2.4, y, y + 3, 0.04, 0x5d8f96, 1, Gs, [1.2, 1.2, 0.5, 0.5]); for (const s of [-2.4, -1.2, 0, 1.2, 2.4]) box(f, c + s - 0.07, c + s + 0.07, y, y + 3, 0, 0.14, WHITE);
  }

  flush();
  /* ================= 中正堂（照片 14）：兩座白塔、柱間高窗、拱形屋頂 ================= */
  {
    const b = B("中正堂"), o = { c: [50.9, -13.65], L: [0.514, -0.858], S: [0.858, 0.514], hl: 26.75, hs: 18.5 };
    const at = (a, s) => [o.c[0] + o.L[0] * a + o.S[0] * s, o.c[1] + o.L[1] * a + o.S[1] * s];
    const ring = orient([at(-o.hl, -o.hs), at(o.hl, -o.hs), at(o.hl, o.hs), at(-o.hl, o.hs)]), top = b.top, GREY = 0xd8d5cf;
    const F = edges(ring), front = F.slice().sort((p, q) => p.n[0] * 0.858 + p.n[1] * 0.514 - (q.n[0] * 0.858 + q.n[1] * 0.514))[0];
    const sm = (27.1 - front.a[0]) * front.u[0] + (-36.2 - front.a[1]) * front.u[1], pc = front.P(sm, 0, 4), fl = hAt(pc[0], pc[2]) + 0.75, half = 9.6;
    F.forEach((f) => {
      plinth(f, b.floor, 0xbdb9b0);
      if (f === front) { // 門廳開口兩側照一般牆面，中間另外做
        for (const [p, q] of [[0, sm - half], [sm + half, f.L]]) { const e = offset(f, 0, p, q); rect(e, 0, e.L, b.floor, 17, 0, GREY); windows(e, 17, top, GREY, { bay: 3.6, ww: 2.4 }); }
      } else if (f.L > 40) windows(f, b.floor, top, GREY, { bay: 4, ww: 2.6 });
      else { rect(f, 0, f.L, b.floor, b.floor + 4.2, 0, 0xece8df); rect(f, 0, f.L, b.floor + 4.2, top, 0, 0xb7b2aa); for (let s = 1.2; s < f.L - 0.8; s += 2.5) { glass(f, s + 0.75, s + 1.75, b.floor + 6, top - 1.6, 0.02, 0x86a7ad); box(f, s - 0.35, s + 0.35, b.floor + 3.8, top, 0, 0.75, WHITE); } box(f, -0.3, f.L + 0.3, b.floor + 3.8, b.floor + 4.4, 0, 1.1, 0xf0ece3); }
      box(f, -0.35, f.L + 0.35, top - 0.1, top + 0.45, -0.3, 0.55, 0xf3efe6);
    });
    // 拱形屋頂：平滑曲面＋沿拱的屋面接縫
    const N = 28, rise = 6, yb = (t) => top + 0.4 + rise * (1 - (2 * t - 1) ** 2), nb = (t) => { const s = (4 * rise * (2 * t - 1)) / (2 * o.hs), l = Math.hypot(1, s); return [(o.S[0] * s) / l, 1 / l, (o.S[1] * s) / l]; };
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, s0 = -o.hs + 2 * o.hs * t0, s1 = -o.hs + 2 * o.hs * t1;
      for (let q = 0; q < 18; q++) { const a0 = -o.hl + (2 * o.hl * q) / 18, a1 = a0 + (2 * o.hl) / 18, v = (a, s, t) => { const p = at(a, s); return [p[0], yb(t), p[1]]; }, n0 = nb(t0), n1 = nb(t1), sh = q % 2 ? 0.965 : 1;
        W.tri(v(a0, s0, t0), v(a1, s0, t0), v(a1, s1, t1), n0, 0xf4f1ea, [sh, sh, sh], [n0, n0, n1]); W.tri(v(a0, s0, t0), v(a1, s1, t1), v(a0, s1, t1), n0, 0xf4f1ea, [sh, sh, sh], [n0, n1, n1]); }
      for (const e of [-1, 1]) { const p0 = at(e * o.hl, s0), p1 = at(e * o.hl, s1), n = [o.L[0] * e, 0, o.L[1] * e]; W.quad([p0[0], top, p0[1]], [p1[0], top, p1[1]], [p1[0], yb(t1), p1[1]], [p0[0], yb(t0), p0[1]], n, 0xdedad1); }
    }
    // 門廳：一樓玻璃門、白色雨庇、二樓柱間高窗
    const f = front, y2 = fl + 4.1, yt = top - 0.6; plinth(offset(f, 0, sm - half, sm + half), fl);
    rect(f, sm - half, sm + half, fl, y2, -1.8, 0x55767c, 1, Gs, [1, 1, 0.45, 0.45]); W.quad(f.P(sm - half, y2, 0), f.P(sm + half, y2, 0), f.P(sm + half, y2, -1.8), f.P(sm - half, y2, -1.8), DN, 0xe8e2d6, [0.6, 0.6, 0.4, 0.4]); W.quad(f.P(sm - half, fl, 2), f.P(sm + half, fl, 2), f.P(sm + half, fl, -1.8), f.P(sm - half, fl, -1.8), UP, 0xd8d1c3, [1, 1, 0.7, 0.7]);
    const bays = 7, bw = (2 * half) / bays;
    for (let k = 0; k < bays; k++) { const s = sm - half + k * bw; glass(f, s, s + bw, y2 + 0.5, yt, -0.5, 0x7ea9b3); for (const t of [0.25, 0.5, 0.75]) rect(f, s + bw * t - 0.04, s + bw * t + 0.04, y2 + 0.5, yt, -0.44, WHITE, 0.88); rect(f, s, s + bw, y2 + 2.1, y2 + 2.5, -0.43, 0xc9a08f, 0.9); rect(f, s + 0.3, s + 0.36, fl, y2, -1.72, WHITE, 0.8); }
    for (let k = 0; k <= bays; k++) { const s = sm - half + k * bw; box(f, s - 0.3, s + 0.3, fl - 0.6, yt, -0.5, 0.3, WHITE); }
    rect(f, sm - half, sm + half, yt, top, 0, WHITE); box(f, sm - half, sm + half, y2, y2 + 0.5, -0.5, 2.2, 0xfaf6ec);
    for (let k = 0; k < 5; k++) box(f, sm - 7.5, sm + 7.5, fl - 2, fl - k * 0.15, 2 + k * 0.4, 2.4 + k * 0.4, k % 2 ? 0xd0c9bb : 0xdcd6c9);
    // 兩座白塔：灰色直條、上方凸出的窗框
    for (const sd of [-1, 1]) {
      const c = sm + sd * (half + 2.7), t = offset(f, 1.9, c - 2.6, c + 2.6), yT = top + 4.6, y0 = hAt(...[t.P(2.6, 0, 1)].flatMap((p) => [p[0], p[2]])) - 1;
      const R = orient([[t.P(0, 0, 0)], [t.P(t.L, 0, 0)], [t.P(t.L, 0, -5.2)], [t.P(0, 0, -5.2)]].map(([p]) => [p[0], p[2]]));
      edges(R).forEach((e) => { rect(e, 0, e.L, y0, yT, 0, WHITE); box(e, e.L / 2 - 1.5, e.L / 2 - 1.1, 17, yT - 0.5, 0, 0.1, 0xb9b6b0); box(e, e.L / 2 + 1.1, e.L / 2 + 1.5, 17, yT - 0.5, 0, 0.1, 0xb9b6b0); });
      roof(R, yT, 0xdcd8ce, { para: 0.5, stuff: 0 });
      box(t, 1.3, 3.9, yT - 4.4, yT - 1.3, 0, 0.75, 0xa9a7a3); rect(t, 1.6, 3.6, yT - 2.9, yT - 1.6, 0.77, 0x6f97a1, 1, Gs, [1.1, 1.1, 0.6, 0.6]); for (const s of [1.6, 2.7]) rect(t, s, s + 0.9, yT - 4.1, yT - 3.2, 0.77, 0x4b5a60, 0.9);
    }
  }

  flush();
  /* ================= 復興大樓（照片 38）：白牆走廊、藍色小方塊、入口塔、黃框玻璃電梯、可穿過的穿堂 ================= */
  {
    const b = B("復興大樓"), ring = orient(b.poly), y0 = b.floor, y1 = b.top, pas = T.passages[0], S = (f, p) => (p[0] - f.a[0]) * f.u[0] + (p[1] - f.a[1]) * f.u[1], BL = 0x4f8fd0, YE = 0xf4c95a;
    let ent = null;
    edges(ring).forEach((f) => {
      plinth(f, y0);
      const south = f.n[1] > 0.5;
      if (south && f.L > 20) return corridor(f, y0, y1, WHITE, { blocks: BL, railTop: YE });
      if (south && f.L > 9) { ent = f; return; }
      if (!south && f.L > 60) { const s = S(f, pas.b), p = offset(f, 0, 0, s - 3.6), q = offset(f, 0, s + 3.6, f.L), m = offset(f, 0, s - 3.6, s + 3.6); windows(p, y0, y1, WHITE, { tint: 0x86b3bd }); windows(q, y0, y1, WHITE); windows(m, y0 + FH, y1, WHITE); return; }
      windows(f, y0, y1, WHITE);
    });
    roof(ring, y1, RED, { cap: 0xf7e2a6, stuff: 8 });
    // 入口塔：一樓整個打開，二樓以上白牆＋直書金字
    const f = ent, yT = y1 + 1.8, mid = f.L / 2;
    for (const [p, q] of [[0, 1.2], [f.L - 1.2, f.L]]) box(f, p, q, y0 - 1.5, y0 + FH, -2.2, 0, WHITE);
    for (let i = 0; i < 3; i++) { const a = y0 + FH * (i + 1); cell(f, 0, 3.6, a, a + FH, [0.8, 3.1, a + 1, a + 2.8], WHITE, { mull: 2 }); rect(f, 3.6, f.L - 3.6, a, a + FH, 0, WHITE); cell(f, f.L - 3.6, f.L, a, a + FH, [f.L - 3.1, f.L - 0.8, a + 1, a + 2.8], WHITE, { mull: 2 }); }
    box(f, 0, f.L, y0 + FH * 4, yT, -4, 0, WHITE);
    sign("復興大樓", f, mid, y0 + FH * 2.55, 1.55, { vertical: true, color: "#c8932a" });
    const t = frame(pas.a, pas.b), far = 20; for (const sd of [-1, 1]) { const e = (s, y) => t.P(s, y, sd * 3.55); W.quad(e(-3, y0), e(far, y0), e(far, y0 + FH), e(-3, y0 + FH), N3(t.n, -sd), 0xeae0cd, [0.75, 0.75, 0.55, 0.6]); } W.quad(t.P(-3, y0 + FH - 0.02, 4), t.P(far, y0 + FH - 0.02, 4), t.P(far, y0 + FH - 0.02, -4), t.P(-3, y0 + FH - 0.02, -4), DN, 0xe8ddc9, [0.6, 0.6, 0.6, 0.6]); W.quad(t.P(-3, y0 + 0.06, 4), t.P(far, y0 + 0.06, 4), t.P(far, y0 + 0.06, -4), t.P(-3, y0 + 0.06, -4), UP, 0xd5ccba, [0.85, 0.75, 0.75, 0.85]);
    // 電梯塔
    const west = f.u[0] < 0 ? f.L : 0, dir = west ? 1 : -1, e0 = west + dir * 0.3, e1 = west + dir * 3.2, [p, q] = [Math.min(e0, e1), Math.max(e0, e1)], g = f.P((p + q) / 2, 0, -1), ey = Math.min(y0, hAt(g[0], g[2])) - 1, eT = y1 + 2.6;
    for (const s of [p, q - 0.35]) for (const d of [-3.2, -0.35]) box(f, s, s + 0.35, ey, eT, d, d + 0.35, YE); box(f, p - 0.1, q + 0.1, eT - 0.8, eT, -3.3, 0.1, YE);
    for (let y = y0 + FH; y < eT - 1; y += FH) box(f, p, q, y - 0.15, y + 0.15, -3.2, 0, YE); rect(f, p + 0.3, q - 0.3, ey, eT - 0.8, -0.15, 0xa8d6d8, 1, Gs, [0.9, 0.9, 1.2, 1.2]); const ef = frame([f.P(p, 0, 0)[0], f.P(p, 0, 0)[2]], [f.P(p, 0, -3.1)[0], f.P(p, 0, -3.1)[2]]), eg = frame([f.P(q, 0, 0)[0], f.P(q, 0, 0)[2]], [f.P(q, 0, -3.1)[0], f.P(q, 0, -3.1)[2]]); for (const [e, d] of [[ef, 0.02], [eg, 0.02]]) { rect(e, 0.3, 2.9, ey, eT - 0.8, d, 0xa8d6d8, 1, Gs, [0.8, 0.8, 1.1, 1.1]); rect({ ...e, n: [-e.n[0], -e.n[1]], P: e.P }, 0.3, 2.9, ey, eT - 0.8, d, 0xa8d6d8, 1, Gs, [0.8, 0.8, 1.1, 1.1]); }
  }

  flush();
  /* ================= 司令台：外伸屋簷、紅磚矮牆、國旗 ================= */
  { const b = B("司令台"), ring = orient(b.poly); edges(ring).forEach((f) => { plinth(f, b.floor); rect(f, 0, f.L, b.floor, b.top, 0, WHITE); if (f.n[0] * b.front[0] + f.n[1] * b.front[1] > 0.9) { rect(f, 1, f.L - 1, b.floor + 0.9, b.top - 0.6, 0.03, 0x8b8f92, 0.7); box(f, -0.5, f.L + 0.5, b.top - 0.4, b.top, 0, 2.4, WHITE); box(f, -0.5, f.L + 0.5, b.floor - 0.3, b.floor + 0.9, 1.6, 2, 0xc9765f); } }); roof(ring, b.top, 0xa9bd9b, { para: 0.35, stuff: 0 });
    const f = edges(ring).find((e) => e.n[0] * b.front[0] + e.n[1] * b.front[1] > 0.9); if (f) { const p = f.P(-1.6, 0, -0.5); W.geo(new THREE.CylinderGeometry(0.07, 0.1, 11, 7), 0xe4e6e6, M4(p[0], b.floor + 5.5, p[2])); box(f, -1.5, 0.6, b.floor + 9.3, b.floor + 10.7, -0.53, -0.47, 0xd9483b); box(f, -1.5, -0.45, b.floor + 10, b.floor + 10.7, -0.55, -0.45, 0x3a58b8); } }
  flush();

  /* ================= 樓梯：階面、止滑黃線、兩側矮牆、扶手 ================= */
  T.stairs.forEach((s) => {
    const f0 = frame(s.b, s.a), hw = s.w / 2; // f0.n 指向側邊；用沿坡座標 t（0＝低、L＝高）
    const P = (t, y, w) => [s.a[0] + s.ux * t - s.uz * w, y, s.a[1] + s.uz * t + s.ux * w], rise = s.hb - s.ha, n = Math.max(2, Math.round(rise / 0.16)), dn = [-s.ux, 0, -s.uz], lo = s.ha - 1;
    for (let k = 0; k < n; k++) {
      const t0 = (s.L * k) / n, t1 = (s.L * (k + 1)) / n, y0 = s.ha + (rise * k) / n, y1 = s.ha + (rise * (k + 1)) / n, e = k === n - 1 ? 0.6 : 0;
      W.quad(P(t0, y0 - (k ? 0 : 0.5), -hw), P(t0, y0 - (k ? 0 : 0.5), hw), P(t0, y1, hw), P(t0, y1, -hw), dn, 0xb9b2a4, [0.72, 0.72, 0.95, 0.95]);
      W.quad(P(t0, y1, -hw), P(t0, y1, hw), P(t1 + e, y1, hw), P(t1 + e, y1, -hw), UP, 0xe0dacd, [1, 1, 0.82, 0.82]);
      W.quad(P(t0, y1 + 0.006, -hw), P(t0, y1 + 0.006, hw), P(t0 + 0.07, y1 + 0.006, hw), P(t0 + 0.07, y1 + 0.006, -hw), UP, 0xe3bd5e);
      if (s.rainbow) { const h = 3.4 * (1 - k / n) + 0.35, C2 = [0xe0584c, 0xf09a4a, 0xf3cf57, 0x74bd68, 0x4b9fd6, 0x4467c4]; const m = (a, b, c) => W.quad(P(t0 - 0.01, y0 + 0.02, a), P(t0 - 0.01, y0 + 0.02, b), P(t0 - 0.01, y1 - 0.02, b), P(t0 - 0.01, y1 - 0.02, a), dn, c); m(-h, -h + 0.9, 0x3a58b8); m(h - 0.9, h, 0x3a58b8); for (let q = 0; q < 6; q++) { const w = Math.min(0.5, h * 0.3); m((q - 3) * w, (q - 2) * w - 0.04, C2[(q + k) % 6]); } }
    }
    if (!s.rainbow) W.quad(P(-1.5, s.ha + 0.05, -hw - 0.5), P(-1.5, s.ha + 0.05, hw + 0.5), P(0.1, s.ha + 0.05, hw + 0.5), P(0.1, s.ha + 0.05, -hw - 0.5), UP, 0xdcd5c7, [1, 1, 0.85, 0.85]);
    if (!s.rainbow) for (const [a, b, n2] of [[[-1.5, -hw - 0.5], [-1.5, hw + 0.5], dn]]) W.quad(P(a[0], s.ha - 0.8, a[1]), P(b[0], s.ha - 0.8, b[1]), P(b[0], s.ha + 0.05, b[1]), P(a[0], s.ha + 0.05, a[1]), n2, 0xc9c1b2);
    const wall = (w, th, up, col) => { for (const sd of [-1, 1]) W.quad(P(-0.2, lo, w + sd * th), P(s.L + 0.4, lo, w + sd * th), P(s.L + 0.4, s.hb + up, w + sd * th), P(-0.2, s.ha + up, w + sd * th), [-s.uz * sd, 0, s.ux * sd], col, [0.75, 0.75, 1, 1]); W.quad(P(-0.2, s.ha + up, w - th), P(-0.2, s.ha + up, w + th), P(s.L + 0.4, s.hb + up, w + th), P(s.L + 0.4, s.hb + up, w - th), UP, 0xefe9dc); W.quad(P(-0.2, lo, w - th), P(-0.2, lo, w + th), P(-0.2, s.ha + up, w + th), P(-0.2, s.ha + up, w - th), dn, col); };
    wall(-hw - 0.2, 0.2, 0.35, 0xcfc6b4); wall(hw + 0.2, 0.2, 0.35, 0xcfc6b4);
    const rail = (w) => { const r = (a, b, c = 0.035) => { const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = v.length(); W.geo(new THREE.CylinderGeometry(c, c, L, 5, 1, true), 0xd7dbdc, new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), new THREE.Vector3(1, 1, 1))); }; const y = (t) => s.ha + (rise * t) / s.L; r(P(0, y(0) + 1.1, w), P(s.L, y(s.L) + 1.1, w)); r(P(0, y(0) + 0.8, w), P(s.L, y(s.L) + 0.8, w)); const m = Math.max(2, Math.round(s.L / 1.8)); for (let i = 0; i <= m; i++) { const t = (s.L * i) / m; r(P(t, y(t), w), P(t, y(t) + 1.1, w)); } };
    if (s.w > 5) { if (!s.rainbow) rail(0); rail(-hw + 0.3); rail(hw - 0.3); } else rail(hw - 0.15);
  });

  flush();
  /* ================= 校界矮牆、校外素色量體（只留島上的） ================= */
  {
    const ring = orient(C.boundary);
    edges(ring).forEach((f) => { const n = Math.max(1, Math.ceil(f.L / 2)); for (let i = 0; i < n; i++) { const s0 = (f.L * i) / n, s1 = (f.L * (i + 1)) / n, a = f.P(s0, 0, -3.2), b = f.P(s1, 0, -3.2), o = f.P(s0, 0, 3.2), o2 = f.P(s1, 0, 3.2), ya = T.gridH(a[0], a[2]), yb = T.gridH(b[0], b[2]), la = Math.min(ya, T.gridH(o[0], o[2])) - 0.6, lb = Math.min(yb, T.gridH(o2[0], o2[2])) - 0.6;
      if (Math.hypot((a[0] + b[0]) / 2 + 38, (a[2] + b[2]) / 2 + 48) < 7) continue; // 校門開口
      const Q = (s, y, d) => f.P(s, y, d); W.quad(Q(s0, la, 0.45), Q(s1, lb, 0.45), Q(s1, yb + 0.9, 0.45), Q(s0, ya + 0.9, 0.45), N3(f.n), 0xd6ccb9, [0.78, 0.78, 1, 1]); W.quad(Q(s0, ya - 0.5, -0.35), Q(s1, yb - 0.5, -0.35), Q(s1, yb + 0.9, -0.35), Q(s0, ya + 0.9, -0.35), N3(f.n, -1), 0xe2d8c5, [0.8, 0.8, 1, 1]); W.quad(Q(s0, ya + 0.9, -0.35), Q(s1, yb + 0.9, -0.35), Q(s1, yb + 0.9, 0.45), Q(s0, ya + 0.9, 0.45), UP, 0xf3ecde); } });
    const r2 = rng(97);
    C.context.forEach(([lv, poly]) => { const ring2 = orient(poly); if (ring2.some(([x, z]) => isleK(x, z) > 0.965)) return; const h = lv ? lv * 3.2 : 9 + Math.floor(r2() * 4) * 3.2, y = Math.min(...ring2.map(([x, z]) => hAt(x, z))) - 0.5; edges(ring2).forEach((f) => W.quad(f.P(0, y), f.P(f.L, y), f.P(f.L, y + h), f.P(0, y + h), N3(f.n), 0xddd8ce, [0.66, 0.66, 1, 1])); flat(ring2, y + h, 0xc9c1b4); });
  }

  flush();
}

/* ---------- 小物件：黃色圓燈、野餐桌、白色雕塑、校門、圍欄 ---------- */
export function makeProps({ scene, C, T, mats, shadow }) {
  const hAt = T.gridH, W = new Buf(), box = (x, y, z, a, h, b, ry, col) => W.geo(new THREE.BoxGeometry(a, h, b), col, M4(x, y + h / 2, z, 0, ry, 0));
  const lamp = (x, z) => { const y = hAt(x, z); W.geo(new THREE.CylinderGeometry(0.06, 0.09, 3.4, 7), 0x7b4a42, M4(x, y + 1.7, z)); W.geo(new THREE.SphereGeometry(0.34, 14, 10), 0xf6b73c, M4(x, y + 3.6, z), (a, b, c, n) => 0.95 + n * 0.12); };
  [[-30, -36], [-24, -50], [-4, -48], [-20, -29], [14, -42], [31, -56], [45, -48], [8, -17], [10, -69], [-3, -76], [27, -61]].forEach((p) => lamp(...p));
  const table = (x, z, ry) => { const y = hAt(x, z), c = Math.cos(ry), s = Math.sin(ry); box(x, y + 0.68, z, 1.9, 0.09, 0.85, ry, 0xa8754f); for (const d of [-0.75, 0.75]) box(x + s * d, y + 0.38, z + c * d, 1.9, 0.08, 0.3, ry, 0x9a6a47); for (const e of [-0.6, 0.6]) box(x + c * e, y, z - s * e, 0.1, 0.68, 1.5, ry, 0x7e5539); };
  table(4, -73.6, -0.46); table(12, -69.6, -0.46); table(20, -65.8, -0.46);
  // 白色拱形雕塑：三條交會的弧線（照片 6、24）
  { const x = -21.6, z = -31, y = hAt(x, z); for (const [ry, r, t] of [[0.52, 2.7, 0.26], [1.25, 2.3, 0.22], [-0.2, 2.4, 0.22]]) W.geo(new THREE.TorusGeometry(r, t, 9, 26, Math.PI), 0xfdfaf2, M4(x, y, z, 0, ry, 0, 1, 0.95, 1)); W.geo(new THREE.CylinderGeometry(3.3, 3.5, 0.25, 30), 0xddd6c8, M4(x, y + 0.08, z)); }
  // 校門：白色彎曲門柱、金色弧線、綠色伸縮門（照片 25）
  { const u = [0.4, -0.916], c = [-38.4, -47.6], y = hAt(-36, -46), ry = -Math.atan2(u[1], u[0]); for (const s of [-1, 1]) { const x = c[0] + u[0] * s * 5.6, z = c[1] + u[1] * s * 5.6; W.geo(new THREE.TorusGeometry(2.3, 0.4, 10, 18, Math.PI * 0.72), 0xfdfaf2, M4(x, y + 0.2, z, 0, ry + (s > 0 ? Math.PI : 0), 0)); W.geo(new THREE.CylinderGeometry(0.45, 0.6, 2.4, 12), 0xfdfaf2, M4(x - u[0] * s * 2.2, y + 1.1, z - u[1] * s * 2.2)); W.geo(new THREE.TorusGeometry(1.7, 0.07, 6, 18, Math.PI * 0.8), 0xe0ad3e, M4(x, y + 1.2, z, 0, ry + (s > 0 ? Math.PI : 0), 0.2)); } for (let k = 0; k < 12; k++) { const s = -3 + k * 0.55; box(c[0] + u[0] * s, y, c[1] + u[1] * s, 0.07, 1.4, 0.35, ry, 0x53a27a); } box(c[0], y + 0.7, c[1], 6.4, 0.08, 0.12, ry, 0x6cb890); }
  // 圖書館東側草坪的白色圍欄（照片 3）
  { const p = [[17.5, -44.5], [20.2, -44.2], [23.4, -47], [26, -52.6], [26.2, -56.6], [24.6, -59]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, y = hAt(mx, mz); for (const h of [0.35, 0.75, 1.1]) box(mx, y + h, mz, L, 0.06, 0.05, ry, 0xfaf6ec); for (let q = 0; q <= 2; q++) box(a[0] + ((b[0] - a[0]) * q) / 2, y - 0.1, a[1] + ((b[1] - a[1]) * q) / 2, 0.11, 1.35, 0.11, ry, 0xfaf6ec); } }
  // 籃架：籃柱、籃板、籃框（六組，對準地上畫的禁區）
  const K = courtsOf(C);
  if (K) for (const k of [-1, 0, 1]) for (const s of [-1, 1]) {
    const hl = K.len / 2, ry = -Math.atan2(K.L[1], K.L[0]), p = K.at(k, 0, s * (hl + 0.9)), b = K.at(k, 0, s * (hl - 1.15)), r = K.at(k, 0, s * (hl - 1.5)), m = K.at(k, 0, s * (hl - 0.1)), y = hAt(...p);
    W.geo(new THREE.CylinderGeometry(0.1, 0.13, 3.1, 8), 0x4f8fb8, M4(p[0], y + 1.55, p[1])); box(m[0], y + 2.95, m[1], 0.12, 0.12, 2.1, ry, 0x4f8fb8);
    box(b[0], y + 2.8, b[1], 1.8, 1.1, 0.07, ry, 0xfbf9f2); { const q = K.at(k, 0, s * (hl - 1.2)); box(q[0], y + 2.95, q[1], 0.62, 0.48, 0.03, ry, 0xd9634f); const w = K.at(k, 0, s * (hl - 1.22)); box(w[0], y + 3.01, w[1], 0.5, 0.36, 0.03, ry, 0xfbf9f2); }
    W.geo(new THREE.TorusGeometry(0.24, 0.03, 6, 16), 0xe2703f, M4(r[0], y + 3.05, r[1], Math.PI / 2, 0, 0));
  }
  // 東門：五片彩色舞者剪影板
  { const ring = C.boundary; let best = null, bd = 1e9; for (let i = 0; i < ring.length - 1; i++) { const [a, b] = [ring[i], ring[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((84 - a[0]) * dx + (-12 - a[1]) * dz) / (dx * dx + dz * dz || 1))), q = [a[0] + dx * t, a[1] + dz * t], D = Math.hypot(q[0] - 84, q[1] + 12); if (D < bd) { bd = D; const L = Math.hypot(dx, dz); best = { q, u: [dx / L, dz / L] }; } }
    const ry = -Math.atan2(best.u[1], best.u[0]), y = hAt(best.q[0] - 2, best.q[1]);
    [0xe0705f, 0xefae6a, 0x66b3a4, 0x6f9fc4, 0xbd8bbd].forEach((c, k) => { const s = (k - 2) * 2.1, x = best.q[0] + best.u[0] * s, z = best.q[1] + best.u[1] * s; box(x, y, z, 1.8, 2.6, 0.2, ry, c); W.geo(new THREE.SphereGeometry(0.21, 9, 7), 0xfdfaf2, M4(x, y + 2.05, z)); W.geo(new THREE.CapsuleGeometry(0.15, 0.75, 3, 8), 0xfdfaf2, M4(x, y + 1.3, z, 0, ry, k % 2 ? 0.35 : -0.35)); }); }
  const m = new THREE.Mesh(W.build(), mats.solid); m.castShadow = m.receiveShadow = shadow; scene.add(m);
}

/** 灌木的位置：圖書館花台、行政大樓與復興大樓四周、大階梯兩側、其他校舍的長邊（避開路、樓梯、陡坡） */
export function hedgeSpots({ C, T }) {
  const hAt = T.gridH, list = [], rd = C.roads.map(([, l]) => l);
  const nearRoad = (x, z) => rd.some((l) => l.some((p, i) => { if (!i) return false; const a = l[i - 1], dx = p[0] - a[0], dz = p[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 3.4; }));
  const free = (x, z) => !nearRoad(x, z) && !T.onStair(x, z, 1.2) && !T.passages.some((p) => Math.hypot(x - p.a[0], z - p.a[1]) < 7 || Math.hypot(x - p.b[0], z - p.b[1]) < 7) && T.slope(x, z) < 0.45 && inPoly(x, z, C.boundary) && !C.buildings.some((b) => inPoly(x, z, b.poly));
  const row = (f, s0, s1, d, gap, s, hex, y, always) => { for (let t = s0; t < s1; t += gap) { const p = f.P(t, 0, d + Math.sin(t * 3.1) * 0.15); if (always || free(p[0], p[2])) list.push([p[0], p[2], s * (0.85 + ((t * 37) % 1) * 0.3), hex, y]); } };
  const { f, sc, lo } = makeBuildings.libFront;
  for (const [a, b] of [[1.5, sc - 4.2], [sc + 4.2, f.L - 2.5]]) { row(f, Math.min(a, b), Math.max(a, b), 1.45, 1.3, 0.82, 0x6cab4c, lo + 0.05, true); row(f, Math.min(a, b) + 0.6, Math.max(a, b), 0.5, 1.9, 1, 0x4f8f45, lo + 0.05, true); }
  const TINT = { 行政大樓: 0x6cab4c, 復興大樓: 0x9dbf4e, 實踐樓: 0x6cab4c, 敬業樓: 0x8dbb4f, 樂群樓: 0x6cab4c, 勤學樓: 0x6cab4c, 篤行樓: 0x9dbf4e, 自強樓: 0x6cab4c, 科學館: 0x9dbf4e, 莊敬樓: 0x6cab4c, 藝術大樓: 0x8dbb4f, 男生宿舍: 0x6cab4c, 女生宿舍: 0x6cab4c };
  C.buildings.forEach((b) => { if (!TINT[b.name]) return; const r = orient(b.poly); r.map((p, i) => frame(p, r[(i + 1) % r.length])).forEach((e, i) => { if (e.L > 16 && (b.name !== "行政大樓" || e.n[0] > -0.6)) row(e, 2, e.L - 2, 1.4, 1.7, 0.85, TINT[b.name]); }); });
  { const b = C.buildings.find((q) => q.name === "藝術大樓"), r = orient(b.poly); r.map((p, i) => frame(p, r[(i + 1) % r.length])).forEach((e) => { if (e.L > 8) { row(e, 2, e.L - 2, -1.7, 1.7, 0.8, 0x8dbb4f, b.top + 0.1, true); row(e, 4, e.L - 4, -3.2, 2.6, 1.1, 0x5f9e48, b.top + 0.1, true); } }); } // 頂樓的空中花圃
  const s = T.stairs.find((q) => q.rainbow); // 大階梯兩側的花台
  for (const sd of [-1, 1]) for (let t = -0.5; t < s.L + 1; t += 1.1) for (const w of [1.3, 2.5, 3.7]) { const k = sd * (s.w / 2 + w), x = s.a[0] + s.ux * t - s.uz * k, z = s.a[1] + s.uz * t + s.ux * k; if (inPoly(x, z, C.boundary) && !C.buildings.some((b) => inPoly(x, z, b.poly))) list.push([x, z, 0.95, w === 2.5 ? 0xe7889f : 0x6cab4c, hAt(x, z)]); }
  return list;
}
