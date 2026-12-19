// 建築：照片裡看得到的凹凸都做成真的凹凸（內凹窗、走廊、直柱、女兒牆、懸挑）。
// 每棟合成兩個網格（牆、玻璃），鏡頭沒照到的那幾棟整棟不畫，手機才順。
import * as THREE from "three";
import { Buf, M4, orient, inset, frame, offset, inPoly, rng } from "./map-kit.js";
import { courtsOf } from "./map-ground.js";
import { pkAt, FX_ST, SIDE_TOP, ART_SIGN, PARK_HOLE, parkRoad, APRON, slopeOn, SLOPE_BENCH, awAt, SLOPE_TOP_WALL, LAWN, lawnRise, lawnStep, HUT, twAt, nxAt, NX_BED, stairFrac, laneAt, LANE_TOP, WATER_TOWER, ARCH, SCULPTURE, GUARD, libAt, LIB_STAIR_S, landBefore, lift, zjAt, rsAt, RED_LAND, RED_WALL, SLOPE_PTS, offsetLine, fxAt, fxFront, fgAt, FX_PLANTER_D, FX_END, FX_PLANTER_H, COVERWAY, QX_CORRIDOR_END, QX_WALL2, PLANTERS, QX_BED, QX_BED_IN, ZJ_FENCE, hallAt, LOW_WALL, LOW_ROAD, LOW_H, DORM_WALL, dmAt, slAt, gateS, GATE_T, SLOPE_UP, SLOPE_DN, QX_CURVE, QX_TOP, qxAt, SIDE, SIDE_H, qxBedH, qxBedAt, planterOf, stT, zqAt, dxAt, ZQ_H, DX_H, ZQ_EDGE, DX_EDGE, zqRoad, dxRoad, hkAt, EG, EG_YARD, brAt, BR, zbAt, ZB, bdAt, SG, SG_HALL, scAt, SC, FK, fkAt, gdAt } from "./terrain.js";

const FH = 3.6, WHITE = 0xfaf6ec, STONE = 0xbcb3a0, MAUVE = 0xd3aa9b;

export function makeBuildings({ scene, C, T, mats, shadow }) {
  const hAt = T.gridH, rnd = rng(5);
  let W = new Buf(), Gs = new Buf();
  const flush = () => { for (const [b, m] of [[W, mats.solid], [Gs, mats.glass]]) { if (!b.p.length) continue; const o = new THREE.Mesh(b.build(), m); o.castShadow = shadow; o.receiveShadow = shadow; scene.add(o); } W = new Buf(); Gs = new Buf(); };
  const UP = [0, 1, 0], DN = [0, -1, 0];
  // 給鳥用（map-birds.js）：每片平屋頂的範圍與高度；keep＝屋頂上有東西的圓圈 [x, z, 半徑]；keepLine＝女兒牆上有東西的牆面
  const roofs = [], keep = [], keepLine = [];
  const keepOff = (f, s0, s1, d0, d1, m = 0.8) => { const p = f.P((s0 + s1) / 2, 0, (d0 + d1) / 2); keep.push([p[0], p[2], Math.hypot(s1 - s0, d1 - d0) / 2 + m]); };
  const N3 =(n, s = 1) => [n[0] * s, 0, n[1] * s], U3 = (f, s = 1) => [f.u[0] * s, 0, f.u[1] * s];
  const ao = (p) => 0.74 + 0.26 * Math.min(1, Math.max(0, (p[1] - hAt(p[0], p[2])) / 2.6)); // 牆腳暗、往上變亮
  // 牆上一塊矩形
  const rect = (f, s0, s1, y0, y1, d, col, k = 1, B = W, sh = null) => {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    const v = [f.P(s0, y0, d), f.P(s1, y0, d), f.P(s1, y1, d), f.P(s0, y1, d)];
    B.quad(...v, N3(f.n), col, sh || v.map((p) => ao(p) * k));
  };
  // 上下緣是斜的牆面（m＝1 朝外、-1 朝內）
  const rect2 = (f, s0, s1, ya, yb, yc, yd, d, m, col) => W.quad(f.P(s0, ya, d), f.P(s1, yb, d), f.P(s1, yd, d), f.P(s0, yc, d), N3(f.n, m), col);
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
  function corridor(f, y0, y1, col, { blocks = 0, railTop = null, door = 0x7fa7a0, back = 0xe9dfcb, openNear = null, openAll = false, up = 0.05, low = 0.35, gaps = [] } = {}) { // low＝一樓矮牆高度、gaps＝一樓矮牆在樓梯口斷開的地方 [[s0, s1]]
    const fl = Math.max(1, Math.round((y1 - y0) / FH)), h = (y1 - y0) / fl, D = -1.9, n = Math.max(1, Math.round(f.L / 4.2)), bw = f.L / n, P = f.P;
    for (let i = 0; i < fl; i++) {
      const b = y0 + i * h, rail = i ? 1.15 : low, top = b + h - 0.3, segs = []; let at = 0;
      if (!i) for (const [p, q] of gaps) { if (p > at) segs.push([at, p]); at = q; }
      if (at < f.L) segs.push([at, f.L]);
      rect(f, 0, f.L, top, b + h, 0, col, 0.96);
      for (const [p, q] of segs) { rect(f, p, q, b - 0.02, b + rail, 0, col); W.quad(P(p, b + rail, 0), P(q, b + rail, 0), P(q, b + rail, -0.18), P(p, b + rail, -0.18), UP, !i && up > 0.1 ? 0xd2cec3 : railTop ?? col); }
      if (railTop !== null && i) box(f, 0, f.L, b + rail, b + rail + 0.12, -0.16, 0.06, railTop);
      W.quad(P(0, top, 0), P(f.L, top, 0), P(f.L, top, D), P(0, top, D), DN, back, [0.7, 0.7, 0.42, 0.42]);
      const fy = b + (i ? 0.05 : up); W.quad(P(0, fy, 0), P(f.L, fy, 0), P(f.L, fy, D), P(0, fy, D), UP, 0xcfc4b0, [0.8, 0.8, 0.55, 0.55]);
      for (const [s, m] of [[0, 1], [f.L, -1]]) if (!((i === 0 || openAll) && openNear && Math.hypot(P(s, 0, D / 2)[0] - openNear[0], P(s, 0, D / 2)[2] - openNear[1]) < 2.5)) W.quad(P(s, b, 0), P(s, top, 0), P(s, top, D), P(s, b, D), U3(f, m), back, [0.85, 0.75, 0.5, 0.55]);
      rect(f, 0, f.L, b, top, D, back, 1, W, [0.72, 0.72, 0.5, 0.5]);
      for (let k = 0; k < n; k++) {
        const s = k * bw; rect(f, s + 0.35, s + 1.3, b + 0.05, b + 2.4, D + 0.04, door, 0.72);
        rect(f, s + 1.7, s + bw - 0.4, b + 1.05, b + 2.5, D + 0.04, 0x8fb9c2, 1, Gs, [0.95, 0.95, 0.5, 0.5]);
        if (k) box(f, s - 0.2, s + 0.2, b + rail, top, -0.4, 0, col, 0.97);
      }
      if (blocks && i) for (let s = 1.6; s < f.L - 1; s += 3.2) box(f, s, s + 0.8, b + 0.25, b + 0.95, 0, 0.28, blocks);
    }
  }
  // 12/18 照片：自強、篤行樓朝復興坡那面是素面白磁磚牆，每層一條粉紅格子帶，下坡那頭每層開一個走廊口（f 的 L 端＝下坡）
  function endWall(f, y0, y1, col) {
    const fl = Math.round((y1 - y0) / FH), h = (y1 - y0) / fl, o0 = f.L - 1.8, o1 = f.L - 0.4;
    for (let i = 0; i < fl; i++) {
      const b = y0 + i * h, top = b + h - 0.45;
      rect(f, 0, o0, b, b + h, 0, col); rect(f, o1, f.L, b, b + h, 0, col); rect(f, o0, o1, top, b + h, 0, col); rect(f, o0, o1, b, b + (i ? 1.15 : 0.2), 0, i ? col : 0xd9d5ca);
      for (const [s, m] of [[o0, 1], [o1, -1]]) W.quad(f.P(s, b + (i ? 1.15 : 0), 0), f.P(s, top, 0), f.P(s, top, -0.35), f.P(s, b + (i ? 1.15 : 0), -0.35), U3(f, m), col, [0.85, 0.85, 0.6, 0.6]);
      for (let k = 0; k * 0.24 < f.L - 0.2; k++) for (const r of [0, 1]) if ((k + r) % 2) rect(f, k * 0.24, (k + 1) * 0.24, b + h - 0.42 + r * 0.16, b + h - 0.26 + r * 0.16, 0.015, 0xd6a39c);
    }
  }
  // 直柱立面：高窗之間一根根凸出的白色直柱（行政大樓、勤學樓）
  // tile＝窗上下的牆面畫橫向長條磚縫（勤學樓）；finW＝直柱半寬
  function fins(f, y0, y1, col, { bay = 2.2, fin = WHITE, proud = 0.5, base = 0.9, finW = 0.15, tile = null } = {}) {
    const fl = Math.max(1, Math.round((y1 - y0) / FH)), h = (y1 - y0) / fl, n = Math.max(1, Math.floor(f.L / bay)), bw = f.L / n;
    for (let i = 0; i < fl; i++) for (let k = 0; k < n; k++) cell(f, k * bw, (k + 1) * bw, y0 + i * h, y0 + (i + 1) * h, [k * bw + 0.4, (k + 1) * bw - 0.4, y0 + i * h + 0.75, y0 + (i + 1) * h - 0.45], col, { mull: 0, depth: 0.28, frameCol: col });
    if (tile) for (let i = 0; i < fl; i++) { const b = y0 + i * h; for (const [p, q] of [[b, b + 0.75], [b + h - 0.45, b + h]]) for (let y = p + 0.2; y < q - 0.05; y += 0.22) rect(f, 0, f.L, y, y + 0.035, 0.01, tile, 1); }
    for (let k = 0; k <= n; k++) { const s = Math.min(f.L - finW - 0.01, Math.max(finW + 0.01, k * bw)); box(f, s - finW, s + finW, y0 + base, y1 + 0.35, 0, proud, fin); }
  }
  // 12/19 使用者照片：勤學樓入口塔右邊那一翼——二、三樓是有欄杆的走廊，灰白直板從女兒牆下一路到一樓頂，只有最左和最右兩格落地；一樓中間是鐵格窗、低牆和綠色的門，最右邊走廊牆上有布告欄
  function qxWing(f, b, col) {
    const flip = Math.hypot(f.a[0] + 42.8, f.a[1] + 21.8) > 2, L = f.L, TL = 0x9c6d6f, y0 = b.floor, g = y0 - 0.6, h = (b.top - y0) / 3, yT = b.top - 0.75;
    const R = (p, q, a, c, d, k, m = 1) => rect(f, flip ? L - q : p, flip ? L - p : q, a, c, d, k, m), B = (p, q, a, c, d0, d1, k) => box(f, flip ? L - q : p, flip ? L - p : q, a, c, d0, d1, k);
    const tile = (p, q, a, c, d) => { for (let y = a + 0.2; y < c - 0.05; y += 0.22) R(p, q, y, y + 0.035, d + 0.01, TL); };
    for (let i = 0; i < 3; i++) {
      const y = y0 + i * h; R(0, L, y, y + h, -1.5, 0xe4e1d8, 0.82); B(0, L, y - 0.18, y, -1.5, -0.02, 0xb9b4a8);
      if (i) { B(0, L, y - 0.3, y + 0.42, -0.16, 0, col); tile(0, L, y - 0.3, y + 0.42, 0); for (let s = 0.1; s < L; s += 0.24) R(s, s + 0.04, y + 0.42, y + 1.05, -0.08, 0x6b4a33); B(0, L, y + 1.05, y + 1.12, -0.12, -0.04, 0x8a5f3e); }
      for (const [p, q] of i ? [[0.3, 1.7], [2.5, 5.8], [6.6, 9.5], [10, 12.7]] : [[0.3, 1.7]]) { R(p, q, y + 0.95, y + 2.55, -1.46, 0x4f6a72, 0.9); for (let s = p; s <= q + 0.01; s += (q - p) / Math.round((q - p) / 0.8)) R(s - 0.03, s + 0.03, y + 0.95, y + 2.55, -1.44, 0xd8d5cc); }
    }
    B(0, L, yT, b.top, -1.5, 0, col); tile(0, L, yT, b.top, 0);
    for (const [p, q] of [[1.85, 2.2], [6, 6.3], [L - 0.45, L]]) { B(p, q, g, yT, -1.5, 0.08, col); tile(p, q, g, yT, 0.08); }
    // 一樓中段：低牆、鐵格窗、綠色的門
    B(2.2, 8.5, g, y0 + 0.9, -0.2, 0.07, col); tile(2.2, 8.5, g, y0 + 0.9, 0.07); B(2.2, 9.7, y0 + 2.75, y0 + h - 0.3, -0.2, 0, col); R(8.5, 9.7, g, y0 + 2.75, -0.1, 0xe0ddd3);
    for (const [p, q] of [[2.2, 6], [6.3, 8.5]]) { R(p, q, y0 + 0.9, y0 + 2.75, -0.18, 0x4a6067, 0.9); for (let s = p + 0.1; s < q; s += 0.2) R(s, s + 0.045, y0 + 0.9, y0 + 2.75, -0.04, 0xc9ad74); for (const y of [0.92, 1.5, 2.1, 2.68]) R(p, q, y0 + y, y0 + y + 0.06, -0.03, 0xc9ad74); }
    R(8.75, 9.5, y0, y0 + 2.2, -0.06, 0x5f8468); B(9.35, 9.4, y0 + 0.95, y0 + 1.15, -0.06, 0, 0xd8d5cc);
    // 最右邊一格：布告欄
    R(10.5, 12.1, y0 + 0.85, y0 + 2.15, -1.44, 0x2f6b50); for (const [s, y, k] of [[10.65, 1.5, 0xf2efe4], [11, 1.1, 0xf0d25a], [11.4, 1.45, 0xf2efe4], [11.75, 1.05, 0xe58f7a]]) R(s, s + 0.26, y0 + y, y0 + y + 0.4, -1.42, k);
    for (const s of [0.3, 0.95, 1.6, 9.62, 10.3, 10.95, 11.6, 12.3]) B(s - 0.12, s + 0.12, g, yT + 0.1, 0, 0.55, 0xd9d6cf);
    for (const s of [2.35, 2.98, 3.62, 4.25, 4.9, 5.55, 6.42, 7.05, 7.7, 8.35, 9]) B(s - 0.12, s + 0.12, y0 + h - 0.4, yT + 0.1, 0, 0.55, 0xd9d6cf);
  }
  const flat = (ring, y, col, k = 1, n = UP) => THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []).forEach((t) => W.tri(...t.map((i) => [ring[i][0], y, ring[i][1]]), n, col, [k, k, k]));
  // 屋頂：女兒牆有厚度，牆內側地面有一圈暗部，再放幾個水塔、冷氣
  function roof(ring, y, col, { para = 0.9, cap = WHITE, stuff = 4, perch = true, open = true } = {}) {
    const a = inset(ring, 0.32), b = inset(ring, 1.5);
    if (perch) roofs.push({ ring, inner: b, y, para, open });
    ring.forEach((p, i) => {
      const j = (i + 1) % ring.length, q = ring[j], f = frame(p, q);
      rect(f, 0, f.L, y, y + para, 0, cap);
      W.quad([p[0], y + para, p[1]], [q[0], y + para, q[1]], [a[j][0], y + para, a[j][1]], [a[i][0], y + para, a[i][1]], UP, cap);
      W.quad([a[i][0], y + para, a[i][1]], [a[j][0], y + para, a[j][1]], [a[j][0], y, a[j][1]], [a[i][0], y, a[i][1]], N3(f.n, -1), cap, [0.95, 0.95, 0.66, 0.66]);
      W.quad([a[i][0], y + 0.02, a[i][1]], [a[j][0], y + 0.02, a[j][1]], [b[j][0], y + 0.02, b[j][1]], [b[i][0], y + 0.02, b[i][1]], UP, col, [0.7, 0.7, 1, 1]);
    });
    flat(b, y + 0.02, col);
    const f = ring.map((p, i) => frame(p, ring[(i + 1) % ring.length])).sort((p, q) => q.L - p.L)[0];
    for (let i = 0; i < stuff; i++) { const s = f.L * (0.12 + (0.76 * (i + rnd() * 0.5)) / stuff), d = -2.6 - rnd() * 2.2, p = f.P(s, 0, d); if (!inPoly(p[0], p[2], b)) continue; keep.push([p[0], p[2], 1.3]); if (i % 3 === 1) { W.geo(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 14), 0xd9dde0, M4(p[0], y + 1.15, p[2])); box(f, s - 0.6, s + 0.6, y, y + 0.4, d - 0.6, d + 0.6, 0xb8b2a6); } else box(f, s - 0.6, s + 0.6, y, y + 0.85, d - 0.4, d + 0.4, 0xe4e2db); }
  }
  // 太陽能板（12/12 學校介紹影片）：沿最長那面牆排成一列列、往外微傾；只鋪在 inner（屋頂內圈）裡、out（例如草坪）以外
  const solar = (ring, y, { from = 1.6, to = Infinity, pitch = 2.3, len = 2.2, tilt = 0.3, ends = 0, skip = null } = {}) => {
    const f = ring.map((p, i) => frame(p, ring[(i + 1) % ring.length])).sort((p, q) => q.L - p.L)[0], inner = inset(ring, from), out = to < Infinity ? inset(ring, to) : null;
    const g = new THREE.BoxGeometry(len - 0.15, 0.07, Math.min(1.25, pitch - 0.08)).rotateX(-tilt), ry = -Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]), D = Math.max(...ring.map((p) => -((p[0] - f.a[0]) * f.n[0] + (p[1] - f.a[1]) * f.n[1])));
    const ux = (f.b[0] - f.a[0]) / f.L, uz = (f.b[1] - f.a[1]) / f.L, pr = ring.map((p) => (p[0] - f.a[0]) * ux + (p[1] - f.a[1]) * uz), S0 = Math.min(...pr), S1 = Math.max(...pr); // 整棟在牆方向上的範圍（L 形、T 形的翼也鋪得到）
    for (let d = -from - 0.8; d > -D; d -= pitch) for (let s = S0 + ends; s + len <= S1 - ends + 0.01; s += len) { const p = f.P(s + len / 2, 0, d), cs = [[s + 0.1, d - pitch / 2 + 0.1], [s + len - 0.1, d - pitch / 2 + 0.1], [s + 0.1, d + pitch / 2 - 0.1], [s + len - 0.1, d + pitch / 2 - 0.1]].map(([a, e]) => f.P(a, 0, e)); if (!inPoly(p[0], p[2], inner) || (skip && cs.some((c) => skip(c[0], c[2]))) || (out && inPoly(p[0], p[2], out))) continue; /* 12/15 板子任一角壓到入口塔就不鋪 */ W.geo(g, 0x2c4166, M4(p[0], y + 0.55, p[2], 0, ry, 0)); box(f, s + len / 2 - 0.05, s + len / 2 + 0.05, y, y + 0.5, d - 0.4, d + 0.4, 0x9aa0a6); }
  };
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

  const nearest = (ring, x, z) => edges(ring).sort((p, q) => Math.hypot((p.a[0] + p.b[0]) / 2 - x, (p.a[1] + p.b[1]) / 2 - z) - Math.hypot((q.a[0] + q.b[0]) / 2 - x, (q.a[1] + q.b[1]) / 2 - z))[0]; // 中點離 (x,z) 最近的那面牆
  /* ---------- 各棟的特徵（2026-12-12，照片「1211校園地圖照片JPG」） ---------- */
  const EXTRA = {
    // 莊敬樓：朝操場那一面罩著深灰格柵，夾藍色直條與綠、黃色塊，上緣有金字
    莊敬樓(b, ring) {
      const f = nearest(ring, 36, 42.4), DK = 0x6d6e72, fl = 3, h = (b.top - b.floor) / fl, n = Math.round(f.L / 1.3), bw = f.L / n;
      box(f, -0.2, f.L + 0.2, b.top - 0.2, b.top + 1.1, 0, 1.15, 0x55565a); keepLine.push(f);
      for (let k = 0; k <= n; k++) { const s = Math.min(f.L - 0.08, Math.max(0.08, k * bw)); box(f, s - 0.08, s + 0.08, b.floor + 2.6, b.top - 0.2, 0.75, 1.05, k % 8 === 3 ? 0x4b86c6 : DK); }
      for (let i = 0; i < fl; i++) for (const y of [2.75, 3.05, 3.35]) box(f, 0, f.L, b.floor + i * h + y, b.floor + i * h + y + 0.14, 0.7, 0.95, DK);
      for (let k = 0; k < n; k++) { const c = { 5: 0x4fae8e, 6: 0x4fae8e, 15: 0xe6c94f, 16: 0xe6c94f, 25: 0xdb8d86, 26: 0xdb8d86, 33: 0x4fae8e, 34: 0xe6c94f }[k]; if (c) for (const i of [0, 2]) box(f, k * bw + 0.1, (k + 1) * bw - 0.1, b.floor + i * h + 2.7, b.floor + i * h + 3.6, 0.8, 1.08, c); }
      sign("莊　敬　樓", f, f.L / 2, b.top + 0.45, 1, { d: 1.2, color: "#e0b04a" });
    },
    // 勤學樓：入口塔貼米黃與磚紅的小方塊，像融化的像素畫；直書樓名、深色雨庇
    勤學樓(b, ring) {
      const e = nearest(ring, -35.7, -22.8), t = offset(e, 1.1, 0, e.L), L = t.L, y0 = b.floor, yT = b.top + 1.6, RD = 0xa9695f, CR = 0xf0dfb4, GY = 0x9b978f, at = (s) => L - s; // 面對牆時的左邊＝s 大的那一端
      box(e, 0, L, y0 - 1.5, yT, -5, 1.08, 0xc08d82); keepOff(e, 0, L, -5, 1.08); rect(t, 0, L, y0 - 1, yT, 0.02, RD);
      const nx = 24, ny = 30, w = (L - 0.9) / nx, h = (yT - 0.5 - y0) / ny, r = rng(23), line = [[0, 0.42], [0.12, 0.3], [0.3, 0.12], [0.45, 0.1], [0.55, 0.34], [0.68, 0.45], [0.8, 0.6], [0.9, 0.72], [1, 0.86]];
      const lim = (c) => { for (let i = 1; i < line.length; i++) if (c <= line[i][0]) { const [p, q] = [line[i - 1], line[i]]; return p[1] + ((q[1] - p[1]) * (c - p[0])) / (q[0] - p[0]); } return 1; };
      for (let j = 0; j < ny; j++) { let from = -1; for (let i = 0; i <= nx; i++) { const on = i < nx && ((j / ny > lim((i + 0.5) / nx)) !== (r() < 0.055)); if (on && from < 0) from = i; if (!on && from >= 0) { rect(t, at(0.45 + i * w), at(0.45 + from * w), y0 + j * h, y0 + (j + 1) * h, 0.04, CR); from = -1; } } }
      for (const s of [0, L - 0.45]) box(t, s, s + 0.45, y0 - 1, yT, -0.2, 0.3, GY); box(t, 0, L, yT - 0.5, yT, -0.2, 0.3, GY);
      rect(t, at(6.6), at(3), y0, y0 + 2.9, 0.07, 0x57636a, 0.8); for (const s of [3, 6.4]) box(t, at(s + 0.2), at(s), y0, y0 + 3, 0, 0.35, GY);
      box(t, at(7.6), at(1.6), y0 + 3, y0 + 3.45, 0, 2.6, 0x6f6c69);
      sign("勤學樓", t, at(1.6), yT - 3.4, 1.15, { vertical: true, color: "#5a4a44", d: 0.1 });
      { // 12/12 學校介紹影片：屋頂中間鋪一整片連續的太陽能板，兩端各一間白色樓梯間不鋪
        const g = edges(ring).sort((p, q) => q.L - p.L)[0];
        for (const [s0, s1] of [[0.4, 3.8], [g.L - 3.8, g.L - 0.4]]) { box(g, s0, s1, b.top, b.top + 2.3, -1.4, -6.2, 0xf1efe9); keepOff(g, s0, s1, -6.2, -1.4); }
        const tw = [e.P(-0.6, 0, -5.6), e.P(L + 0.6, 0, -5.6), e.P(L + 0.6, 0, 1.6), e.P(-0.6, 0, 1.6)].map((p) => [p[0], p[2]]); // 入口塔（比屋頂高）
        // 12/15 使用者空拍照片：光電板鋪在主棟西半段和西翼，東半段只有中間一條；東翼、東端是素面屋頂
        const east = (x, z) => { if ((x + 60.3) * 0.974 + (z + 19.2) * 0.227 <= 21.5) return false; const s = (x + 54.9) * 0.887 + (z + 27.6) * 0.462, n = -(x + 54.9) * 0.462 + (z + 27.6) * 0.887; return !(n > 3.4 && n < 6.6 && s < 35); }; // 東半段只留主棟中間一條
        solar(ring, b.top + 0.02, { from: 1.4, pitch: 1.3, len: 1.9, tilt: 0.06, ends: 4.2, skip: (x, z) => inPoly(x, z, tw) || east(x, z) });
      }
      // 塔的側面（面對大門的右手邊）：兩排直長窗，兩旁夾混凝土直柱
      const p = e.P(0, 0, -4), q = e.P(0, 0, 1.08), g0 = frame([p[0], p[2]], [q[0], q[2]]), g1 = g0.n[0] * e.u[0] + g0.n[1] * e.u[1] < 0 ? g0 : frame([q[0], q[2]], [p[0], p[2]]);
      const w2 = nearest(ring, -41.6, -23.4); // 後面那一排在樓身原本的側牆上（跟塔差一點角度）
      for (const [g, c] of [[g1, g1 === g0 ? 4.1 : g1.L - 4.1], [w2, w2.L / 2]]) {
        for (let i = 0; i < 3; i++) { const y = y0 + i * FH + 0.9; glass(g, c - 0.42, c + 0.42, y, y + 2.1, 0.06, 0x6d8f98); for (const m of [0.7, 1.4]) rect(g, c - 0.42, c + 0.42, y + m, y + m + 0.06, 0.08, 0x5f6468); }
        for (const s of [-0.6, 0.6]) box(g, c + s - 0.13, c + s + 0.13, y0 + 0.2, b.top + 0.6, 0, 0.36, 0xd5d1c8);
      }
    },
    // 女生宿舍：屋頂一大片綠色遮陽網架，旁邊一個圓形水塔（12/12 學校介紹影片）
    女生宿舍(b, ring) {
      const f = edges(ring).sort((p, q) => q.L - p.L)[0], y = b.top, D = Math.max(...ring.map((p) => -((p[0] - f.a[0]) * f.n[0] + (p[1] - f.a[1]) * f.n[1]))), s0 = f.L * 0.18, s1 = f.L * 0.82, d0 = -2.2, H = 3.2, NET = 0x4f9c5c, inn = inset(ring, 1.5); let d1 = -(D - 2.2); const ok = (d) => [s0, (s0 + s1) / 2, s1].every((s) => { const p = f.P(s, 0, d); return inPoly(p[0], p[2], inn); }); while (d1 < d0 - 3 && !ok(d1)) d1 += 0.5; // 網架不能超出屋頂
      for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / 5) for (const d of [d0, d1]) box(f, s - 0.1, s + 0.1, y, y + H, d - 0.1, d + 0.1, 0xd4d6d0); // 柱子
      for (const d of [d0, d1]) box(f, s0 - 0.1, s1 + 0.1, y + H - 0.15, y + H, d - 0.1, d + 0.1, 0xd4d6d0);
      const c = [f.P(s0, y + H + 0.02, d0), f.P(s1, y + H + 0.02, d0), f.P(s1, y + H + 0.02, d1), f.P(s0, y + H + 0.02, d1)];
      W.quad(c[0], c[1], c[2], c[3], UP, NET, [0.95, 1.05, 0.9, 1]); W.quad(c[3], c[2], c[1], c[0], DN, 0x3f7f4a);
      for (let s = s0; s < s1; s += 1.6) box(f, s, s + 0.06, y + H, y + H + 0.05, d1, d0, 0x6fbb79); // 網面的格線
      const p = f.P(f.L * 0.09, 0, (d0 + d1) / 2); W.geo(new THREE.CylinderGeometry(1.3, 1.3, 1.8, 18), 0xd9dcdc, M4(p[0], y + 0.9, p[2])); W.geo(new THREE.CylinderGeometry(1.35, 1.35, 0.12, 18), 0xbfc3c3, M4(p[0], y + 1.85, p[2]));
      keepOff(f, s0, s1, d1, d0);
    },
    // 敬業樓連通道：靠復興大樓那一端是露天樓梯，一折一折的斜欄杆
    敬業樓(b, ring) {
      const f = nearest(ring, 93.6, -55.7), CO = 0xe9d9a6, far = Math.hypot(f.a[0] - 89.8, f.a[1] + 48.5) > 2, S = (s) => (far ? f.L - s : s), bx = (p, q, ...r) => box(f, Math.min(S(p), S(q)), Math.max(S(p), S(q)), ...r);
      for (const s of [0.1, 2.9, 5.7]) bx(s, s + 0.45, b.floor, b.top + 0.6, -0.3, 0.45, CO);
      for (let i = 0; i < 4; i++) { const y = b.floor + i * FH, up = (s, dy) => f.P(S(s), y + dy, 0.4); W.quad(up(0.5, 0.1), up(5.7, 2.3), up(5.7, 3.5), up(0.5, 1.3), N3(f.n), CO, [0.85, 0.95, 1, 0.95]); W.quad(up(0.5, 1.3), up(5.7, 3.5), f.P(S(5.7), y + 3.5, 0.15), f.P(S(0.5), y + 1.3, 0.15), UP, 0xfaf0cf); }
      bx(0, 6.2, b.top + 0.4, b.top + 0.9, -2.5, 0.5, CO); keepOff(f, Math.min(S(0), S(6.2)), Math.max(S(0), S(6.2)), -2.5, 0.5);
    },
  };

  /* ================= 一般校舍 ================= */
  const STY = {
    實踐樓: { wall: 0xe9e3d6, kind: "corridor", o: { railTop: 0xe9a79b } }, 敬業樓: { wall: 0xf0dfae, kind: "corridor", o: { door: 0xb07a5a, low: 0.08 } }, 樂群樓: { wall: 0xece5d4 }, 男生宿舍: { wall: 0xf3e6d3 }, 女生宿舍: { wall: 0xf0ede4 },
    // 12/12 照片：磚紫色長條磚、整排從地面直通屋頂的灰白水泥直板
    勤學樓: { wall: 0xb88584, kind: "fins", o: { bay: 1.8, fin: 0xd9d6cf, base: -0.2, finW: 0.24, proud: 0.62, tile: 0x9c6d6f } }, 篤行樓: { wall: 0xf2eadb, kind: "corridor", o: { railTop: 0x7cb9a8, low: 0.2, up: 0.2, door: 0x35b3c2 } }, 自強樓: { wall: 0xf6f0e8, kind: "corridor", o: { railTop: 0x7cb9a8, low: 0.2, up: 0.2, door: 0x35b3c2 } }, /* 12/18 影片 IMG_7421：一樓走廊沒有矮牆，只比外面水泥地高一小階（up）；藍綠色教室門 */ 科學館: { wall: 0xe6e3da, kind: "fins", o: { fin: 0xf4f1e8, bay: 2.8 } }, 莊敬樓: { wall: 0xd9d3c6 },
  };
  const ROOF = [0xd9cdb6, 0xcfd3c0, 0xdcc8b2, 0xc9d2d0];
  C.buildings.forEach((b, i) => {
    const s = STY[b.name]; if (!s) return;
    const ring = orient(b.poly);
    const gapsOf = (f) => T.stairs.filter((q) => q.front === b.name).map((q) => [(q.b[0] - f.a[0]) * f.u[0] + (q.b[1] - f.a[1]) * f.u[1], (q.b[0] - f.a[0]) * f.n[0] + (q.b[1] - f.a[1]) * f.n[1], q.w / 2]).filter(([c, d]) => Math.abs(d) < 0.3 && c > 0 && c < f.L).map(([c, , h]) => [c - h, c + h]).sort((p, q) => p[0] - q[0]); // 門前小樓梯的位置
    edges(ring).forEach((f) => { plinth(f, b.floor, b.name === "敬業樓" ? 0xdcc890 : STONE); if (b.name === "男生宿舍" && Math.hypot((f.a[0] + f.b[0]) / 2 - laneAt(13, 0)[0], (f.a[1] + f.b[1]) / 2 - laneAt(13, 0)[1]) < 1) rect(f, 0, f.L, b.floor, b.top, 0, 0xd6d3cb); /* 12/16 照片：靠通道那面是素面牆 */ else if (b.name === "勤學樓" && Math.hypot((f.a[0] + f.b[0]) / 2 + 41.6, (f.a[1] + f.b[1]) / 2 + 23.4) < 0.5) rect(f, 0, f.L, b.floor, b.top, 0, s.wall); else if (b.name === "勤學樓" && Math.hypot((f.a[0] + f.b[0]) / 2 + 48.85, (f.a[1] + f.b[1]) / 2 + 24.7) < 0.8) qxWing(f, b, s.wall); else if (b.name === "勤學樓" && Math.hypot((f.a[0] + f.b[0]) / 2 + 24.05, (f.a[1] + f.b[1]) / 2 + 5.45) < 0.8) { corridor(f, b.floor, b.floor + FH, s.wall, { railTop: 0xd9d6cf, openNear: QX_CORRIDOR_END }); fins(f, b.floor + FH, b.top, s.wall, s.o); } /* 12/14 影片：勤學樓東翼一樓是走廊，南口接風雨走廊 */ else if ((b.name === "自強樓" || b.name === "篤行樓") && f.n[0] > 0.8 && f.L > 9) { endWall(f, b.floor, b.top, s.wall); sign(b.name.split("").reverse().join("　"), f, 3.4, b.top - 0.95, 0.62, { color: "#6d5140", d: 0.06 }); } else if (s.kind && f.L > ({ 敬業樓: 14, 勤學樓: 6 }[b.name] || 18) && !(s.kind === "corridor" && f.n[1] < 0 && (b.name === "篤行樓" || b.name === "自強樓"))) { const st = T.stairs.find((q) => q.corridor && q.entry === b.name); (s.kind === "corridor" ? corridor : fins)(f, b.floor, b.top, s.wall, { ...s.o, openNear: st ? st.b : null, openAll: !!st, gaps: gapsOf(f) }); } else windows(f, b.floor, b.top, s.wall); }); // 12/18 照片與影片：篤行、自強只有下坡那一側（南）有走廊
    roof(ring, b.top, ROOF[i % ROOF.length], { cap: s.wall, stuff: b.name === "勤學樓" || b.name === "女生宿舍" ? 0 : Math.min(6, 2 + Math.round(b.poly.length / 4)) });
    if (EXTRA[b.name]) EXTRA[b.name](b, ring);
    flush();
  });
  const B = (n) => C.buildings.find((b) => b.name === n);

  /* ================= 藝術大樓（照片「藝術大樓正面」）：南邊 7 層教學區＋四座凹弧塔頂，北邊 4 層裙樓＋斜曲面劇場 ================= */
  {
    const b = B("藝術大樓"), r0 = b.poly, ix = (x, z) => r0.findIndex((p) => p[0] === x && p[1] === z), i0 = ix(60.2, 62.2), i1 = ix(91.1, 67.7), CC = 0xe2dfd8, GR = 0xa9bf7a;
    const north = orient(r0.slice(i0, i1 + 1)), south = orient([...r0.slice(i1, -1), ...r0.slice(0, i0 + 1)]), yP = b.floor + FH * 4, yR = b.top;
    const shared = (f) => [f.a, f.b].every((p) => [r0[i0], r0[i1]].some((q) => q[0] === p[0] && q[1] === p[1]));
    edges(north).forEach((f) => { if (shared(f)) return; plinth(f, b.floor); windows(f, b.floor, yP - FH, CC, { bay: 4 }); windows(f, yP - FH, yP, CC, { bay: 5, ww: 3.4, sill: 0.6, head: 0.6, mull: 3 }); });
    roof(north, yP, GR, { cap: CC, stuff: 0, open: false });   // 屋頂中間有劇場、塔：鳥只停邊緣
    edges(south).forEach((f) => {
      if (shared(f)) { windows(f, yP, yR, CC); return; }
      plinth(f, b.floor);
      if (f.L < 14) return windows(f, b.floor, yR, CC);
      corridor(f, b.floor, yR, CC, { railTop: 0x9db56b, back: 0xcfcac0 }); // 每層走廊外緣種了草
      for (let s = 4.4; s < f.L - 2; s += 8.4) box(f, s, s + 1.7, b.floor + FH, yR - 0.4, 0.05, 0.4, 0x94857b); // 棕色百葉
    });
    // 12/12 學校介紹影片：屋頂是灰色底，中間幾塊草坪（用走道隔開），草坪四周一排排太陽能板
    roof(south, yR, 0xbdb9b0, { cap: CC, stuff: 0, open: false });
    { const lawn = inset(south, 5.2), g0 = edges(south).sort((p, q) => q.L - p.L)[0]; flat(lawn, yR + 0.08, GR); for (let s = 12; s < g0.L - 6; s += 13) for (let d = -0.5; d > -40; d -= 1) { const p = g0.P(s, 0, d - 0.5); if (inPoly(p[0], p[2], lawn)) box(g0, s - 0.6, s + 0.6, yR + 0.02, yR + 0.13, d - 1, d, 0xbdb9b0); } /* 草坪之間的走道 */ solar(south, yR + 0.02, { from: 1.6, to: 4.6 }); }
    // 塔：四方塔身，塔頂上緣平、下緣往下凹
    const tower = (f, s0, w, deep, y0, yT, text) => {
      box(f, s0, s0 + w, y0, yT, -deep, 0.9, 0xefece5); keepOff(f, s0 - 1.1, s0 + w + 1.1, -deep - 0.9, 1.9); const N = 10, top = yT + 2.6, y = (t) => yT + 0.15 + 2.1 * (2 * t - 1) ** 2, P = (t, d, v) => f.P(s0 - 1.1 + (w + 2.2) * t, v, d), D = [1.9, -deep - 0.9];
      for (let i = 0; i < N; i++) { const a = i / N, c = (i + 1) / N; for (const [d, m] of [[D[0], 1], [D[1], -1]]) W.quad(P(a, d, y(a)), P(c, d, y(c)), P(c, d, top), P(a, d, top), N3(f.n, m), 0xd2cec5); W.quad(P(a, D[0], y(a)), P(c, D[0], y(c)), P(c, D[1], y(c)), P(a, D[1], y(a)), DN, 0xbdb8ae, [0.72, 0.72, 0.6, 0.6]); }
      W.quad(P(0, D[0], top), P(1, D[0], top), P(1, D[1], top), P(0, D[1], top), UP, 0xd9d5cc); for (const [t, m] of [[0, -1], [1, 1]]) W.quad(P(t, D[0], y(t)), P(t, D[1], y(t)), P(t, D[1], top), P(t, D[0], top), U3(f, m), 0xd2cec5);
      for (let v = Math.max(y0 + 1, b.floor + FH * 3); v < yT - 2; v += FH) { glass(f, s0 + 0.7, s0 + 1.9, v + 0.9, v + 2.5, 0.93, 0x86a7ad); for (const s of [0.6, 1.85]) rect(f, s0 + s, s0 + s + 0.12, v + 0.8, v + 2.6, 0.95, WHITE); }
      if (text) sign(text, offset(f, 0.9, s0, s0 + w), w * 0.52, yT - 4.6, 1.5, { vertical: true, color: "#6d4b43" });
    };
    const west = frame([54.3, 80.3], [60.2, 62.2]), s0 = west.L - 9;
    tower(west, s0, 8, 7, b.floor - 1, yR + 4, "藝術大樓");
    for (let i = 3; i < 7; i++) { const p = west.P(s0 + 8.1, 0, -1.2), y = b.floor + i * FH; W.geo(new THREE.CylinderGeometry(2, 1.8, 1.1, 18), 0xc9c4ba, M4(p[0], y + 0.5, p[2])); W.geo(new THREE.CylinderGeometry(1.8, 1.8, 0.1, 14), GR, M4(p[0], y + 1.1, p[2])); } // 半圓陽台
    tower(offset(west, -12), s0 + 2, 7, 6, yR - 1, yR + 3.2); tower(offset(west, -23), s0 + 2, 6, 5, yR - 1, yR + 2);
    tower(frame([50.1, 98.2], [53.3, 87.5]), 1.5, 7, 6, b.floor - 1, yR + 3);
    // 劇場：屋頂從北邊高處一路斜下來，側面一條凹弧，弧線上方是六角形紋路
    const e = frame([56.9, 61.1], [65.1, 32.4]), a = 2, c = e.L - 2, d0 = -2.2, d1 = -20, hi = yP + 11.5, lo = yP + 3.4, up = (t) => lo + (hi - lo) * t, cv = (t) => up(t) - 4 * 3 * t * (1 - t) - 0.5, X = (t) => a + (c - a) * t, M = 16;
    for (let i = 0; i < M; i++) { const t0 = i / M, t1 = (i + 1) / M; for (const [d, m] of [[d0, 1], [d1, -1]]) { rect2(e, X(t0), X(t1), yP, yP, cv(t0), cv(t1), d, m, 0xdcd9d1); rect2(e, X(t0), X(t1), cv(t0), cv(t1), up(t0), up(t1), d + m * 0.35, m, 0xbcb8af); } W.quad(e.P(X(t0), cv(t0), d0), e.P(X(t1), cv(t1), d0), e.P(X(t1), cv(t1), d0 + 0.35), e.P(X(t0), cv(t0), d0 + 0.35), DN, 0x9d988f); }
    W.quad(e.P(a, lo, d0 + 0.35), e.P(c, hi, d0 + 0.35), e.P(c, hi, d1 - 0.35), e.P(a, lo, d1 - 0.35), UP, 0xd0ccc3); box(e, a - 0.1, a, yP, lo, d1, d0, 0xdcd9d1); W.quad(e.P(c, yP, d0), e.P(c, yP, d1), e.P(c, hi, d1), e.P(c, hi, d0), U3(e), 0xdcd9d1, [0.8, 0.8, 1, 1]);
    const R = 0.85; for (let i = 1; i < 18; i++) for (let j = 0; j < 12; j++) { const s = a + i * R * 1.5, y = lo - 1 + j * R * 1.732 + (i % 2) * R * 0.866, t = (s - a) / (c - a); if (t > 0.97 || y > up(t - 0.03) - 0.75 || y < cv(t) + 0.75) continue; for (let k = 0; k < 6; k++) { const q = (n, r) => e.P(s + Math.cos(n * 1.0472) * r, y + Math.sin(n * 1.0472) * r, d0 + 0.37); W.quad(q(k, R), q(k + 1, R), q(k + 1, R - 0.09), q(k, R - 0.09), N3(e.n), 0x97928a); } }
    flush();
  }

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
    roof(ring, top, 0xcfd0c4, { para: 0.75, stuff: 6 });
    // 正面（朝校門石板廣場）：招牌、入口、白色雨庇、毛石擋土牆與花台
    const f = edges(ring).sort((p, q) => q.n[1] - p.n[1] || 0).filter((e) => e.L > 30)[0];
    const st = T.stairs.find((s) => s.name === "圖書館入口"), sOf = (x, z) => (x - f.a[0]) * f.u[0] + (z - f.a[1]) * f.u[1], sc = sOf(st.b[0], st.b[1]);
    sign("圖書館", f, sc, mid + 0.85, 1.05);
    box(f, sc - 3.4, sc + 3.4, lo + 3.0, lo + 3.3, -2.8, 1.6, WHITE); rect(f, sc - 2.4, sc + 2.4, lo, lo + 2.9, -2.74, 0x5d8f96, 1, Gs, [1.2, 1.2, 0.5, 0.5]); for (const s of [-1.2, 0, 1.2]) box(f, sc + s - 0.06, sc + s + 0.06, lo, lo + 2.9, -2.74, -2.66, WHITE);
    { // 騎樓地板：側門那一格挖低到側門樓梯頂的高度（12/14 側門改 3 階）
      const q = T.stairs.find((s) => s.name === "圖書館側門"), e = edges(ring).sort((p, r) => r.n[0] - p.n[0])[0], s = (q.b[0] - e.a[0]) * e.u[0] + (q.b[1] - e.a[1]) * e.u[1], yD = q.hb;
      const i = ring.findIndex((p) => Math.hypot(p[0] - e.a[0], p[1] - e.a[1]) < 0.01), pt = (a, d) => { const p = e.P(a, 0, d); return [p[0], p[2]]; };
      const fl = i < 0 ? ring : [...ring.slice(0, i + 1), pt(s - 1.75, 0), pt(s - 1.75, -2.75), pt(s + 1.75, -2.75), pt(s + 1.75, 0), ...ring.slice(i + 1)];
      flat(fl, lo + 0.03, 0xd9d2c4, 0.9);
      if (i >= 0) { box(e, s - 1.85, s - 1.75, yD - 0.3, lo + 0.03, -2.75, 0, 0xcac2b2); box(e, s + 1.75, s + 1.85, yD - 0.3, lo + 0.03, -2.75, 0, 0xcac2b2); }
    }
    // 12/14 影片 IMG_7089：第二段樓梯左右是跟平台同高、可以走的走道（原本的毛石花台拿掉）
    { const q = T.stairs.find((s) => s.name === "圖書館側門"), e = edges(ring).sort((p, r) => r.n[0] - p.n[0])[0], s = (q.b[0] - e.a[0]) * e.u[0] + (q.b[1] - e.a[1]) * e.u[1], yD = q.hb; rect(e, s - 1.75, s + 1.75, yD - 0.2, mid, -2.66, 0xc79c8e, 1); rect(e, s - 0.9, s + 0.9, yD, yD + 2.5, -2.6, 0x57636a, 0.9); for (const k of [-1, 0.86]) box(e, s + k, s + k + 0.14, yD, yD + 2.6, -2.66, -2.54, WHITE); /* 門後補一塊牆蓋住那格窗戶，門才不會跟玻璃疊在一起 */ box(e, s - 1.6, s + 1.6, yD - 1.4, yD, -2.8, 0.2, 0xcac2b2); } // 側門門檻跟著樓梯頂
    makeBuildings.libFront = { f, sc, lo }; flush();
  }

  // 12/18 彩虹樓梯兩旁的階梯式花台：terrace＝一格一格畫平的土面，相鄰格子高低不同就補一片立面；stepWall＝沿一條邊、牆頂跟著每層的高度，每層中間一盞小燈
  const terrace = (P, yf, colf, c = 0.3) => {
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / c), nz = Math.ceil((Math.max(...zs) - z0) / c), H = (i, k) => { const x = x0 + (i + 0.5) * c, z = z0 + (k + 0.5) * c; return inPoly(x, z, P) ? yf(x, z) : null; };
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { const y = H(i, k); if (y === null) continue; const xa = x0 + i * c, za = z0 + k * c, xb = xa + c, zb = za + c; W.quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], UP, colf(xa + c / 2, za + c / 2));
      for (const [di, dk, a, b, n] of [[1, 0, [xb, za], [xb, zb], [1, 0, 0]], [-1, 0, [xa, za], [xa, zb], [-1, 0, 0]], [0, 1, [xa, zb], [xb, zb], [0, 0, 1]], [0, -1, [xa, za], [xb, za], [0, 0, -1]]]) { const q = H(i + di, k + dk); if (q !== null && q < y - 0.05) W.quad([a[0], q, a[1]], [b[0], q, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], n, 0xc9c6bc); } }
  };
  const stepWall = (A, B, lo, topf, w = 0.36) => {
    const f = frame(A, B), n = Math.max(1, Math.round(f.L / 0.25)); let run = null;
    const lamp = (s0, s1, y) => { const s = (s0 + s1) / 2; for (const d of [-w / 2 - 0.02, w / 2 + 0.02]) { box(f, s - 0.14, s + 0.14, y - 0.42, y - 0.26, d - 0.02, d + 0.02, 0x3b3d3e); box(f, s - 0.1, s + 0.1, y - 0.4, y - 0.28, d - (d < 0 ? 0.025 : -0.025), d + (d < 0 ? -0.015 : 0.015), 0xfdf6dc); } };
    for (let k = 0; k <= n; k++) { const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, p = f.P((s0 + s1) / 2, 0, 0), y = k < n ? topf(p[0], p[2]) : null;
      if (run && (y === null || Math.abs(y - run.y) > 0.05)) { box(f, run.s, s0, lo, run.y, -w / 2, w / 2, 0xc9c6bc); box(f, run.s - 0.02, s0 + 0.02, run.y, run.y + 0.05, -w / 2 - 0.03, w / 2 + 0.03, 0xd6d3ca); if (s0 - run.s > 0.6) lamp(run.s, s0, run.y); run = null; }
      if (y !== null && !run) run = { s: s0, y }; }
  };
  /* ================= 行政大樓（照片 24、64）：淡磚色、白色直柱、正面白柱門廊 ================= */
  {
    const b = B("行政大樓"), ring = orient(b.poly);
    edges(ring).forEach((f) => { plinth(f, b.floor); if (f.L > 5) fins(f, b.floor, b.top, 0xe3bdae, { bay: 2.5 }); else windows(f, b.floor, b.top, 0xe3bdae); rect(f, 0, f.L, b.top - 0.35, b.top, 0.02, 0xf2ddd0); });
    roof(ring, b.top, 0xdccfba, { cap: 0xf4e6da, stuff: 5 });
    const f = edges(ring).filter((e) => e.L > 12).sort((p, q) => p.n[0] - q.n[0])[0], c = f.L / 2, y = b.floor;
    box(f, c - 6, c + 6, y + 6.4, y + 7.2, 0, 2.1, 0xfaf3e8); box(f, c - 5, c + 5, y + 5.75, y + 6.4, 1.6, 1.8, 0xb2453c);
    for (let k = 0; k < 6; k++) box(f, c - 5.4 + k * 2.16 - 0.28, c - 5.4 + k * 2.16 + 0.28, y - 0.5, y + 6.4, 1.35, 1.9, WHITE);
    rect(f, c - 2.4, c + 2.4, y, y + 3, 0.04, 0x5d8f96, 1, Gs, [1.2, 1.2, 0.5, 0.5]); for (const s of [-2.4, -1.2, 0, 1.2, 2.4]) box(f, c + s - 0.07, c + s + 0.07, y, y + 3, 0, 0.14, WHITE);
  }

  flush();
  /* ================= 12/16 照片：中正堂側面紅磚花台、勤學樓門口空心磚花台 ================= */
  for (const p of PLANTERS.filter((q) => q.kind !== "stone" && q.kind !== "mulch" && q.kind !== "curb" && q.kind !== "wave" && q.kind !== "bank" && q.kind !== "sci" && q.kind !== "road" && q.kind !== "park")) {
    const r = rng(1216), ring = [...p.rim, ...p.inner], brick = p.kind === "brick", g = Math.max(...p.trees.map(([, [x, z]]) => hAt(x, z))), top = g + p.h;
    flat(ring, top, brick ? 0x7d9a54 : 0x8a6a50);
    // 外緣：沿弧線等距一塊一塊排
    const len = p.rim.slice(1).map((q, i) => Math.hypot(q[0] - p.rim[i][0], q[1] - p.rim[i][1])), all = len.reduce((a, b) => a + b, 0), n = Math.round(all / (brick ? 0.3 : 0.62));
    const on = (d) => { let i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const k = Math.min(1, d / len[i]), a = p.rim[i], b = p.rim[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const c = ring.reduce((a, q) => [a[0] + q[0] / ring.length, a[1] + q[1] / ring.length], [0, 0]);
    for (let i = 0; i < n; i++) {
      const a = on((all * i) / n), b = on((all * (i + 1)) / n); let e = frame(a, b); if ((a[0] - c[0]) * e.n[0] + (a[1] - c[1]) * e.n[1] < 0) e = frame(b, a);
      if (brick) { box(e, -0.02, e.L + 0.02, g - 0.8, top, -0.38, 0, 0x8d8c86); box(e, 0.012, e.L - 0.012, top, top + 0.07, -0.42, 0.04, [0xc9583c, 0xd0634a, 0xbf5238][i % 3]); }
      else { const y = top + 0.06 + r() * 0.04; box(e, 0.03, e.L - 0.03, g - 0.5, y, -0.3, 0, [0x9fa09c, 0x94958f, 0xa8a8a3][i % 3]); for (const s of [0.27, 0.73]) rect2(e, e.L * s - 0.1, e.L * s + 0.1, y - 0.12, y - 0.12, y - 0.04, y - 0.04, 0.005, 1, 0x7c7d79); }
    }
    // 花台裡的矮草
    for (let i = 0; i < (brick ? 26 : 34); i++) { const a = on(r() * all), k = 0.14 + r() * 0.5, x = a[0] + (c[0] - a[0]) * k, z = a[1] + (c[1] - a[1]) * k, s = 0.14 + r() * 0.14; W.geo(new THREE.IcosahedronGeometry(1, 0), [0x6f9a4a, 0x86b058, 0x5f8a45][i % 3], M4(x, top + s * 0.3, z, 0, r() * 6, 0, s * 1.3, s * 0.8, s * 1.3)); }
    // 大榕樹：一束束氣生根抱成的粗樹幹，根部往外攤
    if (p.roots) { const [, [x, z]] = p.trees[0]; for (let i = 0; i < 13; i++) { const a = i * 0.483 + r() * 0.2, R = i % 2 ? 0.62 : 0.5, q = 0.2 + r() * 0.1, dx = Math.cos(a), dz = Math.sin(a); W.geo(new THREE.CylinderGeometry(q * 0.75, q, 3.5, 6), [0xa58a6c, 0x94775a, 0xb39a7c][i % 3], M4(x + dx * R, top + 1.65, z + dz * R, -dz * 0.12, 0, dx * 0.12)); W.geo(new THREE.IcosahedronGeometry(1, 0), 0x9a7f62, M4(x + dx * (R + 0.45), top + 0.05, z + dz * (R + 0.45), 0, -a, 0, 0.55, 0.16, 0.13)); } }
  }

  /* ================= 12/16 照片：敬業樓和男生宿舍之間（藍色樓梯、石砌花台、宿舍圍牆、棚子） ================= */
  {
    const ns = B("男生宿舍"), jy = B("敬業樓"), g0 = lift(22.2), yP = lift(23.2), path = (s) => lift(22.2 + 0.25 * Math.max(0, Math.min(1, (s + 12) / 13.8)));
    const G = { u: [-0.5, 0.866], n: [0.866, 0.5], P: (a, y, q) => { const p = laneAt(-a, q); return [p[0], y, p[1]]; } }; // 朝通道
    const H = { u: [-0.866, -0.5], n: [-0.5, 0.866], P: (a, y, q) => { const p = laneAt(-q, -a); return [p[0], y, p[1]]; } }; // 朝中庭（走過來的人看到的那面）
    const bx = (s0, s1, y0, y1, d0, d1, c) => box(G, -s1, -s0, y0, y1, d0, d1, c), DK = 0x67635d, r = rng(716);
    // 男生宿舍靠通道的牆：素面灰白牆、白色直柱、中間一排直窗、屋簷外伸
    for (const s of [0.02, 7.7, 10.6, 18, 25.6]) bx(s, s + 0.45, g0 - 0.5, ns.top, 0, 0.28, 0xf1efe9);
    for (const s of [8.4, 18.8]) for (let y = ns.floor + FH; y < ns.top - 1; y += FH) { glass(G, -s - 2, -s, y + 0.9, y + 2.5, 0.04, 0x7f979c); bx(s - 0.1, s + 2.1, y + 2.55, y + 2.65, 0, 0.35, 0xe9e6de); }
    bx(0.5, 7.7, ns.floor + FH * 1.9, ns.floor + FH * 2.4, 0.01, 0.03, 0xbdbab2); bx(-0.3, 26.3, ns.top - 0.15, ns.top + 0.2, -0.2, 1.2, 0xe9e6de);
    // 宿舍圍牆：下半石砌、上半斑駁白牆一格一格；盡頭咖啡色磁磚門柱掛藍色牌子
    bx(-5.2, 0, g0 - 0.5, path(-2) + 1, -0.35, 0, DK); bx(-5.2, 0, path(-2) + 1, path(-2) + 2.2, -0.3, -0.06, 0xcbc6bb); bx(-5.25, 0, path(-2) + 2.2, path(-2) + 2.4, -0.38, 0.04, 0xb3aea4); bx(-5.2, 0, path(-3) - 0.2, path(-3) + 0.16, 0, 0.02, 0x2f62a8);
    for (const s of [-5, -3.35, -1.7, -0.2]) bx(s - 0.12, s + 0.12, path(-2) + 1, path(-2) + 2.2, -0.06, 0.02, 0xb9b4a9);
    bx(-6.1, -5.2, g0 - 0.5, g0 + 3.1, -0.75, 0.15, 0x8a4c30); for (let y = 0.3; y < 3; y += 0.3) bx(-6.12, -5.18, g0 + y, g0 + y + 0.03, -0.77, 0.17, 0x6d3a25);
    box(H, -0.12, 0.66, g0 + 1.15, g0 + 2.3, 6.12, 6.16, 0x2450a0); sign("男生宿舍", H, 0.06, g0 + 1.73, 0.25, { vertical: true, color: "#ffffff", d: 6.18 }); sign("外賓止步", H, 0.46, g0 + 1.73, 0.25, { vertical: true, color: "#ffffff", d: 6.18 });
    { // 石板路兩旁的花臺：洗石子矮緣、大石頭、左邊一截老樹頭、垂榕的氣生根樹幹
      const pv = rng(1612);
      for (const p of PLANTERS.filter((q) => q.kind === "mulch")) p.rim.slice(1).forEach((b, i) => { const e = frame(p.rim[i], b); box(e, -0.14, e.L + 0.14, g0 - 0.4, g0 + 0.2, -0.15, 0.15, 0xaaa69c); });
      for (const [a, b, s] of [[1.9, 3.4, 0.42], [1.75, 6.1, 0.45], [4.2, 3.6, 0.35], [1.9, 4.4, 0.35], [5, 5.2, 0.6], [4.3, 6.8, 0.5], [-1.9, 6, 0.3]]) { const [x, z] = twAt(a, b); W.geo(new THREE.IcosahedronGeometry(1, 1), [0x7c7a75, 0x8b8880, 0x6f6d69][Math.floor(pv() * 3)], M4(x, g0 + s * 0.3, z, 0, pv() * 6, 0, s * 1.3, s * 0.8, s)); }
      { const [x, z] = twAt(-2.7, 1.7); W.geo(new THREE.CylinderGeometry(0.62, 0.85, 0.5, 11), 0x8a6a4e, M4(x, g0 + 0.25, z)); W.geo(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 11), 0xb08d68, M4(x, g0 + 0.52, z)); }
      { const [x, z] = twAt(2.9, 5.3); for (let i = 0; i < 15; i++) { const a = i * 0.419 + pv() * 0.2, R = i % 2 ? 1.15 : 0.95, q = 0.24 + pv() * 0.14, dx = Math.cos(a), dz = Math.sin(a); W.geo(new THREE.CylinderGeometry(q * 0.7, q, 6, 6), [0xa58a6c, 0x94775a, 0xb39a7c][i % 3], M4(x + dx * R, g0 + 2.9, z + dz * R, -dz * 0.1, 0, dx * 0.1)); }
        for (let i = 0; i < 26; i++) { const a = pv() * 6.283, R = 2.2 + pv() * 3, h = 1.2 + pv() * 2.2; W.geo(new THREE.CylinderGeometry(0.025, 0.02, h, 4), 0x8d7358, M4(x + Math.cos(a) * R, g0 + 8 - h / 2, z + Math.sin(a) * R)); } }
    }
    // 穿堂北口樓梯兩側：石砌擋土牆加矮欄杆，上面是中庭
    for (const s of [24.65, 35.15]) { const e = frame(nxAt(s, 0), nxAt(s, 6)); box(e, 0, e.L, lift(20.1) - 0.6, g0 + 0.15, -0.2, 0.2, STONE); box(e, 0, e.L, g0 + 0.15, g0 + 0.25, -0.26, 0.26, 0xe2dccf); for (const h of [0.6, 1.05]) box(e, 0.1, e.L - 0.1, g0 + h, g0 + h + 0.05, -0.03, 0.03, 0xd7dbdc); for (let q = 0.1; q < e.L; q += 1.15) box(e, q, q + 0.06, g0 + 0.25, g0 + 1.1, -0.03, 0.03, 0xd7dbdc); }
    { // 北牆低地花臺：草坪這側的擋土牆，牆頂高出草坪一點的矮牆（照片：長滿青苔的水泥矮牆）
      const yb = lift(20.1) - 0.6, W1 = 0xb5ab98, W2 = 0xcfc5ae, wall = (e, r) => { box(e, 0, e.L, yb, g0 + 0.4, -r, r, W1); box(e, -0.05, e.L + 0.05, g0 + 0.4, g0 + 0.5, -r - 0.06, r + 0.06, W2); };
      // 東側 mid 35.15、西側 mid 24.65：長牆、和樓梯側牆接起來的轉角、轉角石柱
      for (const [a, b, k, c] of [[35.15, NX_BED.s1, 35.3, 35.75], [NX_BED.west[0], 24.65, 24.5, 24.05]]) { wall(frame(nxAt(a, NX_BED.w), nxAt(b, NX_BED.w)), 0.16); wall(frame(nxAt(k, NX_BED.w - 0.3), nxAt(k, 6.1)), 0.3); wall(frame(nxAt(c, NX_BED.w - 0.2), nxAt(c, NX_BED.w + 1.4)), 0.75); }
    }
    { // 宿舍門口（12/16 照片）：左右兩根咖啡色磁磚門柱、往內開的鐵柵門、兩側高圍牆、門內階梯上到大門；外賓止步，只能看不能進
      const TILE = 0x8a4c30, STEP = 0x8d8a84, IRON = 0x75706a, CAP = 0xb3aea4, PLA = 0xcbc6bb, yd = g0 + 1.25;
      // 左門柱（紅牌）
      bx(-6.1, -5.2, g0 - 0.5, g0 + 3.1, -4.65, -3.75, TILE); for (let y = 0.3; y < 3; y += 0.3) bx(-6.12, -5.18, g0 + y, g0 + y + 0.03, -4.67, -3.73, 0x6d3a25);
      box(H, 3.88, 4.52, g0 + 0.95, g0 + 2.45, 6.12, 6.16, 0xa8332b); [["禁止非住宿生進入", 4.04], ["違者依校規懲處", 4.36]].forEach(([s, a]) => sign(s, H, a, g0 + 1.7, 0.17, { vertical: true, color: "#ffffff", d: 6.18 }));
      // 圍牆：下半石砌、上半斑駁水泥牆一格一格。門邊那段高一點，往左退後一步接長牆，再折回宿舍；走道左側也有一道
      const wl = (s0, s1, d0, d1, h) => { const lng = d1 - d0 > s1 - s0, n = Math.max(1, Math.round((lng ? d1 - d0 : s1 - s0) / 1.7)); bx(s0, s1, g0 - 0.5, g0 + 1.2, d0, d1, DK); bx(s0 + 0.05, s1 - 0.05, g0 + 1.2, g0 + h, d0 + 0.05, d1 - 0.05, PLA); bx(s0 - 0.04, s1 + 0.04, g0 + h, g0 + h + 0.18, d0 - 0.04, d1 + 0.04, CAP);
        for (let k = 0; k <= n; k++) { const o = (lng ? d0 : s0) + 0.12 + (((lng ? d1 - d0 : s1 - s0) - 0.24) * k) / n; if (lng) bx(s0 - 0.02, s1 + 0.02, g0 + 1.2, g0 + h, o - 0.12, o + 0.12, 0xb9b4a9); else bx(o - 0.12, o + 0.12, g0 + 1.2, g0 + h, d0 - 0.02, d1 + 0.02, 0xb9b4a9); } };
      wl(-5.85, -5.5, -9, -4.65, 2.75); wl(-5.85, -4.85, -9.3, -8.95, 2.75); wl(-5.2, -4.85, -16.4, -9.3, 2.4); wl(-5.2, 1.7, -16.75, -16.4, 2.4); wl(-5.2, 0.4, -4.55, -4.2, 2.6);
      // 門前 2 階、門內平台，再上 6 階
      bx(-6.75, -3.6, g0 - 0.3, g0 + 0.15, -3.75, -0.75, STEP); bx(-6.35, -3.6, g0 + 0.15, g0 + 0.3, -3.75, -0.75, STEP); bx(-5.2, -3.6, g0 - 0.3, g0 + 0.3, -4.2, -0.35, STEP);
      for (let k = 0; k < 6; k++) { const y = g0 + 0.3 + (0.95 * (k + 1)) / 6, s = -3.6 + k * 0.32; bx(s, 0.4, y - 0.16, y, -4.2, -0.35, k % 2 ? 0x97948d : STEP); bx(s - 0.01, s + 0.04, y - 0.03, y + 0.005, -4.2, -0.35, 0xb4b0a7); }
      // 鐵柵門：兩扇都往內打開
      for (const d of [-3.72, -0.84]) { for (let s = -5.15; s < -3.7; s += 0.17) bx(s, s + 0.05, g0 + 0.36, g0 + 2.5, d, d + 0.06, IRON); for (const y of [0.36, 1.4, 2.45]) bx(-5.18, -3.68, g0 + y, g0 + y + 0.07, d - 0.01, d + 0.07, IRON); }
      // 宿舍牆面：左邊是大門（鐵柵）、右邊是有鐵窗的窗戶，上面一片雨庇
      const e = nearest(orient(ns.poly), ...laneAt(1.2, -11)), at = (d) => { const c = laneAt(0, d); return (c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]; }, R = (d0, d1, y0, y1, o0, o1, c) => { const p = at(d0), q = at(d1); box(e, Math.min(p, q), Math.max(p, q), y0, y1, o0, o1, c); };
      R(-4.2, -0.35, g0 - 0.3, yd + 2.75, 0, 0.12, 0xdcd8cf); R(-3.95, -2.55, yd, yd + 2.2, 0.12, 0.16, 0x3a3836); for (let d = -3.9; d < -2.55; d += 0.18) R(d, d + 0.05, yd, yd + 2.2, 0.16, 0.22, 0x8f9395); for (const y of [0.05, 1.1, 2.1]) R(-3.95, -2.55, yd + y, yd + y + 0.07, 0.16, 0.23, 0x8f9395);
      R(-2.2, -0.6, yd + 0.85, yd + 2.15, 0.12, 0.15, 0x7f979c); for (const d of [-2.25, -1.43, -0.62]) R(d, d + 0.07, yd + 0.8, yd + 2.2, 0.12, 0.2, 0xe9e6de); for (const y of [0.8, 2.15]) R(-2.25, -0.55, yd + y, yd + y + 0.07, 0.12, 0.2, 0xe9e6de); for (let d = -2.1; d < -0.65; d += 0.2) R(d, d + 0.025, yd + 0.85, yd + 2.15, 0.2, 0.23, 0xc9c6bd);
      R(-4.2, -0.35, yd + 2.45, yd + 2.6, 0, 1.2, 0xa9b3a6);
    }
    // 樓梯右邊的石砌花台：深色石牆、牆腳一道藍漆，裡面種矮草
    const top = g0 + 0.75; bx(-4.2, LANE_TOP, g0 - 0.5, top - 0.02, 4.95, 6.35, 0x6f5d48);
    for (const [a, b, c, d] of [[-4.2, LANE_TOP, 4.95, 5.2], [-4.2, LANE_TOP, 6.1, 6.35], [-4.2, -3.9, 4.95, 6.35]]) bx(a, b, g0 - 0.5, top + 0.12, c, d, DK);
    bx(-4.22, -4.2, g0 - 0.1, g0 + 0.18, 4.95, 6.37, 0x2f62a8); bx(-4.2, LANE_TOP, g0 - 0.1, g0 + 0.18, 6.35, 6.37, 0x2f62a8);
    for (let i = 0; i < 16; i++) { const [x, z] = laneAt(-3.6 + r() * 6.7, 5.35 + r() * 0.6), s = 0.14 + r() * 0.12; W.geo(new THREE.IcosahedronGeometry(1, 0), [0x6f9a4a, 0x86b058, 0x4f7d45][i % 3], M4(x, top + s * 0.5, z, 0, r() * 6, 0, s * 1.2, s * 1.2, s * 1.2)); }
    // 花台和敬業樓之間的空地：碎石磚；盡頭是撐住平台的大石塊牆和欄杆
    for (let i = 0; i < 26; i++) { const [x, z] = laneAt(-3.4 + r() * 6.4, 6.6 + r() * 1.5), s = 0.1 + r() * 0.12; W.geo(new THREE.IcosahedronGeometry(1, 0), [0x9c968a, 0xb0674c, 0x7d7a72, 0xa59d8c][i % 4], M4(x, g0 + s * 0.3, z, r(), r() * 6, 0, s * 1.5, s * 0.8, s)); }
    bx(3.4, 4, g0 - 0.5, yP + 0.08, 4.6, 9, 0x8c7d69); for (let k = 0; k < 4; k++) for (let i = 0; i < 5; i++) { const [x, z] = laneAt(3.42, 6.6 + i * 0.5 + (k % 2) * 0.2), y = g0 + 0.15 + k * 0.32; if (y < yP) W.geo(new THREE.IcosahedronGeometry(1, 1), [0x96856f, 0x7f7262, 0xa39480][(i + k) % 3], M4(x, y, z, 0, r() * 6, 0, 0.2, 0.17, 0.27)); }
    for (const h of [0.15, 0.95]) bx(3.58, 3.63, yP + h, yP + h + 0.05, 4.95, 8.6, 0x6b6259); for (let d = 4.95; d < 8.6; d += 0.3) bx(3.59, 3.62, yP, yP + 1, d, d + 0.04, 0x6b6259);
    // 樓梯上面的棚子：綠色斜屋頂（左高右低）、左半邊木格柵，右半邊走得過去
    const R = (s, d, e = 0) => { const p = laneAt(s, d); return [p[0], yP + 3.9 - d * 0.13 + e, p[1]]; };
    W.quad(R(5.9, 0.1), R(12.5, 0.1), R(12.5, 7.7), R(5.9, 7.7), UP, 0x93a67c); W.quad(R(5.9, 0.1, -0.12), R(12.5, 0.1, -0.12), R(12.5, 7.7, -0.12), R(5.9, 7.7, -0.12), DN, 0x565a55); W.quad(R(5.9, 0.1, -0.25), R(5.9, 7.7, -0.25), R(5.9, 7.7, 0.03), R(5.9, 0.1, 0.03), N3(H.n), 0xa9b98f); W.quad(R(5.9, 7.7, -0.25), R(12.5, 7.7, -0.25), R(12.5, 7.7, 0.03), R(5.9, 7.7, 0.03), N3(G.n), 0xa9b98f);
    for (const [s, d] of [[6.3, 0.3], [6.3, 3.9], [6.3, 7.5], [12.2, 0.3], [12.2, 7.5]]) bx(s, s + 0.12, yP - 0.3, yP + 3.75 - d * 0.13, d, d + 0.12, 0x4f4c48);
    bx(6.4, 6.6, yP - 0.3, yP + 0.5, 0.3, 3.9, 0xe4e1d9); bx(7.6, 7.7, yP, yP + 3.2, 0.3, 3.9, 0x5d544b);
    for (let y = 0.6; y < 3.2; y += 0.24) bx(6.42, 6.48, yP + y, yP + y + 0.13, 0.35, 3.9, 0xb89c7d); for (let d = 0.4; d < 3.9; d += 0.42) bx(6.49, 6.53, yP + 0.5, yP + 3.2, d, d + 0.07, 0xa58a6c);
    // 敬業樓西端：一樓咖啡色石片牆，各層樓板外伸、下面有短梁
    for (const [x, z] of [[67.56, -89.08], [65.01, -83.88]]) {
      const e = nearest(orient(jy.poly), x, z); rect(e, 0, e.L, g0 - 0.3, g0 + 2.9, 0.04, 0x8a6546); for (let y = 0.2; y < 2.9; y += 0.28) rect(e, 0, e.L, g0 + y, g0 + y + 0.03, 0.05, 0x6d4d35);
      for (let y = jy.floor + FH; y < jy.top + 0.1; y += FH) { box(e, -0.1, e.L + 0.1, y - 0.16, y + 0.12, 0, 1.25, 0xe2ded4); for (const s of [0.4, e.L / 2, e.L - 0.7]) box(e, s, s + 0.3, y - 0.55, y - 0.16, 0, 1.1, 0xd8d4ca); if (y < jy.top - 1) box(e, -0.1, e.L + 0.1, y + 0.12, y + 0.95, 1.15, 1.25, 0xe9dcb4); }
    }
    { const e = nearest(orient(jy.poly), 65.01, -83.88), s = Math.hypot(e.a[0] - 63.66, e.a[1] + 81.53) < 1 ? 0.9 : e.L - 0.9; box(e, s - 0.75, s + 0.75, g0 - 0.3, g0 + 3, 0, 0.12, 0xece9e1); rect(e, s - 0.6, s + 0.6, g0 + 1.5, g0 + 2.05, 0.14, 0xffffff); sign("敬業樓", e, s, g0 + 1.77, 0.32, { color: "#4a4a4a", d: 0.16 }); }
  }

  /* ================= 中正堂（照片 14）：兩座白塔、柱間高窗、拱形屋頂 ================= */
  {
    const b = B("中正堂"), o = { c: [50.9, -13.65], L: [0.514, -0.858], S: [0.858, 0.514], hl: 26.75, hs: 18.5 };
    const at = (a, s) => [o.c[0] + o.L[0] * a + o.S[0] * s, o.c[1] + o.L[1] * a + o.S[1] * s];
    const ring = orient([at(-o.hl, -o.hs), at(o.hl, -o.hs), at(o.hl, o.hs), at(-o.hl, o.hs)]), top = b.top, GREY = 0xd8d5cf;
    const F = edges(ring), front = F.slice().sort((p, q) => p.n[0] * 0.858 + p.n[1] * 0.514 - (q.n[0] * 0.858 + q.n[1] * 0.514))[0];
    const sm = (22.27 - front.a[0]) * front.u[0] + (-28.13 - front.a[1]) * front.u[1], pc = front.P(sm, 0, 4), fl = hAt(pc[0], pc[2]) + 0.75, half = 10.6; // 12/16 對空照圖：大門和白塔往操場方向移 9.4 m，兩塔距離放寬到約 27 m
    F.forEach((f) => {
      plinth(f, b.floor, 0xbdb9b0);
      if (f === front) { // 門廳開口兩側照一般牆面，中間另外做
        for (const [p, q] of [[0, sm - half], [sm + half, f.L]]) { const e = offset(f, 0, p, q); rect(e, 0, e.L, b.floor, fl - 0.75, 0, GREY); windows(e, fl - 0.75, top, GREY, { bay: 3.6, ww: 2.4 }); }
      } else if (f.L > 40) { // 背面（側門看過來）：柱子一根一根，中間高窗
        const yo = 24.2, BR = 0x7d736d; for (const [p, q] of [[45.4, f.L]]) windows(offset(f, 0, p, q), b.floor, top, GREY, { bay: 4, ww: 2.6 });
        rect(f, 0, 11.6, b.floor - 1, yo, 0, 0x8d837c); for (const s of [6.2, 8.6]) { box(f, s - 0.1, s + 2, yo - 1.3, yo - 0.5, 0, 0.08, WHITE); glass(f, s, s + 1.9, yo - 1.2, yo - 0.6, 0.1, 0x5f7d86); }
        box(f, -1.2, 11.6, yo, top, 0, 1.2, BR); for (let y = yo + 0.5; y < top - 0.2; y += 0.5) rect(f, -1.2, 11.6, y, y + 0.04, 1.22, 0x6b625d); for (const s of [0.3, 4.1, 7.9]) { box(f, s - 0.1, s + 2.5, yo + 1, yo + 3, 1.2, 1.28, 0x4c4a4a); glass(f, s, s + 2.4, yo + 1.1, yo + 2.9, 1.3, 0x9fbcc4); }
        rect(f, 11.6, 45.4, b.floor - 1, top, 0, GREY); for (let s = 17.6; s < 39; s += 4.5) { for (const k of [0.75, 2.45]) { box(f, s + k - 0.08, s + k + 1.28, b.floor + 8, top - 1.4, 0, 0.06, 0x55595c); glass(f, s + k, s + k + 1.2, b.floor + 8.1, top - 1.5, 0.08, 0x6f97a1); } glass(f, s + 0.6, s + 3.9, b.floor + 4.6, b.floor + 6, 0.06, 0x86a7ad); box(f, s - 0.35, s + 0.35, b.floor + 7, top, 0, 1, WHITE); } box(f, 39.8, 40.5, b.floor + 7, top, 0, 1, WHITE); box(f, 16.8, 40.2, b.floor + 6.6, b.floor + 7, 0, 1.1, 0xf0ece3);
      } else if (f.n[1] < 0) { // 12/16 側門照片：靠復興大樓那一頭，一樓往內縮、一排橫窗，樓上深灰褐色磚牆往外凸
        const yo = 24.2, s9 = f.L; rect(f, 0, s9, b.floor, yo, 0, 0xe6e2d9); glass(f, 1, s9 - 1, yo - 2.1, yo - 0.5, 0.03, 0x86a7ad); for (let s = 1; s < s9; s += 2.5) box(f, s - 0.1, s + 0.1, yo - 2.2, yo - 0.4, 0, 0.12, WHITE);
        box(f, 0, s9, yo, top, 0, 1.2, 0x7d736d); for (let y = yo + 0.5; y < top - 0.2; y += 0.5) rect(f, 0, s9, y, y + 0.04, 1.22, 0x6b625d); for (let s = 3; s < s9 - 3; s += 5.6) { box(f, s - 0.12, s + 3.12, yo + 1.1, yo + 2.6, 1.2, 1.3, WHITE); glass(f, s, s + 3, yo + 1.2, yo + 2.5, 1.32, 0x86a7ad); }
      }
      else { rect(f, 0, f.L, b.floor, b.floor + 4.2, 0, 0xece8df); rect(f, 0, f.L, b.floor + 4.2, top, 0, 0xb7b2aa); for (let s = 1.2; s < f.L - 0.8; s += 2.5) { glass(f, s + 0.75, s + 1.75, b.floor + 6, top - 1.6, 0.02, 0x86a7ad); box(f, s - 0.35, s + 0.35, b.floor + 3.8, top, 0, 0.75, WHITE); } box(f, -0.3, f.L + 0.3, b.floor + 3.8, b.floor + 4.4, 0, 1.1, 0xf0ece3); }
      box(f, -0.35, f.L + 0.35, top - 0.1, top + 0.45, -0.3, 0.55, 0xf3efe6);
    });
    // 拱形屋頂：平滑曲面＋沿拱的屋面接縫；12/12 學校介紹影片：屋頂是淡灰綠色，屋脊旁一排小圓形通風口
    const HALL_ROOF = 0xb3c2ae;
    for (let a = -o.hl + 3; a <= o.hl - 2.9; a += 4.4) { const p = at(a, -1.6); W.geo(new THREE.CylinderGeometry(0.38, 0.42, 0.45, 12), 0xe9ebe6, M4(p[0], top + 0.4 + 6 * (1 - (2 * ((o.hs - 1.6) / (2 * o.hs)) - 1) ** 2) + 0.15, p[1])); }
    const N = 28, rise = 6, yb = (t) => top + 0.4 + rise * (1 - (2 * t - 1) ** 2), nb = (t) => { const s = (4 * rise * (2 * t - 1)) / (2 * o.hs), l = Math.hypot(1, s); return [(o.S[0] * s) / l, 1 / l, (o.S[1] * s) / l]; };
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, s0 = -o.hs + 2 * o.hs * t0, s1 = -o.hs + 2 * o.hs * t1;
      for (let q = 0; q < 18; q++) { const a0 = -o.hl + (2 * o.hl * q) / 18, a1 = a0 + (2 * o.hl) / 18, v = (a, s, t) => { const p = at(a, s); return [p[0], yb(t), p[1]]; }, n0 = nb(t0), n1 = nb(t1), sh = q % 2 ? 0.965 : 1;
        W.tri(v(a0, s0, t0), v(a1, s0, t0), v(a1, s1, t1), n0, HALL_ROOF, [sh, sh, sh], [n0, n0, n1]); W.tri(v(a0, s0, t0), v(a1, s1, t1), v(a0, s1, t1), n0, HALL_ROOF, [sh, sh, sh], [n0, n1, n1]); }
      for (const e of [-1, 1]) { const p0 = at(e * o.hl, s0), p1 = at(e * o.hl, s1), n = [o.L[0] * e, 0, o.L[1] * e]; W.quad([p0[0], top, p0[1]], [p1[0], top, p1[1]], [p1[0], yb(t1), p1[1]], [p0[0], yb(t0), p0[1]], n, 0xdedad1); }
    }
    // 門廳：一樓玻璃門、白色雨庇、二樓柱間高窗
    const f = front, y2 = fl + 4.1, yt = top - 0.6; plinth(offset(f, 0, sm - half, sm + half), fl);
    rect(f, sm - half, sm + half, fl, y2, -1.8, 0x55767c, 1, Gs, [1, 1, 0.45, 0.45]); W.quad(f.P(sm - half, y2, 0), f.P(sm + half, y2, 0), f.P(sm + half, y2, -1.8), f.P(sm - half, y2, -1.8), DN, 0xe8e2d6, [0.6, 0.6, 0.4, 0.4]); W.quad(f.P(sm - half, fl, 2), f.P(sm + half, fl, 2), f.P(sm + half, fl, -1.8), f.P(sm - half, fl, -1.8), UP, 0xd8d1c3, [1, 1, 0.7, 0.7]);
    const bays = 4, bw = (2 * half) / bays; // 12/12 照片：四個大開間，每間三扇直窗
    for (let k = 0; k < bays; k++) { const s = sm - half + k * bw; glass(f, s, s + bw, y2 + 1.8, yt, -0.5, 0x7ea9b3); rect(f, s, s + bw, y2 + 0.5, y2 + 1.8, -0.42, 0xa8968d); for (const t of [1 / 3, 2 / 3]) box(f, s + bw * t - 0.16, s + bw * t + 0.16, y2 + 1.1, yt, -0.5, 0, WHITE); for (const y of [0.35, 0.6, 0.85]) rect(f, s, s + bw, y2 + 1.8 + y, y2 + 1.87 + y, -0.4, 0x5f6468); rect(f, s, s + bw, yt - 1.5, yt - 1.42, -0.44, 0x5f6468); for (const t of [0.2, 0.5, 0.8]) rect(f, s + bw * t - 0.05, s + bw * t + 0.05, fl, y2, -1.72, 0x5f6468); }
    for (let k = 0; k <= bays; k++) { const s = sm - half + k * bw; box(f, s - 0.45, s + 0.45, fl - 0.6, yt, -0.5, 0.35, WHITE); }
    sign("中　　　正　　　堂", f, sm, top - 0.2, 0.95, { d: 0.62, color: "#d9a53a" });
    rect(f, sm - half, sm + half, yt, top, 0, WHITE); box(f, sm - half, sm + half, y2, y2 + 0.5, -0.5, 2.2, 0xfaf6ec);
    for (let k = 0; k < 6; k++) box(f, sm - 7, sm + 4.6, fl - 2, fl - k * 0.13, 2 + k * 0.36, 2.36 + k * 0.36, k % 2 ? 0xd0c9bb : 0xdcd6c9);
    { // 面對大門的左邊是無障礙坡道（12/16 使用者：不要欄杆），右邊有石矮牆和黑色指示牌
      const a = sm + 4.8, c = sm + half + 2.4, g = fl - 0.75, y = (s) => fl - 0.75 * Math.max(0, Math.min(1, (s - a - 1.6) / (c - a - 1.6))), q = [a, a + 1.6, c];
      for (let i = 0; i < 2; i++) { const [s0, s1] = [q[i], q[i + 1]]; W.quad(f.P(s0, y(s0), 2), f.P(s1, y(s1), 2), f.P(s1, y(s1), 3.6), f.P(s0, y(s0), 3.6), UP, 0xc9c3b6); W.quad(f.P(s0, g - 1, 3.6), f.P(s1, g - 1, 3.6), f.P(s1, y(s1), 3.6), f.P(s0, y(s0), 3.6), N3(f.n), 0x6a6d76); }
      W.quad(f.P(sm - 7.2, fl + 0.6, 4.4), f.P(sm - 7.2, fl + 0.9, 2), f.P(sm - 7.2, g - 0.6, 2), f.P(sm - 7.2, g - 0.6, 4.4), U3(f), 0xb9b2a4); box(f, sm - 7.6, sm - 7.15, g - 1, fl + 0.55, 2, 4.4, 0xb9b2a4);
      box(f, sm - 7.9, sm - 6.8, g - 0.6, g + 0.25, 4.8, 5, 0xd98a6a); box(f, sm - 7.9, sm - 6.8, g + 0.25, g + 2.3, 4.8, 5, 0x3c3c42); rect(f, sm - 7.75, sm - 7, g + 1.6, g + 2.1, 5.02, 0xd98a6a); for (const h of [0.6, 0.85, 1.1, 1.35]) rect(f, sm - 7.7, sm - 7.1, g + h, g + h + 0.06, 5.02, 0xe8e6e0);
    }
    { // 門口左邊兩棵南洋杉腳下圍一圈大石頭
      const r = rng(41), CO = [0xb9a68c, 0xa8a196, 0x8f9690, 0xc4b59d];
      const duo = ["507300", "507305"].map((id) => C.trees.find((q) => String(q[0]) === id)).filter(Boolean);
      for (const tr of duo) { const n = 11; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + r() * 0.25, d = 1.35 + r() * 0.25, x = tr[4] + Math.cos(a) * d, z = tr[5] + Math.sin(a) * d, s = 0.3 + r() * 0.16; if (duo.some((q) => q !== tr && Math.hypot(q[4] - x, q[5] - z) < 1.25)) continue; W.geo(new THREE.IcosahedronGeometry(1, 1), CO[Math.floor(r() * 4)], M4(x, hAt(x, z) + s * 0.4, z, r() * 0.4, r() * 6, 0, s * 1.25, s * 0.8, s)); } }
    }
    { // 右塔旁的彩繪樓梯矮牆：白柱子加一道往右斜下去的藍色牆，畫圓點、橘色三角和白色波浪
      const s0 = sm - 9.4, s1 = sm - 12.7, d0 = 2.5, d1 = 2.8, pt = f.P(s0, 0, d1), g = hAt(pt[0], pt[2]), ry = Math.atan2(f.n[0], f.n[1]), top = (k) => g + 1.2 - 0.85 * k, X = (k) => s0 + (s1 - s0) * k, BL = 0x4aa3d6;
      box(f, s0, s0 + 0.75, g - 0.6, g + 1.45, d0 - 0.06, d1 + 0.06, 0xf6f2e8);
      for (const [d, m] of [[d1, 1], [d0, -1]]) W.quad(f.P(s1, g - 0.8, d), f.P(s0, g - 0.8, d), f.P(s0, top(0), d), f.P(s1, top(1), d), N3(f.n, m), BL);
      W.quad(f.P(s1, top(1), d0), f.P(s0, top(0), d0), f.P(s0, top(0), d1), f.P(s1, top(1), d1), UP, 0xf6f2e8); W.quad(f.P(s1, g - 0.8, d0), f.P(s1, g - 0.8, d1), f.P(s1, top(1), d1), f.P(s1, top(1), d0), U3(f, -1), BL);
      for (const [s, y, q, c] of [[0.24, 1.18, 0.15, 0x8d3f5c], [0.53, 1.02, 0.14, 0xe9b23f], [0.26, 0.78, 0.13, 0xe9b23f], [0.52, 0.6, 0.15, 0x8d3f5c], [0.22, 0.4, 0.13, BL], [0.54, 0.26, 0.12, 0xe58a4e]]) { const v = f.P(s0 + s, g + y, d1 + 0.07); W.geo(new THREE.SphereGeometry(1, 12, 8), c, M4(v[0], v[1], v[2], 0, ry, 0, q, q, 0.03)); }
      const tri = (k, w, h, c) => W.tri(f.P(X(k), top(k) - 0.12, d1 + 0.02), f.P(X(k + w), top(k + w) - 0.12, d1 + 0.02), f.P(X(k + w / 2), top(k + w / 2) - 0.12 - h, d1 + 0.02), N3(f.n), c, [1, 1, 1]);
      tri(0.3, 0.16, 0.36, 0xf0935a); tri(0.62, 0.14, 0.24, 0xf0935a);
      for (let i = 0; i < 12; i++) { const a = i / 12, c = (i + 1) / 12, w = (k) => top(k) - 0.62 + 0.2 * k + Math.sin(k * 15) * 0.07; W.quad(f.P(X(a), w(a), d1 + 0.015), f.P(X(c), w(c), d1 + 0.015), f.P(X(c), w(c) + 0.13, d1 + 0.015), f.P(X(a), w(a) + 0.13, d1 + 0.015), N3(f.n), 0xf6f2e8); }
    }
    // 兩座白塔：灰色直條、上方凸出的窗框
    const back = F.find((q) => q !== front && q.L > 40); // 背面兩座白塔的位置對空照圖
    for (const [f, c] of [[front, sm - half - 2.7], [front, sm + half + 2.7], [back, 14.25], [back, 42.75]]) {
      const t = offset(f, f === back ? 2.4 : 1.9, c - 2.6, c + 2.6), yT = top + 4.6, y0 = hAt(...[t.P(2.6, 0, 1)].flatMap((p) => [p[0], p[2]])) - 1;
      const R = orient([[t.P(0, 0, 0)], [t.P(t.L, 0, 0)], [t.P(t.L, 0, -5.2)], [t.P(0, 0, -5.2)]].map(([p]) => [p[0], p[2]]));
      edges(R).forEach((e) => { rect(e, 0, e.L, y0, yT, 0, WHITE); box(e, e.L / 2 - 0.35, e.L / 2 + 0.35, fl - 0.75, yT - 0.5, 0, 0.1, 0xa9a7a3); box(e, 0, e.L, fl + 2.05, fl + 2.45, 0, 0.1, 0xa9a7a3); });
      roof(R, yT, 0xdcd8ce, { para: 0.5, stuff: 0, perch: false });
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
    roof(ring, y1, 0xd6d8ce, { cap: 0xf7e2a6, stuff: 8 });
    // 入口塔：一樓整個打開，二樓以上白牆＋直書金字
    const f = ent, yT = y1 + 1.8, mid = f.L / 2;
    for (const [p, q] of [[0, 1.2], [f.L - 1.2, f.L]]) box(f, p, q, y0 - 1.5, y0 + FH, -2.2, 0, WHITE);
    for (let i = 0; i < 3; i++) { const a = y0 + FH * (i + 1); cell(f, 0, 3.6, a, a + FH, [0.8, 3.1, a + 1, a + 2.8], WHITE, { mull: 2 }); rect(f, 3.6, f.L - 3.6, a, a + FH, 0, WHITE); cell(f, f.L - 3.6, f.L, a, a + FH, [f.L - 3.1, f.L - 0.8, a + 1, a + 2.8], WHITE, { mull: 2 }); }
    box(f, 0, f.L, y0 + FH * 4, yT, -4, 0, WHITE); keepOff(f, 0, f.L, -4, 0);
    sign("復興大樓", f, mid, y0 + FH * 2.55, 1.55, { vertical: true, color: "#c8932a" });
    // 12/14 使用者：穿堂的地板、側牆、天花板從樓梯頂才開始（原本往外多畫 3 m，疊在樓梯上像蓋了一塊板子）
    const t = frame(pas.a, pas.b), sTop = T.stairs.find((q) => q.name === "復興大樓穿堂南口"), s0 = sTop ? S(t, sTop.b) : -3;
    // 12/16：側牆和天花板切齊北牆（原本固定 20 m，會有兩片尖角懸在北口樓梯上），地板接到樓梯腳
    const nO = nxAt(0, 0), nD = [nxAt(0, 1)[0] - nO[0], nxAt(0, 1)[1] - nO[1]], far = (k, d) => { const A = t.P(0, 0, k), B = t.P(1, 0, k), dA = (A[0] - nO[0]) * nD[0] + (A[2] - nO[1]) * nD[1], dB = (B[0] - nO[0]) * nD[0] + (B[2] - nO[1]) * nD[1]; return (d - dA) / (dB - dA); };
    const hw = pas.w / 2 + 0.05; for (const sd of [-1, 1]) { const e = (s, y) => t.P(s, y, sd * hw); const fr = far(sd * hw, -0.02); W.quad(e(s0, y0), e(fr, y0), e(fr, y0 + FH), e(s0, y0 + FH), N3(t.n, -sd), 0xeae0cd, [0.75, 0.75, 0.55, 0.6]); } W.quad(t.P(s0, y0 + FH - 0.02, hw + 0.45), t.P(far(hw + 0.45, -0.02), y0 + FH - 0.02, hw + 0.45), t.P(far(-hw - 0.45, -0.02), y0 + FH - 0.02, -hw - 0.45), t.P(s0, y0 + FH - 0.02, -hw - 0.45), DN, 0xe8ddc9, [0.6, 0.6, 0.6, 0.6]); W.quad(t.P(s0, y0 + 0.06, hw + 0.45), t.P(far(hw + 0.45, 1.25), y0 + 0.06, hw + 0.45), t.P(far(-hw - 0.45, 1.25), y0 + 0.06, -hw - 0.45), t.P(s0, y0 + 0.06, -hw - 0.45), UP, 0xd5ccba, [0.85, 0.75, 0.75, 0.85]);
    // 電梯塔
    const west = f.u[0] < 0 ? f.L : 0, dir = west ? 1 : -1, e0 = west + dir * 0.3, e1 = west + dir * 3.2, [p, q] = [Math.min(e0, e1), Math.max(e0, e1)], g = f.P((p + q) / 2, 0, -1), ey = Math.min(y0, hAt(g[0], g[2])) - 1, eT = y1 + 2.6;
    for (const s of [p, q - 0.35]) for (const d of [-3.2, -0.35]) box(f, s, s + 0.35, ey, eT, d, d + 0.35, YE); box(f, p - 0.1, q + 0.1, eT - 0.8, eT, -3.3, 0.1, YE); keepOff(f, p - 0.1, q + 0.1, -3.3, 0.1);
    for (let y = y0 + FH; y < eT - 1; y += FH) box(f, p, q, y - 0.15, y + 0.15, -3.2, 0, YE); rect(f, p + 0.3, q - 0.3, ey, eT - 0.8, -0.15, 0xa8d6d8, 1, Gs, [0.9, 0.9, 1.2, 1.2]); const ef = frame([f.P(p, 0, 0)[0], f.P(p, 0, 0)[2]], [f.P(p, 0, -3.1)[0], f.P(p, 0, -3.1)[2]]), eg = frame([f.P(q, 0, 0)[0], f.P(q, 0, 0)[2]], [f.P(q, 0, -3.1)[0], f.P(q, 0, -3.1)[2]]); for (const [e, d] of [[ef, 0.02], [eg, 0.02]]) { rect(e, 0.3, 2.9, ey, eT - 0.8, d, 0xa8d6d8, 1, Gs, [0.8, 0.8, 1.1, 1.1]); rect({ ...e, n: [-e.n[0], -e.n[1]], P: e.P }, 0.3, 2.9, ey, eT - 0.8, d, 0xa8d6d8, 1, Gs, [0.8, 0.8, 1.1, 1.1]); }
  }

  flush();
  /* ================= 司令台（12/16 使用者照片）：兩邊白磚牆、綠色台面、往前彎的紅磚台座、厚厚的水泥平屋頂，屋頂前緣中間凸出一個圓形小陽台，國旗插在那裡 ================= */
  { const b = B("司令台"), base = orient(b.poly), f = edges(base).find((e) => e.n[0] * b.front[0] + e.n[1] * b.front[1] > 0.9), L = f.L, D = Math.max(...base.map((q) => -((q[0] - f.a[0]) * f.n[0] + (q[1] - f.a[1]) * f.n[1]))), y0 = b.floor, y1 = y0 + 0.95, top = b.top, BR = 0xb9604a, CC = 0xc3c0b7, WB = 0xf1f1ee, GF = 0x86a394;
    const prism = (pts, a, c, col, cap = null) => { const R = orient(pts.map(([s, d]) => { const p = f.P(s, 0, d); return [p[0], p[2]]; })); edges(R).forEach((e) => rect(e, 0, e.L, a, c, 0, col)); if (cap !== null) flat(R, c, cap); };
    const bow = Array.from({ length: 13 }, (_, i) => [0.2 + ((L - 0.4) * i) / 12, 0.5 + 1.2 * Math.sin((Math.PI * i) / 12)]); // 台座前緣往前彎
    prism([[0.2, -D + 0.2], ...bow, [L - 0.2, -D + 0.2]], y0 - 0.8, y1, BR, GF);
    for (let i = 0; i < 12; i++) { const p = f.P(...[bow[i][0], 0, bow[i][1]]), q = f.P(bow[i + 1][0], 0, bow[i + 1][1]), e = frame([p[0], p[2]], [q[0], q[2]]); if (e.n[0] * f.n[0] + e.n[1] * f.n[1] < 0) continue; box(e, 0, e.L, y1 - 0.02, y1 + 0.1, -0.22, 0.05, 0xa8533f); for (const h of [0.25, 0.5, 0.75]) rect(e, 0, e.L, y0 + h, y0 + h + 0.025, 0.012, 0x9a4d3c); }
    rect(offset(f, -D + 0.35), 0.5, L - 0.5, y1, top - 0.7, 0, WB, 0.86); // 後牆
    for (const k of [0, 1]) { const m = (s) => (k ? L - s : s); prism([[0.1, -D], [0.1, 0.1], [2.7, 0.1], [3.8, -2.6], [3.8, -D]].map(([s, d]) => [m(s), d]), y0 - 0.5, top - 0.6, WB); const w = [m(0.1), m(2.7)].sort((a, c) => a - c); for (let h = y1 + 0.35; h < top - 0.8; h += 0.35) rect(f, w[0], w[1], h, h + 0.025, 0.115, 0xdcdcd8); }
    rect(f, L - 1.9, L - 1.3, y1 + 1, y1 + 1.5, 0.13, 0x7c4a3a); box(offset(f, -D + 0.35), L / 2 - 1.3, L / 2 + 1.3, top - 1.15, top - 0.95, 0, 0.05, 0xb5483c); // 左牆的銅牌、後牆上方的紅布條
    const RF = [[-0.9, -D - 0.3], [-0.9, 1], [1.4, 1.9], [L - 1.4, 1.9], [L + 0.9, 1], [L + 0.9, -D - 0.3]], ring = orient(RF.map(([s, d]) => { const p = f.P(s, 0, d); return [p[0], p[2]]; }));
    prism(RF, top - 0.75, top, CC); roof(ring, top, 0xe9e7e1, { para: 0.22, stuff: 0 }); { const U = ring.map(([x, z]) => [x, top - 0.75, z]); for (let i = 1; i < U.length - 1; i++) W.tri(U[0], U[i], U[i + 1], DN, 0xa9a69d, [0.8, 0.8, 0.8]); }
    for (let s = -0.3; s < L + 0.5; s += 0.75) { const e = offset(f, 0); box(e, s, s + 0.1, top + 0.01, top + 0.06, -D, 0.75, 0xd3d1ca); } // 浪板屋面
    for (const s of [3.2, 5.6, 7.6, L - 7.6, L - 5.6, L - 3.2]) box(f, s - 0.16, s + 0.16, top - 0.6, top - 0.32, 1.9, 2.15, 0xe9ecee); // 屋簷下的燈
    { const c = f.P(L / 2, 0, 1.1), cyl = (r, a, h, col) => W.geo(new THREE.CylinderGeometry(r, r, h, 24), col, M4(c[0], a + h / 2, c[2])); cyl(1.5, top - 0.85, 1.2, 0xb4b1a8); cyl(1.36, top + 0.36, 0.02, 0x9a978f);
      for (const h of [0.75, 1.1]) W.geo(new THREE.TorusGeometry(1.4, 0.035, 6, 28), 0xd5d9db, M4(c[0], top + h, c[2], Math.PI / 2, 0, 0)); for (let i = 0; i < 10; i++) { const a = i * 0.6283; W.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), 0xd5d9db, M4(c[0] + Math.cos(a) * 1.4, top + 0.72, c[2] + Math.sin(a) * 1.4)); }
      const y = top + 0.3; W.geo(new THREE.CylinderGeometry(0.06, 0.09, 7, 7), 0xe4e6e6, M4(c[0], y + 3.5, c[2])); W.geo(new THREE.SphereGeometry(0.14, 8, 6), 0xd9b44a, M4(c[0], y + 7.05, c[2]));
      box(f, L / 2 + 0.1, L / 2 + 2.2, y + 5.5, y + 6.9, 1.07, 1.13, 0xd9483b); box(f, L / 2 + 0.1, L / 2 + 1.15, y + 6.2, y + 6.9, 1.05, 1.15, 0x3a58b8); } }
  flush();

  /* ================= 樓梯：階面、止滑黃線、兩側矮牆、扶手 ================= */
  const drawStair = (s) => {
    const PL = s.noPlate ? 0.95 : 1.5, PW = 0.5; // 樓梯腳那塊平板；noPlate＝只留一小條，不佔廣場
    const f0 = frame(s.b, s.a), hw = s.w / 2; // f0.n 指向側邊；用沿坡座標 t（0＝低、L＝高）
    const P = (t, y, w) => [s.a[0] + s.ux * t - s.uz * w, y, s.a[1] + s.uz * t + s.ux * w], rise = s.hb - s.ha, n = s.n || Math.max(2, Math.round(rise / 0.16)), run = (s.L - landBefore(s, Infinity)) / n, dn = [-s.ux, 0, -s.uz], lo = s.ha - 1, RC = s.slate ? [0x59616a, 0x6d757e, 0x8a8d8e] : s.brick ? [0x9b4c3b, 0xb7634b, 0xa65a45] : s.blue ? [0x2c6f88, 0x3f93ab, 0x8d8f88] : s.tile ? [0xe6e2da, 0xf3f1ec, 0xd99a8f] : s.pink ? [0xb9b2a4, 0xe0dacd, 0xd99a8f] : s.white ? [0xe9e7e1, 0xf2f0eb, 0xf4f2ed] : s.terrazzo ? [0x8e8e8a, 0xa6a6a1, 0x8e8e8a] : s.pale ? [0x9d9a92, 0xcac7be, 0xb5b2a9] : s.grey ? [0x8b8880, 0xb0aca3, 0x98958d] : [0xb9b2a4, 0xe0dacd, 0xcfc6b4]; // brick＝磚紅色（司令台旁長樓梯）
    for (let k = 0; k < (s.ramp ? 0 : n); k++) {
      const t0 = run * k + landBefore(s, k), t1 = run * (k + 1) + landBefore(s, k + 1), y0 = s.ha + (rise * k) / n, y1 = s.ha + (rise * (k + 1)) / n, e = k === n - 1 ? 0.6 : 0;
      W.quad(P(t0, y0 - (k ? 0 : 0.5), -hw), P(t0, y0 - (k ? 0 : 0.5), hw), P(t0, y1, hw), P(t0, y1, -hw), dn, RC[0], [0.72, 0.72, 0.95, 0.95]);
      W.quad(P(t0, y1, -hw), P(t0, y1, hw), P(t1 + e, y1, hw), P(t1 + e, y1, -hw), UP, RC[1], [1, 1, 0.82, 0.82]);
      if (!s.terrazzo && !s.blue && !s.plain) W.quad(P(t0, y1 + 0.006, -hw), P(t0, y1 + 0.006, hw), P(t0 + 0.07, y1 + 0.006, hw), P(t0 + 0.07, y1 + 0.006, -hw), UP, 0xe3bd5e);
      if (s.slate) W.quad(P(t0, y1 + 0.006, -hw), P(t0, y1 + 0.006, hw), P(t0 + 0.06, y1 + 0.006, hw), P(t0 + 0.06, y1 + 0.006, -hw), UP, 0xd3d8da); // 銀色止滑條
      if (s.rainbow) { // 照片「校門口」：偏左的藍色尖塔，中間夾綠、黃、紅；每塊磚上有白色小圖案
        const v = k / (n - 1), l = -4.1 + 3 * v, r = 0.5 - 1.1 * v, NV = 0x2f4a9c, row = k < 2 ? [NV, NV, NV, NV, 0, NV] : k < 4 ? [NV, NV, NV, 0, NV] : k === 4 ? [NV, 0, 0xf2c83a, NV, 0, NV] : k < 11 ? [NV, 0x58b04e, 0xf2c83a, 0xd9413c, NV] : [NV, NV], w = (r - l) / row.length;
        const m = (p, q, lo, hi, c, d) => W.quad(P(t0 - d, lo, p), P(t0 - d, lo, q), P(t0 - d, hi, q), P(t0 - d, hi, p), dn, c);
        row.forEach((c, i) => { if (!c) return; const p = l + i * w, q = p + w - 0.06, x = (p + q) / 2; m(p, q, y0 + 0.015, y1 - 0.015, c, 0.01); m(x - w * 0.16, x - w * 0.04, y0 + 0.05, y1 - 0.05, 0xf4f1ea, 0.016); m(x - w * 0.04, x + w * 0.2, y0 + 0.07, y0 + 0.095, 0xf4f1ea, 0.016); });
      }
    }
    if (!s.rainbow && !s.ramp && !s.terrazzo && !s.plain) W.quad(P(-PL, s.ha + 0.05, -hw - PW), P(-PL, s.ha + 0.05, hw + PW), P(0.1, s.ha + 0.05, hw + PW), P(0.1, s.ha + 0.05, -hw - PW), UP, 0xdcd5c7, [1, 1, 0.85, 0.85]);
    if (!s.rainbow && !s.ramp && !s.terrazzo && !s.plain) for (const [a, b, n2] of [[[-PL, -hw - PW], [-PL, hw + PW], dn]]) W.quad(P(a[0], s.ha - 0.8, a[1]), P(b[0], s.ha - 0.8, b[1]), P(b[0], s.ha + 0.05, b[1]), P(a[0], s.ha + 0.05, a[1]), n2, 0xc9c1b2);
    const yT = (t) => s.ha + (rise * Math.max(0, Math.min(s.L, t))) / s.L;
    const wall = (w, th, up, col, t0 = -0.2, t1 = s.L + 0.4) => { const a0 = yT(t0) + up, a1 = yT(t1) + up, l0 = yT(t0) - 1, l1 = yT(t1) - 1; for (const sd of [-1, 1]) W.quad(P(t0, l0, w + sd * th), P(t1, l1, w + sd * th), P(t1, a1, w + sd * th), P(t0, a0, w + sd * th), [-s.uz * sd, 0, s.ux * sd], col, [0.75, 0.75, 1, 1]); W.quad(P(t0, a0, w - th), P(t0, a0, w + th), P(t1, a1, w + th), P(t1, a1, w - th), UP, 0xefe9dc); W.quad(P(t0, l0, w - th), P(t0, l0, w + th), P(t0, a0, w + th), P(t0, a0, w - th), dn, col); };
    // balustrade＝白色水泥矮欄杆（圖書館側面樓梯、往地下會議室的樓梯、司令台屋頂樓梯）
    if (s.balustrade) { wall(-hw - 0.12, 0.12, 0.95, 0xeeebe4); wall(hw + 0.12, 0.12, 0.95, 0xeeebe4); }
    else if (!s.ramp && !s.terrazzo && !s.noSide) { wall(-hw - 0.2, 0.2, 0.35, RC[2]); wall(hw + 0.2, 0.2, 0.35, RC[2]); }
    const rail = (w) => { const r = (a, b, c = 0.035) => { const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = v.length(); W.geo(new THREE.CylinderGeometry(c, c, L, 5, 1, true), 0xd7dbdc, new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), new THREE.Vector3(1, 1, 1))); }; const y = (t) => s.ha + (rise * t) / s.L; r(P(0, y(0) + 1.1, w), P(s.L, y(s.L) + 1.1, w)); r(P(0, y(0) + 0.8, w), P(s.L, y(s.L) + 0.8, w)); const m = Math.max(2, Math.round(s.L / 1.8)); for (let i = 0; i <= m; i++) { const t = (s.L * i) / m; r(P(t, y(t), w), P(t, y(t) + 1.1, w)); } };
    if (s.railMid) { // 中間一道實心的淺藍扶手（司令台旁長樓梯）
      const landsOf = s.lands, y = (t) => s.ha + rise * stairFrac(s, t), b = (t0, t1, h0, h1, w0, w1, n2) => W.quad(P(t0, y(t0) + h0, w0), P(t1, y(t1) + h0, w1), P(t1, y(t1) + h1, w1), P(t0, y(t0) + h1, w0), n2, s.railMid);
      const L = landsOf.map((l) => [run * l.k + landBefore(s, l.k - 1), l.len]), seg = [[0, L[0][0]], [L[0][0] + L[0][1], L[1][0]], [L[1][0], L[1][0] + L[1][1]], [L[1][0] + L[1][1], s.L]]; // 空拍圖：扶手在第一個平台斷開，分上下兩段
      for (const [t0, t1] of seg) { b(t0, t1, 0, 0.95, 0.09, 0.09, [-s.uz, 0, s.ux]); b(t1, t0, 0, 0.95, -0.09, -0.09, [s.uz, 0, -s.ux]); W.quad(P(t0, y(t0) + 0.95, -0.09), P(t0, y(t0) + 0.95, 0.09), P(t1, y(t1) + 0.95, 0.09), P(t1, y(t1) + 0.95, -0.09), UP, s.railMid); }
    } else if (s.noRail || s.balustrade) { /* 照片：沒有扶手 */ } else if (s.railMidR) rail(0.55); else if (s.railR) rail(hw - 0.3);
    else if (s.railL) rail(-hw + 0.15);
    else if (s.rails2) { rail(-hw + 0.3); rail(hw - 0.3); }
    else if (s.w > 5) { if (!s.rainbow) rail(0); rail(-hw + 0.3); rail(hw - 0.3); } else rail(hw - 0.15);
    if (s.clouds) for (let k = 1; k < n; k += 2) { // 階面上的淺藍雲朵（照片）
      const w0 = -hw + 0.8 + (((k * 37) % 11) / 10) * (s.w - 1.6), t = run * (k + 0.5) + landBefore(s, k), y1 = s.ha + (rise * (k + 1)) / n + 0.008, q = (a0, a1, c0, c1) => W.quad(P(t + c0, y1, w0 + a0), P(t + c0, y1, w0 + a1), P(t + c1, y1, w0 + a1), P(t + c1, y1, w0 + a0), UP, 0x8fd0e0);
      q(-0.5, 0.5, -0.06, 0.06); q(-0.25, 0.2, 0.06, 0.12);
    }
    if (s.brickWall) { // 上樓梯時左手邊：紅磚擋土牆＋白色水泥格框（brickFrom＝從第幾公尺開始有）
      const ww = -hw - 0.45, m = Math.round(s.L / 1.7), nn = [-s.uz, 0, s.ux], BR = 0xa4553f, WH = 0xe4ded2;
      // 12/16 樓梯移到路旁邊：牆頂要高過左邊的花臺，擋住高低差；白色水泥格框貼在牆上半段
      const G = Array.from({ length: m + 1 }, (_, i) => { const t = (s.L * i) / m, q = P(t, 0, ww - 1.1); return { t, lo: yT(t) - 1, top: Math.max(yT(t) + 1.6, hAt(q[0], q[2]) + 0.5) }; });
      for (let i = 0; i < m; i++) { const a = G[i], b = G[i + 1];
        W.quad(P(a.t, a.lo, ww + 0.25), P(b.t, b.lo, ww + 0.25), P(b.t, b.top, ww + 0.25), P(a.t, a.top, ww + 0.25), nn, BR, [0.75, 0.75, 1, 1]);
        W.quad(P(b.t, b.lo, ww - 0.25), P(a.t, a.lo, ww - 0.25), P(a.t, a.top, ww - 0.25), P(b.t, b.top, ww - 0.25), [s.uz, 0, -s.ux], BR, [0.75, 0.75, 1, 1]);
        W.quad(P(a.t, a.top, ww - 0.25), P(a.t, a.top, ww + 0.25), P(b.t, b.top, ww + 0.25), P(b.t, b.top, ww - 0.25), UP, 0xefe9dc);
        W.quad(P(a.t, a.top - 1.15, ww + 0.28), P(b.t, b.top - 1.15, ww + 0.28), P(b.t, b.top - 0.9, ww + 0.28), P(a.t, a.top - 0.9, ww + 0.28), nn, WH); }
      for (const g of G) W.quad(P(g.t - 0.14, g.top - 2.1, ww + 0.27), P(g.t + 0.14, g.top - 2.1, ww + 0.27), P(g.t + 0.14, g.top + 0.25, ww + 0.27), P(g.t - 0.14, g.top + 0.25, ww + 0.27), nn, WH);
      W.quad(P(0, G[0].lo, ww - 0.25), P(0, G[0].lo, ww + 0.25), P(0, G[0].top, ww + 0.25), P(0, G[0].top, ww - 0.25), dn, BR);
    }

  };
  T.stairs.filter((s) => !s.hidden).forEach(drawStair);
  { // 12/15 使用者照片：紅樓梯靠中正堂那一側是一格一格往下退的直角花台——白色馬賽克磚牆、紅色磁磚壓頂，裡面種樹（第一個平台那段留開口轉進小路）
    const s = T.stairs.find((q) => q.name === "司令台旁長樓梯");
    if (s) {
      const g = frame(s.a, s.b), sg = Math.sign(g.n[0] * -s.uz + g.n[1] * s.ux) || 1, hw = s.w / 2, yS = (t) => s.ha + (s.hb - s.ha) * stairFrac(s, t);
      const room = (t) => { for (let w = hw + 0.2; w < hw + 3; w += 0.2) { const x = s.a[0] + s.ux * t - s.uz * w, z = s.a[1] + s.uz * t + s.ux * w; if (C.buildings.some((b) => b.name === "中正堂" && inPoly(x, z, b.poly))) return w - hw - 0.35; } return 2; };
      const D = (w0, w1) => sg > 0 ? [w0, w1] : [-w1, -w0];
      for (const [t0, t1] of [[0, RED_LAND[0]], [RED_LAND[1], s.L]]) {
        const m = Math.max(1, Math.round((t1 - t0) / 1.25));
        for (let i = 0; i < m; i++) {
          const a = t0 + ((t1 - t0) * i) / m, b = t0 + ((t1 - t0) * (i + 1)) / m, W2 = Math.max(0.9, Math.min(2, room(a), room(b)));
          const top = yS(Math.min(b, s.L)) + 0.8, bot = Math.min(hAt(...[s.a[0] + s.ux * a - s.uz * (hw + W2), s.a[1] + s.uz * a + s.ux * (hw + W2)]), yS(a)) - 0.4;
          const [d0, d1] = D(hw + 0.02, hw + 0.02 + W2), [c0, c1] = D(hw - 0.02, hw + 0.06 + W2), [e0, e1] = D(hw + 0.14, hw - 0.1 + W2);
          box(g, a, b, bot, top, d0, d1, 0xeeebe4);                    // 白色馬賽克磚牆
          box(g, a - 0.04, b + 0.04, top, top + 0.1, c0, c1, 0x9a3b2e); // 紅磁磚壓頂
          box(g, a + 0.12, b - 0.12, top + 0.02, top + 0.12, e0, e1, 0x5f7f45); // 土、矮灌木
          const [r0, r1] = D(hw - 0.06 + W2, hw - 0.01 + W2), ST = 0xd7dbdc; // 12/16 使用者：外緣加欄杆擋起來
          for (const h of [0.5, 0.95]) box(g, a, b, top + h, top + h + 0.05, r0, r1, ST);
          for (const q of [a + 0.02, (a + b) / 2, b - 0.07]) box(g, q, q + 0.05, top + 0.1, top + 1, r0, r1, ST);
        }
      }
    }
  }
  const mkStair = (a, b, ha, hb, w, n, o = {}) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, ha, hb, w, n, L, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L, ...o }; };
  flush();
  /* ================= 12/14 影片：地下會議室入口、司令台屋頂樓梯、升旗台、復興坡花台矮牆 ================= */
  { // 地下會議室：樓梯底下一塊下沉的地坪，盡頭是暗色門口＋水泥雨遮（只做外觀）
    const s = T.stairs.find((q) => q.name === "地下會議室樓梯");
    if (s) { const P = (t, y, w) => [s.a[0] + s.ux * t - s.uz * w, y, s.a[1] + s.uz * t + s.ux * w], u = [s.ux, 0, s.uz], y0 = s.ha, t = -3.05;
      W.quad(P(t, y0, 1.5), P(t, y0, -1.5), P(t, y0 + 2.5, -1.5), P(t, y0 + 2.5, 1.5), u, 0x2d3236);
      W.quad(P(t - 0.05, y0 + 2.5, 1.6), P(t - 0.05, y0 + 2.5, -1.6), P(t - 0.05, y0 + 3.4, -1.6), P(t - 0.05, y0 + 3.4, 1.6), u, 0xd8d4cb);
      W.quad(P(t, y0 + 2.75, -1.7), P(t, y0 + 2.75, 1.7), P(t + 1.6, y0 + 2.75, 1.7), P(t + 1.6, y0 + 2.75, -1.7), DN, 0xbdb8ae); W.quad(P(t + 1.6, y0 + 3.05, -1.7), P(t + 1.6, y0 + 3.05, 1.7), P(t, y0 + 3.05, 1.7), P(t, y0 + 3.05, -1.7), UP, 0xd8d4cb);
      W.quad(P(t + 1.6, y0 + 2.75, -1.7), P(t + 1.6, y0 + 2.75, 1.7), P(t + 1.6, y0 + 3.05, 1.7), P(t + 1.6, y0 + 3.05, -1.7), u, 0xcfcac0); }
  }
  { const y = T.h(...rsAt(4.1, 4)) + 0.03, q = (t, w) => { const p = rsAt(t, w); return [p[0], y, p[1]]; }; for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) { const t = 3.4 + i * 0.35, w = 2.6 + j * 0.43; W.quad(q(t, w), q(t, w + 0.43), q(t + 0.35, w + 0.43), q(t + 0.35, w), UP, [0x9b7464, 0x8d695a, 0xa47d6c][(i * 2 + j) % 3]); } } // 第一個平台往小路的出口
  { // 12/16 照片「操場到中正堂的高度」：樓梯腳右邊到司令台是石砌擋土牆，上面一排白色水泥矮欄杆，牆後是司令台後方小路
    const f = frame(RED_WALL[0], RED_WALL[1]), top = T.h(...hallAt(0, 2.5)), m = Math.round(f.L / 1.1);
    box(f, 0, f.L, lift(10) - 0.6, top + 0.12, -0.22, 0.22, 0x8d8a80); box(f, 0, f.L, top + 0.12, top + 0.26, -0.28, 0.28, 0xd8d4cb); box(f, 0, f.L, top + 0.85, top + 1, -0.14, 0.14, 0xeeebe4);
    for (let i = 0; i <= m; i++) { const s = Math.max(0.1, Math.min(f.L - 0.1, (f.L * i) / m)); box(f, s - 0.1, s + 0.1, top + 0.2, top + 0.9, -0.1, 0.1, 0xeeebe4); }
  }
  // 12/15 使用者：司令台背面樓梯拿掉，後方小路整平留空間
  { // 升旗台（12/15 空拍圖淺藍框＋照片＋影片 IMG_7095）：跑道北側的白磁磚平台，背面一圈粉紅磁磚擋土牆＋矮牆；只有兩根旗桿（國旗在司令台）
    const f = frame(fgAt(0, 0), fgAt(1, 0)), sg = Math.sign(f.n[0] * 0.859 + f.n[1] * 0.513) || 1, zb = (s0, s1, y0, y1, d0, d1, col) => box(f, s0, s1, y0, y1, Math.min(sg * d0, sg * d1), Math.max(sg * d0, sg * d1), col);
    const y = lift(10.9), PK = 0xd99a8f, lo = 4.9, H = y + 0.9, WT = 0xe9e8e2, hd = y - 1.5, fl = SC.h + 0.3;
    zb(4.5, 4.8, lo, H, 7.6, 8.5, PK); zb(-0.3, 4.8, lo, H, 5.45, 5.65, PK); // 後段左側（5.6～7.6 是側樓梯的口）、前段背面
    { // 12/19 影片 IMG_7410／7411：後段底下架空——白磁磚厚簷、灰藍色方柱、置物櫃、黑色長窗、黃色冷氣
      zb(4.8, 9, lo, H, 8.2, 8.5, WT); zb(9, 18.1, hd, H, 8.2, 8.5, WT); zb(17.8, 18.1, hd, H, 5.5, 8.2, WT); zb(4.6, 18.2, H, H + 0.1, 8.12, 8.58, 0xcfcdc6); zb(17.72, 18.18, H, H + 0.1, 5.5, 8.12, 0xcfcdc6);
      zb(8.7, 9, lo, y - 0.1, 5.5, 8.2, WT); zb(9, 18.1, lo, y - 0.1, 5.5, 5.75, WT); zb(18.1, 22.3, lo, H, 5.5, 5.75, WT); zb(9, 17.8, y - 0.5, y - 0.05, 5.75, 8.2, 0xe4e3de);
      zb(9, 18.2, lo, fl, 5.7, 8.55, 0xd8cfbb); zb(18.2, 18.6, lo, fl - 0.15, 5.7, 8.9, 0xcfc6b2); zb(15.7, 18.2, lo, fl - 0.15, 8.55, 8.9, 0xcfc6b2);
      for (const [s, d, c] of [[17.75, 8.25, 0x626b80], [15.5, 8.25, 0x626b80], [12.6, 8.25, 0xcfcabd], [17.75, 6.05, 0x626b80]]) zb(s - 0.27, s + 0.27, fl, hd + 0.02, d - 0.27, d + 0.22, c);
      for (let s = 9; s < 15.6; s += 0.4) { const b = SC.road(59.3 - s) + 0.95; zb(s, s + 0.41, lo, b, 8.5, 8.72, WT); zb(s, s + 0.41, b, b + 0.08, 8.46, 8.78, 0xcfcdc6); } for (let s = 8.2; s < 15.8; s += 0.3) zb(s, s + 0.31, lo, SC.road(59.15 - s) + 0.03, 8.72, 9.3, 0xbdbab0); // 樓梯旁跟著往下的矮牆
      zb(9.3, 10.8, fl, fl + 2.3, 5.75, 5.8, 0x6e1f24); zb(11.2, 12.1, fl, fl + 2.1, 5.75, 5.82, 0x9a7b62); zb(12.6, 15.4, fl, fl + 1.5, 5.75, 6.15, 0xe3dcc2); for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) zb(12.7 + i * 0.39, 12.98 + i * 0.39, fl + 0.12 + j * 0.46, fl + 0.46 + j * 0.46, 6.15, 6.17, (i + j) % 4 ? 0xcfc5a4 : 0x4b4a44);
      for (const [a, b] of [[12.7, 15.3], [15.9, 17.3], [18.6, 21.6]]) { zb(a, b, fl + 2.1, fl + 2.8, 5.75, 5.8, 0x343a3d); for (let s = a; s <= b + 0.01; s += 0.45) zb(s - 0.03, s + 0.03, fl + 2.1, fl + 2.8, 5.8, 5.83, 0x8b8f8e); } zb(18.9, 19.7, fl + 1.2, fl + 1.75, 5.75, 6.1, 0xc9b458);
    }
    for (const [s0, s1, d0, d1] of [[0, 22, 1.8, 5.5], [4.8, 17.8, 5.5, 8.2]]) { const ns = Math.round((s1 - s0) / 1.2), nd = Math.round((d1 - d0) / 1.2), S = (i) => s0 + ((s1 - s0) * i) / ns, D = (i) => d0 + ((d1 - d0) * i) / nd, q = (s, d) => { const p = fgAt(s, d); return [p[0], y + 0.02, p[1]]; }; for (let i = 0; i < ns; i++) for (let j = 0; j < nd; j++) W.quad(q(S(i), D(j)), q(S(i + 1), D(j)), q(S(i + 1), D(j + 1)), q(S(i), D(j + 1)), UP, [0xf1efea, 0xe9e7e1, 0xf4f2ee][(i * 7 + j * 5) % 3]); } // 平台面：白方磁磚
    zb(22, 22.5, lo, y + 0.5, 1.75, 5.75, 0xe9e8e2); zb(21.95, 22.55, y + 0.5, y + 0.6, 1.7, 5.8, 0xcfcdc6); zb(-0.3, 0, lo, y + 0.5, 1.8, 5.5, PK); // 兩端
    for (const s of [1, 21]) { const p = fgAt(s, 2.3); W.geo(new THREE.CylinderGeometry(0.07, 0.1, 11, 7), 0xe4e6e6, M4(p[0], y + 5.5, p[1])); W.geo(new THREE.SphereGeometry(0.13, 8, 6), 0xd9b44a, M4(p[0], y + 11.05, p[1])); }
  }
  { // 12/15 使用者截圖黃線：粉紅磁磚矮牆＋金屬欄杆，從司令台背後沿小路、轉到莊敬樓前，接到升旗台（兩邊高低差也由這道牆擋住）
    const ST2 = 0xd7dbdc, yp = T.h(...hallAt(20, 2.4)) + 0.03, r3 = rng(1216);
    // 小路這一段的路面另外畫一片平的（底下的地形格子在牆邊往下掉）：咖啡紅磚
    for (let i = 0; i < 34; i++) for (let j = 0; j < 8; j++) { const s0 = 10.3 + i * 0.52, d0 = 0.55 + j * 0.47, q = (s, d) => { const p = hallAt(s, d); return [p[0], yp, p[1]]; }; W.quad(q(s0, d0), q(s0 + 0.52, d0), q(s0 + 0.52, d0 + 0.47), q(s0, d0 + 0.47), UP, [0x9b7464, 0x8d695a, 0xa47d6c, 0x94705f][Math.floor(r3() * 4)]); }
    for (let i = 0; i < ZJ_FENCE.length - 1; i++) {
      const f = frame(ZJ_FENCE[i], ZJ_FENCE[i + 1]), n = Math.max(1, Math.round(f.L / 1.8));
      for (let k = 0; k < n; k++) {
        const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, hs = []; for (const s of [s0, (s0 + s1) / 2, s1]) for (const d of [-1.1, 0, 1.1]) { const p = f.P(s, 0, d); hs.push(hAt(p[0], p[2])); }
        const top = (i === 0 ? Math.max(yp, ...hs) : Math.max(...hs)) + 0.45, lo2 = Math.min(...hs) - 0.4;
        box(f, s0, s1, lo2, top, -0.12, 0.12, 0xd99a8f); box(f, s0, s1, top, top + 0.07, -0.16, 0.16, 0xe9dfd2);
        box(f, s0, s0 + 0.06, top, top + 0.75, -0.03, 0.03, ST2); box(f, s1 - 0.06, s1, top, top + 0.75, -0.03, 0.03, ST2);
        for (const h of [0.35, 0.7]) box(f, s0, s1, top + h, top + h + 0.05, -0.025, 0.025, ST2);
      }
    }
  }
  { // 12/15 影片 7247 截圖：操場邊的擋土牆——白色方磁磚、紅色花格窗、頂上一圈水泥、再上面是綠色圍網；牆下是柏油路
    const lo = lift(LOW_H) - 0.5, top = lift(10) + 0.3, GN = 0x62b99c, CC = 0x92928d;
    for (let i = 0; i < LOW_WALL.length - 1; i++) {
      const f = frame(LOW_WALL[i], LOW_WALL[i + 1]), m = f.P(f.L / 2, 0, 1.5), lw = LOW_WALL, dl = i > 2 ? (f.n[0] * (lw[i][1] - lw[i + 1][1]) + f.n[1] * (lw[i + 1][0] - lw[i][0]) > 0 ? 1 : -1) : inPoly(m[0], m[2], LOW_ROAD) ? 1 : -1; // dl＝路的那一側
      const at = (d0, d1) => [Math.min(dl * d0, dl * d1), Math.max(dl * d0, dl * d1)];
      const deep = i > 0 ? 2.2 : 0; if (deep) { box(f, 0, f.L, lo - deep, lo, -0.15, 0.15, 0xe6e7e3); for (let s = 4.4; s < f.L - 1; s += 4.6) { if (i === 2 && s > 38 && s < 44.4) continue; const [a, b] = at(0.15, 0.3); box(f, s - 0.15, s + 0.15, lo - deep, lo, a, b, CC); } }
      if (i === 2) { // 12/19 影片 IMG_7414：操場地下室——兩排紅色花格窗、停車場口、牆腳白磁磚花台
        const [a, b] = at(0.14, 0.2), [c, d] = at(0.14, 0.24), win = (s0, s1, y, h) => { box(f, s0 - 0.12, s1 + 0.12, y - 0.12, y + h + 0.12, a, b, CC); box(f, s0, s1, y, y + h, c, d, 0x9c3328); };
        for (const s of [5, 9.6, 14.2, 18.8, 23.4, 28, 32.6, 42.2]) { win(s, s + 2.4, 7.95, 1.05); if (s > 18 && s < 38) win(s, s + 2.4, 5.85, 1); }
        { const [p, q] = at(0.1, 0.22), [u, v] = at(0.1, 0.9), g = 5.1; box(f, 38.3, 44.1, g - 0.5, g + 2.5, p, q, 0x24272a); box(f, 38, 44.4, g + 2.5, g + 2.95, u, v, CC); for (const s of [38, 44.1]) box(f, s, s + 0.3, g - 0.5, g + 2.5, p, at(0.1, 0.45)[1], CC); win(38.6, 40.8, 8.2, 0.8); }
        { const [p, q] = at(0.2, 0.95); for (let s = 20; s < 37; s += 2) { const e = f.P(s + 1, 0, dl * 1.4), y = hAt(e[0], e[2]); box(f, s, s + 2, y - 0.6, y + 0.4, p, q, 0xdedfd9); for (const k of [0.5, 1.4]) { const o = f.P(s + k, y + 0.7, dl * 0.58); W.geo(new THREE.IcosahedronGeometry(1, 1), k < 1 ? 0xa9cc4f : 0x8fb648, M4(o[0], o[1], o[2], 0, s + k, 0, 0.62, 0.5, 0.42)); } } }
      }
      if (i === 3) { // 12/19 影片 IMG_7409：從轉角往裡——棕色門、海報、一排水槽、長窗和兩個排風口、長雨遮、第二道門、紅色消防箱、深色長窗
        const g = SC.h, part = (s0, s1, y0, y1, d0, d1, c) => { const [p, q] = at(d0, d1); box(f, s0, s1, g + y0, g + y1, p, q, c); };
        for (const s of [1.3, 10.4]) { part(s - 0.1, s + 1.2, 0, 2.25, 0.12, 0.2, CC); part(s, s + 1.1, 0, 2.15, 0.14, 0.25, 0xa58672); }
        part(3.1, 4.7, 1.55, 2.45, 0.14, 0.2, 0x8fb4d6); part(3.7, 4.6, 1.7, 2.25, 0.2, 0.22, 0xe3a9c6);
        part(3.4, 9.4, 0.75, 0.9, 0.15, 0.75, 0xd5d2c8); part(3.4, 9.4, 0.9, 1.15, 0.15, 0.25, 0xe2dfd6); for (let s = 3.4; s <= 9.41; s += 0.75) part(s - 0.06, s + 0.06, 0, 0.75, 0.15, 0.7, 0xd5d2c8);
        part(3, 9.6, 2.85, 3.55, 0.14, 0.2, 0x3a4145); for (let s = 3; s < 9.7; s += 0.82) part(s - 0.03, s + 0.03, 2.85, 3.55, 0.2, 0.23, 0x8b8f8e);
        for (const s of [6.6, 8.2]) { const p = f.P(s, g + 3.2, dl * 0.42); W.geo(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 14).rotateX(Math.PI / 2), 0x8a6a55, M4(p[0], p[1], p[2], 0, Math.atan2(f.n[0], f.n[1]))); const q = f.P(s, g + 3.2, dl * 0.68); W.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 14).rotateX(Math.PI / 2), 0x2f2c2a, M4(q[0], q[1], q[2], 0, Math.atan2(f.n[0], f.n[1]))); }
        part(0.4, 12, 3.85, 3.95, 0.15, 1.15, 0xe9e4d4); for (let s = 1; s < 12; s += 2.1) part(s - 0.03, s + 0.03, 3.6, 3.85, 0.15, 0.95, 0xcbb776);
        part(12.4, 13.1, 0.35, 1.5, 0.15, 0.45, 0xa8322a); for (const [a, b] of [[15, 19], [23, 29], [31, 37.5]]) { part(a, b, 2.7, 3.3, 0.14, 0.2, 0x3a4145); for (let s = a; s <= b + 0.01; s += 0.6) part(s - 0.03, s + 0.03, 2.7, 3.3, 0.2, 0.23, 0x8b8f8e); } part(38, 38.8, 1.9, 2.4, 0.14, 0.5, 0xc9b458);
        { const y = g + 0.55, ring = SC.bed; flat(ring, y - 0.05, 0x86573f); // 大榕樹花台：灰色洗石子矮牆、落葉土
          ring.forEach((p, k) => { const e = frame(p, ring[(k + 1) % ring.length]); box(e, -0.12, e.L + 0.12, g - 0.5, y, -0.15, 0.15, 0xa9aba6); box(e, -0.14, e.L + 0.14, y, y + 0.07, -0.18, 0.18, 0xc3c4be); }); }
      }
      box(f, 0, f.L, lo, top - 0.7, -0.15, 0.15, 0xe6e7e3); box(f, -0.1, f.L + 0.1, top - 0.7, top, -0.2, 0.2, CC);
      for (let s = 4.4; s < f.L - 1; s += 4.6) { const [a, b] = at(0.15, 0.3); box(f, s - 0.15, s + 0.15, lo, top - 0.7, a, b, CC); } // 水泥柱
      if (i === 1) { const p = f.P(26.3, 0, dl * 1), g = hAt(p[0], p[2]), [a, b] = at(0.12, 0.2); box(f, 25.5, 27.1, g - 0.3, g + 2.45, a, b, CC); box(f, 25.65, 26.95, g - 0.3, g + 2.3, a, at(0.12, 0.25)[1], 0x6b4a3a); } // 12/19 影片 IMG_7417：轉角旁的棕色木門
      if (i === 1) for (const [s0, s1] of [[5.2, 7.8], [10.9, 13.2], [14.8, 16.8], [19.6, 21.2], [24, 25.2]]) { const [a, b] = at(0.14, 0.2), [c, d] = at(0.14, 0.24); box(f, s0 - 0.12, s1 + 0.12, lift(LOW_H) + 0.75, lift(LOW_H) + 1.95, a, b, CC); box(f, s0, s1, lift(LOW_H) + 0.87, lift(LOW_H) + 1.83, c, d, 0x9c3328); } // 紅色花格窗
      const n = Math.max(1, Math.round(f.L / 2.6)); for (let k = 0; k <= n; k++) { const s = (f.L * k) / n; box(f, s - 0.05, s + 0.05, top, top + 2.4, -0.05, 0.05, GN); }
      for (const h of [0.1, 0.85, 1.6, 2.35]) box(f, 0, f.L, top + h, top + h + 0.04, -0.02, 0.02, GN);
      for (let s = 0.45; s < f.L; s += 0.45) box(f, s - 0.01, s + 0.01, top, top + 2.35, -0.01, 0.01, GN);
    }
  }
  { // 12/15 使用者紅線：復興坡花台外緣擋起來——石砌擋土牆、紅磁磚壓頂、綠色圍網；路比操場高，只能從篤行樓門口的入口進操場
    const GN = 0x62b99c, rod = (a, b, c) => { const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = v.length(); W.geo(new THREE.CylinderGeometry(c, c, L, 5, 1, true), GN, new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), new THREE.Vector3(1, 1, 1))); }, r4 = rng(1217);
    for (const line of [SLOPE_UP, SLOPE_DN]) for (let i = 0; i < line.length - 1; i++) {
      const f = frame(line[i], line[i + 1]), n = Math.max(1, Math.round(f.L / 1.2)), Y = (s) => { const e = Math.max(0.05, Math.min(f.L - 0.05, s)), a = f.P(e, 0, 0.25), b = f.P(e, 0, -0.25), ha = hAt(a[0], a[2]), hb = hAt(b[0], b[2]); return { hi: Math.max(ha, hb) + 0.35, lo: Math.min(ha, hb) - 0.5 }; };
      if (i > 0) { const y = Y(0.1); box(f, -0.17, 0.17, y.lo - 0.4, y.hi - 0.1, -0.18, 0.18, 0x857f75); } // 轉角補一根石柱，兩段牆之間才不會有縫
      for (let k = 0; k < n; k++) {
        const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, A = Y(s0), B = Y(s1);
        if (line === SLOPE_DN && i === 0 && k > 3 && k < 8) A.lo = B.lo = 9.6; // 地下停車場入口：圍網底下是空的，門楣另外做
        for (const d of [0.15, -0.15]) { const c = 0.82 + r4() * 0.3, sd = Math.sign(d); W.quad(f.P(s0, A.lo, d), f.P(s1, B.lo, d), f.P(s1, B.hi, d), f.P(s0, A.hi, d), N3(f.n, sd), 0x9b958a, [c * 0.85, c * 0.85, c, c]); W.quad(f.P(s0, A.hi - 0.16, d * 1.35), f.P(s1, B.hi - 0.16, d * 1.35), f.P(s1, B.hi + 0.06, d * 1.35), f.P(s0, A.hi + 0.06, d * 1.35), N3(f.n, sd), 0xb35a4c); }
        W.quad(f.P(s0, A.hi + 0.06, 0.2), f.P(s1, B.hi + 0.06, 0.2), f.P(s1, B.hi + 0.06, -0.2), f.P(s0, A.hi + 0.06, -0.2), UP, 0xb35a4c);
        rod(f.P(s0, A.hi, 0), f.P(s0, A.hi + 1.3, 0), k % 2 ? 0.015 : 0.04); for (const h of [0.15, 0.7, 1.28]) rod(f.P(s0, A.hi + h, 0), f.P(s1, B.hi + h, 0), 0.018);
        for (const u of [0.33, 0.67]) { const s = s0 + (s1 - s0) * u, y = A.hi + (B.hi - A.hi) * u; rod(f.P(s, y, 0), f.P(s, y + 1.28, 0), 0.01); }
      }
    }
  }
  { // 12/15 照片：篤行樓門口、從復興坡進操場的入口。左到右（從操場看）：百葉箱、平的入口、公佈欄、5 階台階、紅磁磚矮牆
    const f = frame(slAt(0, 0), slAt(1, 0)), sg = Math.sign(f.n[0] * 0.8282 + f.n[1] * 0.5605) || 1, y = lift(10), CC = 0xa9aaa5, DC = 0x85867f;
    const b = (t0, t1, d0, d1, y0, y1, col) => box(f, t0, t1, y0, y1, Math.min(sg * d0, sg * d1), Math.max(sg * d0, sg * d1), col);
    { // 12/16 使用者照片：柏油小路跟復興坡一起往下，左邊 5 階方磚台階跟著變矮，到公佈欄前就跟操場一樣平
      const q = (t, d, h) => { const p = slAt(t, d); return [p[0], h, p[1]]; }, o = slAt(0, 0), n = slAt(0, 1), out = [n[0] - o[0], 0, n[1] - o[1]], TL = [0xc9c4ba, 0xbfbab0, 0xd0cbc1], Y = (t, k) => y + ((gateS(t) - y) * k) / 5;
      for (let i = 0; i < 12; i++) { const a = 2.7 + i * 0.575, c = a + 0.575;
        W.quad(q(a, 2.9, gateS(a) + 0.012), q(c, 2.9, gateS(c) + 0.012), q(c, 4.5, gateS(c) + 0.012), q(a, 4.5, gateS(a) + 0.012), UP, 0x8f8f92);
        for (const d of [4.5, 4.9]) W.quad(q(a, d, gateS(a) + 0.012), q(c, d, gateS(c) + 0.012), q(c, d + 0.4, gateS(c) + 0.012), q(a, d + 0.4, gateS(a) + 0.012), UP, TL[(i * 5 + (d > 4.6 ? 1 : 0)) % 3]);
        for (let k = 5; k >= 1; k--) { const d = 5.3 + (5 - k) * 0.4; // 第 k 階的立面，下面接低一階的踏面
          W.quad(q(a, d, Y(a, k - 1) - 0.05), q(c, d, Y(c, k - 1) - 0.05), q(c, d, Y(c, k) + 0.012), q(a, d, Y(a, k) + 0.012), out, 0xa9a59b);
          if (k > 1) W.quad(q(a, d, Y(a, k - 1) + 0.012), q(c, d, Y(c, k - 1) + 0.012), q(c, d + 0.4, Y(c, k - 1) + 0.012), q(a, d + 0.4, Y(a, k - 1) + 0.012), UP, TL[(i + k) % 3]); } }
    }
    { // 紅磁磚矮牆＋水泥壓頂，跟著台階往下斜
      const V = (a, d, h) => { const p = slAt(a, d); return [p[0], h, p[1]]; }, N = (a, d) => { const p = slAt(a, d), o = slAt(0, 0); return [p[0] - o[0], 0, p[1] - o[1]]; }, T0 = gateS(2.5) + 0.6, T1 = y + 0.75, d0 = 4.55, d1 = 7.3;
      const pr = (a0, a1, e, lo, hi, col) => { const L = lo === null ? y - 0.6 : T0 + lo, R = lo === null ? y - 0.6 : T1 + lo; for (const [a, s] of [[a0, -1], [a1, 1]]) W.quad(V(a, d0 - e, L), V(a, d1 + e, R), V(a, d1 + e, T1 + hi), V(a, d0 - e, T0 + hi), N(s, 0), col); for (const [d, l, h, s] of [[d0 - e, L, T0 + hi, -1], [d1 + e, R, T1 + hi, 1]]) W.quad(V(a0, d, l), V(a1, d, l), V(a1, d, h), V(a0, d, h), N(0, s), col); W.quad(V(a0, d0 - e, T0 + hi), V(a1, d0 - e, T0 + hi), V(a1, d1 + e, T1 + hi), V(a0, d1 + e, T1 + hi), UP, col); };
      pr(2.32, 2.72, 0, null, 0, 0xa84f42); pr(2.24, 2.8, 0.06, 0, 0.16, CC);
    }
    b(0.4, 2.45, 4.6, 7, y - 0.6, y + 0.95, 0x7f9a5c); b(2.3, 3.4, 4.6, 7.5, y - 0.6, y + 0.02, 0x5f9c7c); // 墊在地形切口底下，牆兩端不會透出白底
    // 公佈欄：水泥花台底座、兩根柱子、海報、微彎的水泥頂
    b(9.9, 12.7, 4.8, 6.5, y - 0.4, y + 0.85, CC); b(10.1, 12.5, 4.95, 5.5, y + 0.85, y + 0.95, 0x6f9350);
    for (const s of [10, 12.25]) b(s, s + 0.35, 5.45, 6.05, y + 0.85, y + 2.95, CC);
    b(10.35, 12.25, 5.65, 5.8, y + 1.25, y + 2.7, 0xd8d6cf); [[10.45, 0x3d6fae], [10.83, 0xd9573f], [11.21, 0xf4f1ea], [11.59, 0x8fd0b8], [11.97, 0xf4f1ea]].forEach(([s, c]) => { b(s, s + 0.33, 5.8, 5.83, y + 1.4, y + 2.5, c); b(s, s + 0.33, 5.62, 5.65, y + 1.4, y + 2.5, c); });
    for (let k = 0; k < 8; k++) { const a = 9.4 + k * 0.48, up = 0.28 * Math.sin((k + 0.5) / 8 * Math.PI); b(a, a + 0.49, 4.7, 6.9, y + 2.92 + up, y + 3.2 + up, DC); }
    // 百葉箱（水泥方箱、兩片深色百葉）
    b(18, 19.6, 5.6, 6.8, y - 0.6, y + 2.2, CC); for (const s of [18.2, 18.95]) { b(s, s + 0.48, 6.8, 6.84, y + 0.3, y + 1.9, 0x3d3d3a); for (let k = 0; k < 8; k++) b(s, s + 0.48, 6.84, 6.88, y + 0.38 + k * 0.19, y + 0.44 + k * 0.19, 0x5d5c57); }
    // 不鏽鋼ㄇ字欄：路邊兩側各一座，中間留開口
    for (const [s0, s1] of [[3, 4.2], [8.3, 9.5], [12.95, 13.95], [16.5, 17.5]]) { const g0 = slAt(s0, 3.05), g1 = slAt(s1, 3.05), a = hAt(...g0), c = hAt(...g1), p = (g, h) => [g[0], h, g[1]], tube = (u, v) => { const w = new THREE.Vector3(...v).sub(new THREE.Vector3(...u)), L = w.length(); W.geo(new THREE.CylinderGeometry(0.035, 0.035, L, 6, 1, true), 0xd7dbdc, new THREE.Matrix4().compose(new THREE.Vector3(...u).addScaledVector(w, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), w.clone().normalize()), new THREE.Vector3(1, 1, 1))); }; tube(p(g0, a - 0.1), p(g0, a + 0.95)); tube(p(g1, c - 0.1), p(g1, c + 0.95)); tube(p(g0, a + 0.95), p(g1, c + 0.95)); tube(p(g0, a + 0.25), p(g1, c + 0.25)); }
  }
  { // 12/18 使用者照片：自強樓、篤行樓前面的平台——石砌擋土牆、公佈欄、沿東牆的綠色玻璃雨遮、平台邊的小東西
    const rs = rng(1218), ST = [0x83807a, 0x75726c, 0x918d86], Z = frame(zqAt(0, 0), zqAt(1, 0)), D = frame(dxAt(0, 0), dxAt(1, 0)), yz = lift(ZQ_H), yd = lift(DX_H);
    const stones = (a, b, lo, hi, cap = 0xaaa59a) => { // 亂石砌牆＋水泥壓頂；lo 可以是沿牆的函式
      const f = frame(a, b), L0 = typeof lo === "function" ? lo : () => lo, m = Math.max(1, Math.round(f.L / 2));
      for (let i = 0; i < m; i++) { const s0 = (f.L * i) / m, s1 = (f.L * (i + 1)) / m, y0 = Math.min(L0(s0), L0(s1)) - 0.3; box(f, s0, s1, y0, hi, -0.14, 0.14, 0x68655f);
        for (const g of [f, frame(b, a)]) { const r = g === f ? [s0, s1] : [f.L - s1, f.L - s0]; for (let y = y0, k = 0; y < hi - 0.06; y += 0.4, k++) for (let s = r[0] - (k % 2) * 0.35; s < r[1]; s += 0.72) { const p = Math.max(r[0], s + 0.03), q = Math.min(r[1], s + 0.69); if (q - p > 0.1) rect(g, p, q, y + 0.03, Math.min(hi, y + 0.37), 0.15, ST[Math.floor(rs() * 3)]); } } }
      box(f, -0.16, f.L + 0.16, hi, hi + 0.1, -0.2, 0.2, cap);
    };
    // 自強樓：樓梯右邊的擋土牆（越往上坡越矮）、左邊草地前的擋土牆
    stones(ZQ_EDGE[0], ZQ_EDGE[1], (s) => zqRoad(1.2 + s), yz + 0.2); stones(zqAt(7.85, 3.05), ZQ_EDGE[2], zqRoad(8), yz + 0.2);
    for (let i = 5; i < ZQ_EDGE.length - 1; i++) { const a = ZQ_EDGE[i], b = ZQ_EDGE[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; // 使用者紅線：高台草地外緣的石牆，牆腳跟著外面的地
      stones(a, b, (s) => Math.min(...[-0.6, 0.6].map((k) => hAt(a[0] + ((b[0] - a[0]) * s) / L + n[0] * k, a[1] + ((b[1] - a[1]) * s) / L + n[1] * k))), yz + 0.22, 0x96746a); }
    { const RS = 0x96746a; stones(ZQ_EDGE[4], ZQ_EDGE[5], (s) => zqRoad(13 + s), yz + 0.22, RS); box(Z, 12.81, 13.09, zqRoad(13) - 0.4, yz + 0.22, 1, 3.15, 0xaaa69b); for (let k = 0; k < 4; k++) box(Z, 12.76, 13.14, yz + 0.22, yz + 0.34, 0.98 + k * 0.55, 1.49 + k * 0.55, k % 2 ? RS : 0xa58379); } // 影片：樓梯左邊是抹平的水泥牆、紅褐色石塊壓頂，牆頂跟後面草地差不多高
    for (const [f, s, y, e] of [[Z, 11.01, yz, -54], [D, 11.69, yd, -52.4]]) box(f, s, s + 0.38, y - 0.2, y + 0.13, e, 0.02, 0xd2cec3); // 走廊外一條淺色緣石（走廊和水泥地之間的小階）
    for (let d = -3; d > -50; d -= 5.2) { box(Z, 11.95, 12.55, yz + 0.005, yz + 0.025, d - 0.3, d + 0.3, 0x3f4241); for (let k = 0; k < 5; k++) box(Z, 11.98, 12.52, yz + 0.025, yz + 0.04, d - 0.27 + k * 0.13, d - 0.23 + k * 0.13, 0x9ba09f); } // 一格格方形鐵柵
    box(Z, 1, 7.6, yz - 0.3, yz + 0.22, 0.02, 0.75, 0xb06a55); box(Z, 1.1, 7.5, yz + 0.22, yz + 0.26, 0.05, 0.65, 0x6f8f4c); // 牆腳紅磚小花圃
    for (const [s, k] of [[4.9, 0.62], [5.7, 0.7], [6.4, 0.55]]) { const p = Z.P(s, 0, 0.6); W.geo(new THREE.IcosahedronGeometry(1, 1), [0x4f7d45, 0x5a8a4a][Math.round(k * 10) % 2], M4(p[0], yz + 0.25 + k * 0.75, p[2], 0, s, 0, k, k * 1.05, k)); } // 照片：白牆前一叢圓灌木
    // 篤行樓：樓梯左邊、沿平台外緣一路往西的擋土牆
    const RC2 = 0x9c7a6c; stones(dxAt(14.55, 1.1), DX_EDGE[2], dxRoad(14.5), yd + 0.06, RC2); stones(DX_EDGE[2], DX_EDGE[3], (s) => dxRoad(14.5 + s), yd + 0.06, RC2); // 影片：樓梯左邊石牆、紅褐色壓頂，跟平台差不多高
    stones(DX_EDGE[3], dxAt(19, -12), 9.7, yd + 0.06); stones(dxAt(19, -12), DX_EDGE[4], 9.7, yd - 0.02, 0x8d887c); // 往下的草地那一側
    for (const [s, k, d] of [[19.9, 0.34, 0.2], [20.7, 0.5, 0.35], [21.5, 0.26, 0.2], [23.3, 0.22, 0.25]]) { const p = D.P(s, 0, APRON.b(s) - d), y = hAt(p[0], p[2]); W.geo(new THREE.IcosahedronGeometry(1, 1), 0xb3a794, M4(p[0], y + k * 0.2, p[2], 0, s * 2, 0, k * 1.5, k * 0.65, k)); } // 照片：水泥平台和草地交界的幾顆大石頭
    stones(dxAt(9.44, 1.5), dxAt(9.44, 0.1), dxRoad(9.5), yd + 0.12); // 樓梯右邊石砌矮牆
    for (let i = 0; i < 24; i++) { const p = D.P(16.9 + rs() * 1.8, 0, -13 - i * 1.15 - rs() * 0.6), k = 0.16 + rs() * 0.2; W.geo(new THREE.IcosahedronGeometry(1, 0), [0x7d7266, 0x8f8577, 0x6b645b][i % 3], M4(p[0], yd + k * 0.3, p[2], 0, rs() * 6, 0, k * 1.3, k * 0.75, k)); } // 三樓照片：第二塊平台外側草地上擺的石頭
    // 公佈欄：不鏽鋼框、一格一格的海報
    box(D, 2.6, 9.1, yd + 0.95, yd + 2.15, 0, 0.12, 0x9fa5a6); for (let i = 0; i < 5; i++) { const s = 2.75 + i * 1.26; rect(D, s, s + 1.14, yd + 1.05, yd + 2.05, 0.13, 0x3e4d4a); for (let k = 0; k < 4; k++) rect(D, s + 0.08 + k * 0.26, s + 0.29 + k * 0.26, yd + 1.2 + (k % 2) * 0.06, yd + 1.9, 0.14, [0xd5e8dc, 0xf1eee2, 0xcfe0ea][(i + k) % 3]); }
    // 雨遮：從樓梯口沿東牆一節一節接到風雨走廊
    const GT = 0x7cc7ad, GU = 0x5fa78e, SS = 0xd0d5d6, ys = [[0, 2.6, yd + 3.15], [2.6, 5.4, yd + 2.95], [5.4, 8.2, yd + 2.8], [8.2, 14.6, yd + 2.75]];
    for (const [s0, s1, y] of ys) {
      const q = (s, d, e) => D.P(s, y + e, d), a = s0 - 0.15;
      W.quad(q(a, 0.05, 0.3), q(s1, 0.05, 0.3), q(s1, 1.5, 0.22), q(a, 1.5, 0.22), UP, GT); W.quad(q(a, 1.5, 0.22), q(s1, 1.5, 0.22), q(s1, 2.2, -0.05), q(a, 2.2, -0.05), [D.n[0] * 0.5, 0.85, D.n[1] * 0.5], GT);
      W.quad(q(a, 0.05, 0.28), q(s1, 0.05, 0.28), q(s1, 1.5, 0.2), q(a, 1.5, 0.2), DN, GU); W.quad(q(a, 1.5, 0.2), q(s1, 1.5, 0.2), q(s1, 2.2, -0.07), q(a, 2.2, -0.07), DN, GU);
      box(D, a, s1, y - 0.12, y - 0.03, 2.12, 2.2, GU); for (let s = s0 + 0.05; s <= s1; s += 1.3) box(D, s - 0.025, s + 0.025, y + 0.1, y + 0.17, 0.05, 1.9, SS);
      for (const s of s1 > 13 ? [s0 + 0.1, s1 - 0.15] : [s0 + 0.1]) { const p = D.P(s, 0, 2.02), g = dxRoad(s) - 0.1; W.geo(new THREE.CylinderGeometry(0.055, 0.055, y - g, 8), SS, M4(p[0], (y + g) / 2, p[2])); }
    }
    { const p = D.P(14.3, 0, -0.1), y = yd + 2.95; W.geo(new THREE.CylinderGeometry(0.055, 0.055, y - yd, 8), SS, M4(p[0], (y + yd) / 2, p[2])); }
    for (let i = 0; i < 8; i++) { const p = D.P(14.9 + i * 0.46, 0, 0.2 + rs() * 0.7), k = 0.2 + rs() * 0.16; W.geo(new THREE.IcosahedronGeometry(1, 0), [0x5f9a4a, 0x86b058, 0x4f7d45][i % 3], M4(p[0], dxRoad(14.9 + i * 0.46) + 0.32 + k * 0.5, p[2], 0, rs() * 6, 0, k * 1.2, k * 1.1, k * 1.2)); } // 樓梯左邊花台的矮植物
    for (let d = -2.2; d > -44; d -= 5) { box(D, 12.2, 12.8, yd + 0.005, yd + 0.025, d - 0.45, d + 0.45, 0x3f4241); for (let k = 0; k < 6; k++) box(D, 12.23, 12.77, yd + 0.025, yd + 0.04, d - 0.4 + k * 0.15, d - 0.36 + k * 0.15, 0x9ba09f); } // 走廊前水泥地的鐵柵
  }
  { // 女生宿舍門口（照片）：咖啡色雙開鐵門、兩根門柱、藍色門牌。12/15 使用者：只留門口，旁邊不做圍牆和柵欄
    const BR = 0x7d664c, f = frame(...DORM_WALL[0]), y = Math.max(...[0, f.L / 2, f.L].map((s) => { const p = f.P(s, 0, 0); return hAt(p[0], p[2]); }));
    for (const s of [-0.2, f.L + 0.2]) box(f, s - 0.25, s + 0.25, y - 0.5, y + 2.3, -0.25, 0.25, 0xb3b1a8);
    for (const h of [0.15, 1.1, 1.9]) box(f, 0.05, f.L - 0.05, y + h, y + h + 0.07, -0.03, 0.03, BR);
    for (let s = 0.12; s < f.L; s += 0.2) box(f, s - 0.02, s + 0.02, y + 0.1, y + 2.1, -0.02, 0.02, BR);
    box(f, f.L / 2 - 0.05, f.L / 2 + 0.05, y + 0.05, y + 2.15, -0.05, 0.05, BR);
    const out = f.n[0] * 0.476 - f.n[1] * 0.879 > 0 ? 1 : -1; box(f, -0.38, -0.02, y + 0.9, y + 1.8, Math.min(out * 0.25, out * 0.31), Math.max(out * 0.25, out * 0.31), 0x2f7fb5);
  }
  { // 風雨走廊：一節一節的綠色棚頂（細鋼柱、淺弧形頂），跟著坡往上墊高
    const GR = 0x6fae8f, GD = 0x4f8c72, ST = 0x9c9586, hw = 1.6;
    for (let i = 0; i < COVERWAY.length - 1; i++) {
      const A = COVERWAY[i], Bq = COVERWAY[i + 1], f = frame(A, Bq), n = Math.max(1, Math.round(f.L / 3.6)), bl = f.L / n;
      for (let k = 0; k < n; k++) {
        const s0 = k * bl, s1 = (k + 1) * bl, m = f.P((s0 + s1) / 2, 0, 0), y = hAt(m[0], m[2]) + 2.6;
        for (const s of [s0 + 0.1, s1 - 0.1]) for (const d of [-hw + 0.1, hw - 0.1]) { const p = f.P(s, 0, d); W.geo(new THREE.CylinderGeometry(0.05, 0.05, y - hAt(p[0], p[2]) + 0.1, 6), 0xc9ced0, M4(p[0], (y + hAt(p[0], p[2])) / 2, p[2])); }
        const ov = i === 0 && k === 0 ? 0 : 0.25; // 每節頂往前多伸一點，前後兩節疊在一起
        W.quad(f.P(s0 - ov, y, -hw - 0.2), f.P(s1, y, -hw - 0.2), f.P(s1, y + 0.45, 0), f.P(s0 - ov, y + 0.45, 0), [-f.n[0] * 0.6, 0.8, -f.n[1] * 0.6], GR);
        W.quad(f.P(s0 - ov, y + 0.45, 0), f.P(s1, y + 0.45, 0), f.P(s1, y, hw + 0.2), f.P(s0 - ov, y, hw + 0.2), [f.n[0] * 0.6, 0.8, f.n[1] * 0.6], GR);
        W.quad(f.P(s1, y - 0.02, hw + 0.2), f.P(s1, y + 0.43, 0), f.P(s0 - ov, y + 0.43, 0), f.P(s0 - ov, y - 0.02, hw + 0.2), DN, GD); W.quad(f.P(s1, y + 0.43, 0), f.P(s1, y - 0.02, -hw - 0.2), f.P(s0 - ov, y - 0.02, -hw - 0.2), f.P(s0 - ov, y + 0.43, 0), DN, GD);
        box(f, s0, s1, y - 0.12, y, -hw - 0.2, -hw - 0.1, GD); box(f, s0, s1, y - 0.12, y, hw + 0.1, hw + 0.2, GD);
      }
    }
  }
  { // 12/15 照片：車道靠行政大樓那側的擋土牆＝黑色亂石砌、上面壓一排厚石塊，轉角稍微圓一點；牆頂跟著高的那側緩緩往上
    const rnd = rng(1215), CAP = 0x8f8b82;
    { // 12/16 使用者紅線：整道牆一條弧線。每個點用前後平均的方向往兩側推，轉彎處沒有稜角、也沒有縫；人字梯頂平台那裡留開口
      const lo = lift(14.9) - 0.4, hi = lift(17) + 0.3, h = 0.28, C0 = QX_CURVE, a0 = qxAt(QX_TOP[0], 0), a1 = qxAt(QX_TOP[1], 0);
      const run = (P, bed = false) => {
        const R = P.map((p, i) => { const q0 = P[Math.max(0, i - 1)], q1 = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), n = [-(q1[1] - q0[1]) / L, (q1[0] - q0[0]) / L], at = (d, y) => [p[0] + n[0] * d, y, p[1] + n[1] * d], g = (d) => hAt(p[0] + n[0] * d, p[1] + n[1] * d); return { n, at, low: g(0.6), top: Math.max(g(-0.6), g(0.6), p[1] < -30 ? lift(17) : 0) + 0.3 }; }); if (bed) R.forEach((r, i) => (r.top = qxBedAt(...P[i]) + 0.22)); // 靠彩虹大樓梯那一段：牆頂跟著花台的斜坡
        for (let i = 0; i < R.length - 1; i++) {
          const A = R[i], B = R[i + 1]; if (!bed && A.top - A.low < 0.6 && B.top - B.low < 0.6) continue;
          const N = [A.n[0] + B.n[0], 0, A.n[1] + B.n[1]], up = [-N[0], 0, -N[2]], y = (r, v) => r.low - 0.4 + (r.top - r.low + 0.4) * v;
          for (let k = 0; k < 4; k++) { const c = 0.72 + rnd() * 0.42, v0 = k / 4, v1 = (k + 1) / 4; W.quad(A.at(0.24, y(A, v0)), B.at(0.24, y(B, v0)), B.at(0.24, y(B, v1)), A.at(0.24, y(A, v1)), N, [0x8d8473, 0x7d7568, 0x98907c][Math.floor(rnd() * 3)], [c, c, c, c]); } // 12/16 照片：灰褐色亂石
          W.quad(A.at(0.34, A.top + h), B.at(0.34, B.top + h), B.at(-0.34, B.top + h), A.at(-0.34, A.top + h), UP, CAP);
          W.quad(A.at(0.34, A.top - 0.04), B.at(0.34, B.top - 0.04), B.at(0.34, B.top + h), A.at(0.34, A.top + h), N, CAP, [0.85, 0.85, 0.95, 0.95]);
          W.quad(A.at(-0.34, A.top - 0.6), B.at(-0.34, B.top - 0.6), B.at(-0.34, B.top + h), A.at(-0.34, A.top + h), up, CAP, [0.8, 0.8, 0.95, 0.95]);
        }
        for (const [r, q] of [[R[0], R[1]], [R[R.length - 1], R[R.length - 2]]]) { const a = r.at(0, 0), b = q.at(0, 0); if (r.top - r.low > 0.6) W.quad(r.at(-0.34, r.low - 0.4), r.at(0.34, r.low - 0.4), r.at(0.34, r.top + h), r.at(-0.34, r.top + h), [a[0] - b[0], 0, a[2] - b[2]], CAP); }
      };
      run([...C0.filter((p) => p[0] < a0[0] - 0.2), a0], true); run([a1, ...C0.filter((p) => p[0] > a1[0] + 0.2)]);
      { // 花台的土：外緣跟石牆、內緣跟石板廣場，一格一格斜上去；靠樓梯那一頭和廣場那一側露出水泥牆（照片）
        const O = QX_WALL2, I = QX_BED_IN, SOIL = 0x8a7a58, GR = 0x6f8f4c, cut = (P) => P.flatMap((p, k) => { const q = P[k + 1]; if (!q) return [p]; const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]))); return Array.from({ length: n }, (_, j) => [p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n]); });
        const R = [...O, ...cut(I.slice().reverse())];
        terrace(R, (x, z) => qxBedAt(x, z) + 0.1, (x, z) => (z < -32.5 ? SOIL : GR)); // 12/18：一層一層平的
        stepWall(O[O.length - 1], I[I.length - 1], lo, (x, z) => qxBedAt(x, z) + 0.25, 0.4); // 樓梯旁的洗石子牆，一層一層往上，每層一盞小燈（12/18 照片）
      }
      const IN = [QX_WALL2[0], ...QX_BED_IN]; for (let i = 0; i < IN.length - 1; i++) { const f = frame(IN[i], IN[i + 1]); box(f, 0, f.L, Math.min(qxBedH(IN[i][1]), qxBedH(IN[i + 1][1])) - 0.3, lift(17) + 0.35, -0.14, 0.14, 0xd8d2c5); } // 靠廣場那一邊的矮緣石
    }
    { // 人字形樓梯：頂端一小塊方形平台；朝車道那一面是一整片三角形磨石子牆（兩段樓梯從兩頭往中間爬）
      const TZ = 0x8e8e8a, y1 = lift(17), y0 = lift(14.9) - 0.9, yb = lift(14.9), [s0, s1] = QX_TOP, V = (s, d, y) => { const p = qxAt(s, d); return [p[0], y, p[1]]; }, F = [-0.5791, 0, 0.8153], D = 2.07;
      W.quad(V(s0, -1.75, y1 + 0.03), V(s1, -1.75, y1 + 0.03), V(s1, D, y1 + 0.03), V(s0, D, y1 + 0.03), UP, 0xa6a6a1);
      const face = (a, b, ya, yc) => W.quad(V(a, D, y0), V(b, D, y0), V(b, D, yc), V(a, D, ya), F, TZ, [0.9, 0.9, 1, 1]);
      face(s0 - 3.15, s0, yb, y1); face(s0, s1, y1, y1); face(s1, s1 + 3.15, y1, yb);
      for (const [s, g] of [[s0, -1], [s1, 1]]) W.quad(V(s, -1.75, y0), V(s, D, y0), V(s, D, y1), V(s, -1.75, y1), [0.8153 * g, 0, 0.5791 * g], TZ);
    }
  }  { // 12/19 使用者照片「社會科樓梯」：復興大樓面向中正堂這一面整排——石砌紅磚壓頂花台、中間一座樓梯、一樓白牆門窗、藍綠色玻璃雨遮、藤蔓小屋
    const r = rng(1218), g = lift(SIDE_H), soil = lift(FX_PLANTER_H) + 0.03, top = lift(FX_PLANTER_H) + 0.45, A = FX_ST.s - FX_ST.w / 2, Z = FX_ST.s + FX_ST.w / 2, HUT_W = 8.6;
    const V = (s, d, y) => { const p = fxAt(s, d); return [p[0], y, p[1]]; }, floor = (s0, s1, d0, d1, y, c) => W.quad(V(s0, d0, y), V(s1, d0, y), V(s1, d1, y), V(s0, d1, y), UP, c);
    // 亂石牆：淺色灰縫、深色不規則石塊；brick＝上面三層紅白磚和紅磚壓頂
    const stone = (f, t, brick = true) => {
      const tS = brick ? t - 0.46 : t, gy = (s) => { const p = f.P(s, 0, 0.8); return hAt(p[0], p[2]); }, n = Math.max(1, Math.ceil(f.L / 2)), CW = 0.62, CH = 0.44, cols = Math.ceil(f.L / CW);
      let lo = Infinity; for (let k = 0; k < n; k++) { const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, b = Math.min(gy(s0), gy(s1)) - 0.6; lo = Math.min(lo, b); box(f, s0, s1, Math.min(b, tS - 0.3), tS, -0.2, 0.16, 0x99958c); }
      const rows = Math.ceil((tS - lo) / CH), J = Array.from({ length: cols + 1 }, () => Array.from({ length: rows + 1 }, () => [(r() - 0.5) * 0.3, (r() - 0.5) * 0.24])), pt = (i, j) => [i === 0 ? 0 : i === cols ? f.L : i * CW + J[i][j][0], j === 0 ? tS : Math.min(tS, tS - j * CH + J[i][j][1])];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const c = [pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j), pt(i, j)], m = [0, 1].map((k) => c.reduce((a, q) => a + q[k] / 4, 0)); if (Math.max(c[2][1], c[3][1]) < gy(m[0]) - 0.1) continue; W.quad(...c.map((q) => f.P(m[0] + (q[0] - m[0]) * 0.88, m[1] + (q[1] - m[1]) * 0.88, 0.175)), N3(f.n), [0x66645f, 0x75716a, 0x827b70, 0x5d6063, 0x706a60, 0x7c7a76][Math.floor(r() * 6)]); }
      if (!brick) return box(f, -0.02, f.L + 0.02, t, t + 0.08, -0.24, 0.2, 0xa5a198);
      box(f, 0, f.L, tS, t, -0.2, 0.16, 0x8f8a82); for (let k = 0; k < 3; k++) for (let s = k % 2 ? -0.22 : 0; s < f.L; s += 0.46) { const a = Math.max(0, s + 0.015), b = Math.min(f.L, s + 0.445); if (b - a > 0.05) rect(f, a, b, tS + k * 0.153 + 0.012, tS + k * 0.153 + 0.141, 0.17, r() < 0.38 ? 0xb9503c : [0xbfb3a4, 0xb0a698, 0xc9beb0][Math.floor(r() * 3)]); }
      box(f, -0.04, f.L + 0.04, t, t + 0.1, -0.27, 0.24, 0xb5573f);
    };
    const D = FX_PLANTER_D; const FC = -0.5, FD = fxFront(FC); stone(frame(fxAt(HUT_W, fxFront(HUT_W)), fxAt(FC, FD)), soil + 0.06, false); stone(frame(fxAt(FC, FD), fxAt(FC, 4.9)), soil + 0.06, false); stone(frame(fxAt(A, D), fxAt(HUT_W, fxFront(HUT_W))), top); stone(frame(fxAt(FX_END, D), fxAt(Z, D)), top);
    stone(frame(fxAt(A, 1.25), fxAt(A, D)), top); stone(frame(fxAt(Z, D), fxAt(Z, 1.25)), top); stone(frame(fxAt(FX_END, 0), fxAt(FX_END, D)), top);
    for (const [a, b] of [[5.4, A], [Z, FX_END]]) { W.quad(V(a, 1.25, soil), V(b, 1.25, soil), V(b, fxFront(b), soil), V(a, fxFront(a), soil), UP, 0x6f8f4c); floor(a, b, 0, 1.25, soil + 0.02, 0xb9b5ab); }
    W.quad(V(0.05, 0, soil), V(5.4, 0, soil), V(5.4, 4.9, soil), V(0.05, 4.9, soil), UP, 0x6f8f4c); W.quad(V(FC, 4.9, soil), V(5.4, 4.9, soil), V(5.4, fxFront(5.4), soil), V(FC, FD, soil), UP, 0x6f8f4c); floor(A, Z, 0, 0.95, soil, 0xb9b5ab);
    // 一樓：整面白牆（走廊外面是實牆），門一個、兩旁各一扇窗為一組，中間是素面凸框；藍色方塊在雨遮底下
    const S0 = 5.4, S1 = 61.6, E = frame(fxAt(S1, 0), fxAt(S0, 0)), b = (s0, s1, y0, y1, d0, d1, c, k) => box(E, S1 - s1, S1 - s0, y0, y1, d0, d1, c, k), rc = (s0, s1, y0, y1, d, c) => rect(E, S1 - s1, S1 - s0, y0, y1, d, c), yT = B("復興大樓").floor + FH - 0.28, WH = 0xeef1ee, DK = 0x4c5552, BL = 0x3f78bd;
    for (const [a, e, y] of [[S0, 51.1, soil], [51.1, 53.7, lift(SIDE_TOP) + 2.42], [53.7, S1, g + 3.9]]) { const n = Math.ceil((e - a) / 4); for (let k = 0; k < n; k++) b(a + ((e - a) * k) / n, a + ((e - a) * (k + 1)) / n, y, yT, -0.2, 0.1, WH); }
    const pane = (s0, s1, y0, y1, m) => { rc(s0 - 0.08, s1 + 0.08, y0 - 0.08, y1 + 0.08, 0.11, 0xd9dcd6); rc(s0, s1, y0, y1, 0.12, DK); for (let i = 1; i < m; i++) { const s = s0 + ((s1 - s0) * i) / m; rc(s - 0.025, s + 0.025, y0, y1, 0.13, 0x9aa39e); } for (const k of [0.33, 0.7]) rc(s0, s1, y0 + (y1 - y0) * k - 0.02, y0 + (y1 - y0) * k + 0.02, 0.13, 0x9aa39e); };
    for (let c = FX_ST.s - 8.4 * 2; c < S1; c += 8.4) {
      const stairEnd = c > 50 && c < 53; if (!stairEnd) { pane(c - 0.5, c + 0.5, soil + 0.02, soil + 2.5, 2); for (const m of [-1, 1]) if (c + m * 2.1 < S1 - 1) pane(c + m * 2.1 - 0.65, c + m * 2.1 + 0.65, soil + 1, soil + 2.5, 3); }
      for (const o of [-2.1, 2.1, 4.2]) if (c + o < S1 - 0.5) b(c + o - 0.28, c + o + 0.28, soil + 2.72, soil + 3.3, 0.1, 0.42, BL);
      if (c + 5.4 < 50) { const p = c + 4.2; for (const q of [[p - 1.15, p - 1.07, 0.25, 2.1], [p + 1.07, p + 1.15, 0.25, 2.1], [p - 1.15, p + 1.15, 2.02, 2.1]]) b(q[0], q[1], soil + q[2], soil + q[3], 0.1, 0.14, 0xdfe4e1); }
    }
    { // 藍綠色玻璃雨遮：靠牆高、往外彎下來，底下鐵架和細柱子
      const C0 = HUT_W + 0.1, C1 = S1, y = soil + 3.5, K = [[0.1, 0], [0.75, -0.06], [1.25, -0.2], [1.55, -0.44]], bay = 1.4, n = Math.round((C1 - C0) / bay), w = (C1 - C0) / n;
      for (let i = 0; i < n; i++) { const s0 = C0 + i * w, s1 = s0 + w; for (let k = 0; k < 3; k++) { const [d0, h0] = K[k], [d1, h1] = K[k + 1], q = (s, d, h) => V(s, d, y + h); W.quad(q(s0, d0, h0), q(s1, d0, h0), q(s1, d1, h1), q(s0, d1, h1), UP, i % 2 ? 0x9cccd2 : 0x8fc2ca); W.quad(q(s0, d0, h0 - 0.04), q(s1, d0, h0 - 0.04), q(s1, d1, h1 - 0.04), q(s0, d1, h1 - 0.04), DN, 0xb9dde0); W.quad(q(s0, d0, h0 + 0.012), q(s0 + 0.06, d0, h0 + 0.012), q(s0 + 0.06, d1, h1 + 0.012), q(s0, d1, h1 + 0.012), UP, 0x66787c); } }
      b(C0, C1, y - 0.52, y - 0.42, 1.5, 1.58, 0x7f8b8d); b(C0, C1, y - 0.16, y - 0.06, 0.1, 0.16, 0x7f8b8d);
      for (let s = C0 + 0.3; s < C1; s += 4.2) { b(s - 0.03, s + 0.03, y - 0.34, y - 0.27, 0.1, 1.2, 0x7f8b8d); if (s < FX_END - 0.5 && (s < A - 0.2 || s > Z + 0.2)) b(s - 0.035, s + 0.035, soil, y - 0.46, 1.42, 1.49, 0x9aa5a6); }
    }
    { // 樓梯左邊的儲藏小屋：白色鐵網爬滿藤蔓、斜的深色屋頂；旁邊一叢紅葉灌木
      const s0 = 5.5, s1 = 8.4, h = soil + 2.5; b(s0, s1, soil, h, 0.3, 2.9, 0xb7b8ae); rc(s0 + 0.05, s1 - 0.05, soil + 0.1, h - 0.05, 2.92, 0x3f5638);
      for (let s = s0 + 0.1; s < s1; s += 0.2) rc(s - 0.012, s + 0.012, soil + 0.1, h - 0.05, 2.94, 0xdfe3dc); for (let y = soil + 0.2; y < h - 0.05; y += 0.2) rc(s0 + 0.05, s1 - 0.05, y - 0.012, y + 0.012, 2.94, 0xdfe3dc); for (const s of [s0 + 0.04, (s0 + s1) / 2, s1 - 0.04]) b(s - 0.04, s + 0.04, soil, h, 2.9, 3, 0xe6e8e2);
      W.quad(V(s0 - 0.2, 0.15, h + 0.42), V(s1 + 0.2, 0.15, h + 0.42), V(s1 + 0.2, 3.2, h + 0.08), V(s0 - 0.2, 3.2, h + 0.08), UP, 0x5b5348); b(s0 - 0.2, s1 + 0.2, h - 0.04, h + 0.08, 3.12, 3.2, 0x4d463d); for (const s of [s0, s1]) b(s - 0.03, s + 0.03, h - 0.02, h + 0.1, 0.3, 3.1, 0x6b6357);
      const leaf = (s, d, y, k, cs) => { const p = V(s, d, y); W.geo(new THREE.IcosahedronGeometry(1, 0), cs[Math.floor(r() * cs.length)], M4(...p, r(), r() * 6, 0, k * 1.2, k, k * 1.2)); }, GN = [0x5c8f3a, 0x6da045, 0x4f8033, 0x7bab50], RD = [0x8c3b30, 0xa34a35, 0x74352f, 0x7d5a38];
      for (let i = 0; i < 80; i++) { const t = r(); leaf(s0 + t * (s1 - s0), 2.96, h - 0.1 - r() ** 1.8 * 1.5, 0.1 + r() * 0.08, GN); } for (let i = 0; i < 90; i++) { const a = r() * 6.3, e = Math.sqrt(r()) * 0.85, y = r(); leaf(7.5 + Math.cos(a) * e * (1.1 - y * 0.4), 4.35 + Math.sin(a) * e * (1.1 - y * 0.4), soil + 0.15 + y * 2, 0.19 + r() * 0.12, RD); } // 照片：榕樹右邊一大叢紅葉灌木
      for (const [a, e] of [[HUT_W + 0.4, A - 0.4], [Z + 0.4, FX_END - 0.5]]) for (let s = a; s < e; s += 0.42) if (r() < 0.72) leaf(s, fxFront(s) - 0.4 - r() * 0.35, soil + 0.2 + r() * 0.3, 0.16 + r() * 0.13, GN); // 花台邊的矮草花
      for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.3, t = 0.55 + r() * 0.35, p = V(Z + 0.75 + Math.cos(a) * t, 2.75 + Math.sin(a) * t, soil + 0.75 + r() * 0.45); W.geo(new THREE.IcosahedronGeometry(1, 1), [0x3f7d38, 0x4c8f40, 0x377034][i % 3], M4(...p, 0, -a, 0.35 - r() * 0.7, 0.4, 0.05, 0.24)); } { const p = V(Z + 0.75, 2.75, soil + 0.4); W.geo(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 6), 0x6f6048, M4(...p)); } // 樓梯右邊的蔓綠絨
    }
    { // 樓梯頂：復興大樓側面的入口（12/19 使用者：不需要雨遮和鐵門），裡面看得到往上的樓梯
      const y0 = lift(SIDE_TOP), e = frame(fxAt(53.5, 0.04), fxAt(51.3, 0.04)); box(frame(fxAt(51, 4), fxAt(53.75, 4)), 0, 2.75, g - 0.4, g + 0.2, -1.1, 1.1, 0xb9b5ab); /* 樓梯前的水泥小平台 */
      rect(e, 0, e.L, y0, y0 + 2.3, 0.01, 0x56646a); for (let k = 0; k < 7; k++) { rect(e, 0.35, e.L - 0.35, y0 + k * 0.2, y0 + k * 0.2 + 0.13, 0.02, 0x7d7f7c); rect(e, 0.35, e.L - 0.35, y0 + k * 0.2 + 0.13, y0 + k * 0.2 + 0.2, 0.02, 0xa9a8a1); }
      box(e, -0.14, 0, y0, y0 + 2.42, 0, 0.1, 0xe9e4d8); box(e, e.L, e.L + 0.14, y0, y0 + 2.42, 0, 0.1, 0xe9e4d8); box(e, 0, e.L, y0 + 2.3, y0 + 2.42, 0, 0.1, 0xe9e4d8);
    }
  }
  { // 12/18 照片：復興大樓門口樓梯兩旁花台上的矮樹籬、灌木和方向指標
    const r = rng(1812), yT = lift(18.9) + 1.05, yS = lift(FX_PLANTER_H) + 0.03, GREEN = [0x5c8f3a, 0x6da045, 0x4f8033, 0x7bab50];
    const hedge = (A, Bq) => { const f = frame(fxAt(...A), fxAt(...Bq)); box(f, 0, f.L, yT, yT + 0.95, -0.36, 0.36, 0x4f8033); for (let s = 0.1; s < f.L; s += 0.24) for (let k = 0; k < 6; k++) { const p = f.P(s + r() * 0.15, yT + 0.12 + r() * 0.85, k % 2 ? 0.34 : -0.34); if (k > 3) { p[1] = yT + 0.94; p[0] += (r() - 0.5) * 0.3; p[2] += (r() - 0.5) * 0.3; } W.geo(new THREE.IcosahedronGeometry(1, 0), GREEN[Math.floor(r() * 4)], M4(...p, r(), r() * 6, 0, 0.15, 0.13, 0.15)); } };
    hedge([-11.8, 6], [-15.8, 6]);
    for (const [s, d, k] of [[0.45, 5.3, 0.5], [0.6, 4.3, 0.45], [1.8, 5.35, 0.55], [2.5, 5.1, 0.55], [3.3, 5.2, 0.5], [4.2, 5.1, 0.42], [1.5, 4.5, 0.5], [0.6, 3.2, 0.4]]) for (let i = 0; i < 16; i++) { const a = r() * 6.3, q = Math.sqrt(r()) * k * 0.9, [x, z] = fxAt(s + Math.cos(a) * q, d + Math.sin(a) * q), m = 0.13 + r() * 0.1; W.geo(new THREE.IcosahedronGeometry(1, 0), GREEN[Math.floor(r() * 4)], M4(x, yS + 0.08 + r() * k * 1.7 * (1 - q / k / 1.6), z, r(), r() * 6, 0, m * 1.2, m, m * 1.2)); }
    // 方向指標：白色圓柱，黑色箍，箭頭朝左的指向校園後方、中正堂指向右邊
    const [px, pz] = fxAt(-0.15, 5.95), E = { u: [0.9, 0.437], n: [-0.437, 0.9] }, P = (s, y, d) => [px + E.u[0] * s + E.n[0] * d, yS + y, pz + E.u[1] * s + E.n[1] * d];
    W.geo(new THREE.CylinderGeometry(0.075, 0.075, 3.1, 10), 0xf3f2ee, M4(px, yS + 1.55, pz)); W.geo(new THREE.CylinderGeometry(0.095, 0.095, 1.35, 10), 0x2f3436, M4(px, yS + 2.3, pz));
    const board = (text, en, y, dir) => { const cv = document.createElement("canvas"); cv.width = 384; cv.height = 96; const c = cv.getContext("2d"), L = dir < 0; c.fillStyle = "#f6f5f0"; c.beginPath(); (L ? [[0, 48], [40, 0], [384, 0], [384, 96], [40, 96]] : [[384, 48], [344, 0], [0, 0], [0, 96], [344, 96]]).forEach((q, i) => c[i ? "lineTo" : "moveTo"](...q)); c.fill(); c.fillStyle = "#2b2f31"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 50px 'Noto Serif TC','Microsoft JhengHei',serif"; c.fillText(text, L ? 222 : 162, 36); c.font = "600 21px Georgia, serif"; c.fillText(en, L ? 222 : 162, 78); c.beginPath(); (L ? [[22, 48], [46, 32], [46, 64]] : [[362, 48], [338, 32], [338, 64]]).forEach((q, i) => c[i ? "lineTo" : "moveTo"](...q)); c.fill();
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.27), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide })); m.position.set(...P(dir * 0.62, y, 0.03)); m.rotation.y = Math.atan2(E.n[0], E.n[1]); scene.add(m); };
    [["實踐樓", "Shi Jian Building", 2.85, -1], ["男生宿舍", "Boys' dormitory", 2.55, -1], ["中正堂", "Zhong Zheng Hall", 2.4, 1], ["教師辦公室", "Teachers' Office", 2.2, -1], ["敬業樓", "Jing Ye Building", 1.91, -1], ["游泳池", "Swimming Pool", 1.62, -1], ["樂群樓", "Le Qun Building", 1.33, -1]].forEach((q) => board(...q));
  }
  { // 12/19 使用者照片：操場入口旁的地下停車場入口（只做外表）——白磁磚矮牆夾著往下的樓梯、門楣貼海報、不鏽鋼扶手
    const f = frame(slAt(0, 0), slAt(1, 0)), sg = Math.sign(f.n[0] * 0.8282 + f.n[1] * 0.5605) || 1, r = rng(1219), CC = 0x9d9b93, DK = 0x1d1f21, SS = 0xd7dbdc;
    const b = (t0, t1, d0, d1, y0, y1, col) => box(f, t0, t1, y0, y1, Math.min(sg * d0, sg * d1), Math.max(sg * d0, sg * d1), col), V = (t, d, y) => { const p = slAt(t, d); return [p[0], y, p[1]]; };
    const rod = (a, c, q, col) => { const v = new THREE.Vector3(...c).sub(new THREE.Vector3(...a)), L = v.length(); W.geo(new THREE.CylinderGeometry(q, q, L, 7), col, new THREE.Matrix4().compose(new THREE.Vector3(...a).addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), new THREE.Vector3(1, 1, 1))); };
    // 白磁磚：貼圖一格一塊（0.16 m），整組牆併成一個網格
    const P = [], U = [], tq = (a, c, e, g) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) / 1.28, h = Math.hypot(g[0] - a[0], g[1] - a[1], g[2] - a[2]) / 1.28; P.push(...a, ...c, ...e, ...a, ...e, ...g); U.push(0, 0, l, 0, l, h, 0, 0, l, h, 0, h); };
    const tile = (t0, t1, d0, d1, y0, ya, yb = ya) => { // ya、yb＝t0、t1 那端的頂面高度
      tq(V(t0, d0, y0), V(t1, d0, y0), V(t1, d0, yb), V(t0, d0, ya)); tq(V(t0, d1, y0), V(t1, d1, y0), V(t1, d1, yb), V(t0, d1, ya)); tq(V(t0, d0, y0), V(t0, d1, y0), V(t0, d1, ya), V(t0, d0, ya)); tq(V(t1, d0, y0), V(t1, d1, y0), V(t1, d1, yb), V(t1, d0, yb));
      tq(V(t0, d0, ya), V(t1, d0, yb), V(t1, d1, yb), V(t0, d1, ya)); };
    const Y0 = 8.95, LO = 7.4, TP = 9.95;
    tile(22.28, 22.55, 3.85, 6.6, LO, TP); tile(26.6, 26.86, 3.85, 6.3, LO, TP); // 樓梯井兩側
    tile(20, 22.28, 3.85, 4.1, 8.8, TP); tile(20, 20.25, 4.1, 6.8, 9, TP); // 左邊花台
    tile(26.86, 28.05, 3.85, 5, 8.2, TP); // 右邊的方墩
    tile(28.05, 31, 3.85, 4.1, 8, parkRoad(28.05) + 0.42, parkRoad(31) + 0.42); tile(30.75, 31, 4.1, 6.1, 8, parkRoad(31) + 0.42); tile(26.86, 31, 5.95, 6.12, 8, parkRoad(26.86) + 1.0, parkRoad(31) + 1.0); // 右邊矮花台和後面的牆
    { const cv = document.createElement("canvas"); cv.width = cv.height = 256; const g = cv.getContext("2d"); g.fillStyle = "#8f8d86"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 64; i++) { const c = 226 + Math.floor(r() * 16); g.fillStyle = `rgb(${c},${c - 2},${c - 8})`; g.fillRect((i % 8) * 32 + 2, (i >> 3) * 32 + 2, 28, 28); }
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 8;
      const ge = new THREE.BufferGeometry(); ge.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); ge.computeVertexNormals();
      const m = new THREE.Mesh(ge, new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = shadow; scene.add(m); }
    W.quad(V(20.25, 4.1, 9.8), V(22.28, 4.1, 9.8), V(22.28, 6.8, 9.8), V(20.25, 7, 9.8), UP, 0x6b7f42); // 花台的土
    W.quad(V(26.86, 4.1, parkRoad(26.86) + 0.33), V(30.75, 4.1, parkRoad(30.75) + 0.33), V(30.75, 5.95, parkRoad(30.75) + 0.33), V(26.86, 5.95, parkRoad(26.86) + 0.33), UP, 0x6b7f42);
    // 入口：平台、往下 7 階、裡面是暗的
    W.quad(V(22.5, 3.84, parkRoad(22.5) + 0.01), V(26.65, 3.84, parkRoad(26.65) + 0.01), V(26.65, 4.5, Y0), V(22.5, 4.5, Y0), UP, 0xb4b1a8);
    for (let k = 1; k <= 7; k++) { const d = 4.5 + (k - 1) * 0.29, y = Y0 - k * 0.18; b(22.5, 26.65, d, d + 0.3, LO - 0.2, y, k % 2 ? 0xa9a69d : 0xb6b3aa); b(22.5, 26.65, d - 0.005, d + 0.035, y + 0.13, y + 0.185, 0x6d6b66); }
    b(22.3, 26.8, 6.5, 8, LO - 0.2, 7.69, 0x3a3b3d); b(22.3, 26.8, 7.9, 8, LO, 9.5, DK); b(22.3, 22.5, 6.5, 8, LO, 9.5, DK); b(26.62, 26.8, 6.3, 8, LO, 9.5, DK); b(22.3, 26.8, 6.9, 8, 9.44, 9.5, DK);
    // 門楣：水泥框、兩張大海報（抽象色塊，不寫字）
    b(22.28, 26.86, 6.2, 7, 9.42, 10.36, CC); b(22.2, 26.94, 6.12, 7.05, 10.36, 10.46, 0x85837b);
    { const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 200; const g = cv.getContext("2d"), R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }; R(0, 0, 1024, 200, "#3b3f44"); R(8, 8, 330, 184, "#157a78"); g.lineWidth = 15; g.lineCap = "round"; for (let i = 0; i < 9; i++) { g.strokeStyle = ["#e0436a", "#f0657f", "#c92f5c"][i % 3]; g.beginPath(); g.moveTo(20, 190 - i * 9); g.quadraticCurveTo(150, 150 - i * 14, 300 - i * 10, 24 + i * 13); g.stroke(); }
      R(346, 8, 64, 184, "#f3efe6"); R(418, 8, 60, 184, "#1c2b3c"); const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, "#e8664f"); gr.addColorStop(0.55, "#d9587a"); gr.addColorStop(1, "#4d5fa8"); R(500, 8, 400, 184, gr); for (const [y, w] of [[34, 250], [66, 330], [100, 290], [132, 340], [160, 220]]) R(530, y, w, 12, "#f6e3c8"); R(908, 8, 108, 184, "#6d4c9c"); for (let i = 0; i < 7; i++) { g.fillStyle = ["#f2b84b", "#e85d75", "#58b8b0"][i % 3]; g.beginPath(); g.arc(930 + (i % 3) * 32, 34 + i * 23, 13, 0, 7); g.fill(); }
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.8), new THREE.MeshLambertMaterial({ map: tx })); m.position.set(...V(24.57, 6.18, 9.89)); m.rotation.y = Math.atan2(-0.8282, -0.5605); scene.add(m); }
    // 扶手：兩側牆上各一支、中間一支
    for (const t of [22.68, 24.57, 26.47]) { const y = (d) => Y0 - Math.max(0, d - 4.5) / 0.29 * 0.18 + 0.85; rod(V(t, 4.4, y(4.4)), V(t, 6.5, y(6.5)), 0.03, SS); for (const d of t === 24.57 ? [4.4, 5.4, 6.4] : [4.4, 6.3]) rod(V(t, d, y(d) - 0.95), V(t, d, y(d)), 0.025, SS); }
    // 黃色圓燈、方墩旁的仙丹
    rod(V(27.05, 5.2, 8.9), V(27.05, 5.2, 12.1), 0.05, 0x2d2c2b); W.geo(new THREE.SphereGeometry(0.3, 14, 10), 0xf0a52a, M4(...V(27.05, 5.2, 12.3)), (a, c, d, n) => 0.95 + n * 0.12);
    for (let i = 0; i < 7; i++) { const t = 28.4 + r() * 0.9, d = 4.5 + r() * 0.5, y = parkRoad(t) + 0.6 + r() * 0.5; W.geo(new THREE.IcosahedronGeometry(0.4, 1), [0x3f6f35, 0x4a7d3c, 0x376430][i % 3], M4(...V(t, d, y))); for (let k = 0; k < 3; k++) { const a = r() * 6.28; W.geo(new THREE.IcosahedronGeometry(0.07, 0), 0xd8432f, M4(...V(t + Math.cos(a) * 0.36, d - Math.abs(Math.sin(a)) * 0.36, y + 0.2))); } }
  }
  { // 12/18 影片 IMG_7436：復興坡靠操場那一側，人行道外緣一道一波一波的水泥矮牆（鐵樹那裡留空）
    const L = [...SLOPE_TOP_WALL.slice(1).reverse(), ...offsetLine(SLOPE_PTS, 4.35)]; // 12/17：最上面接到大紅樓梯旁
    for (let i = 0; i < L.length - 1; i++) { const A = L[i], Bq = L[i + 1], len = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), n = Math.max(1, Math.round(len / 1.3)), P = (t) => [A[0] + (Bq[0] - A[0]) * t, A[1] + (Bq[1] - A[1]) * t], nx = -(Bq[1] - A[1]) / len, nz = (Bq[0] - A[0]) / len; for (let k = 0; k < n; k++) { const a = P(k / n), c = P((k + 1) / n), m = P((k + 0.5) / n); if (Math.hypot(m[0] - SCULPTURE[0], m[1] - SCULPTURE[1]) < 2.2) continue; { const tt = (m[0] + 24.5) * -0.5605 + (m[1] - 18.33) * 0.8282; if (tt > GATE_T[0] - 0.4 && tt < GATE_T[1] + 0.4 || tt > 17 && tt < 31) continue; }
      const ha = hAt(...a), hc = hAt(...c), M = 8, at = (j, d, y) => { const t = j / M, q = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]; return [q[0] + nx * d, ha + (hc - ha) * t + y, q[1] + nz * d]; }, top = (j) => 0.48 + 0.36 * Math.sin((Math.PI * j) / M) ** 0.75, C = 0xaeaaa0;
      for (let j = 0; j < M; j++) { for (const s of [1, -1]) W.quad(at(j, 0.12 * s, -0.4), at(j + 1, 0.12 * s, -0.4), at(j + 1, 0.12 * s, top(j + 1)), at(j, 0.12 * s, top(j)), [nx * s, 0, nz * s], C, [0.78, 0.78, 1, 1]); W.quad(at(j, 0.12, top(j)), at(j + 1, 0.12, top(j + 1)), at(j + 1, -0.12, top(j + 1)), at(j, -0.12, top(j)), UP, 0xc6c2b8); }
      for (const [j, s] of [[0, -1], [M, 1]]) W.quad(at(j, 0.12, -0.4), at(j, -0.12, -0.4), at(j, -0.12, top(j)), at(j, 0.12, top(j)), [((c[0] - a[0]) * s) / 1.3, 0, ((c[1] - a[1]) * s) / 1.3], C); } }
    // 石椅：下坡那端捲成圓弧一路接到椅面，上坡那端一塊凸起來的方塊
    const q = new THREE.Shape(); q.moveTo(0, -0.3); q.lineTo(0, 0.26); q.quadraticCurveTo(0.02, 0.56, 0.4, 0.56); q.lineTo(1.78, 0.5); q.lineTo(1.8, 0.66); q.lineTo(2.1, 0.66); q.lineTo(2.1, -0.3); q.lineTo(1.82, -0.3); q.lineTo(1.82, 0.34); q.lineTo(0.52, 0.36); q.lineTo(0.52, -0.3); q.lineTo(0, -0.3);
    const bg = new THREE.ExtrudeGeometry(q, { depth: 0.46, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.23);
    for (const s of SLOPE_BENCH) { const { p, u } = slopeOn(s, 3.2), e = slopeOn(s - 2.1, 3.2).p, ya = hAt(...p), yb = hAt(...e); W.geo(bg, 0x9a968c, M4(p[0], ya, p[1], 0, Math.atan2(u[1], -u[0]), Math.atan2(yb - ya, 2.1))); }
  }

  flush();
  /* ================= 圖書館前平台的石砌擋土牆（平台 18.5、行政大樓廣場 17），上緣一道矮牆 ================= */
  {
    // 12/17 使用者照片紅線：廣場左側花台——矮水泥緣石、草皮；行政大樓門口那個是高一點的白色花台
    for (const p of PLANTERS.filter((q) => q.kind === "curb")) {
      const R = p.rim, V = ([x, z]) => [x, p.y(x, z) + p.h, z];
      if (p.steps) { terrace(R, (x, z) => p.y(x, z) + p.h, () => 0x6f8f4c); R.forEach((a, i) => { const b = R[(i + 1) % R.length]; stepWall(a, b, Math.min(p.y(...a), p.y(...b)) - 0.6, (x, z) => p.y(x, z) + p.h + 0.12, 0.24); }); continue; }
      THREE.ShapeUtils.triangulateShape(R.map(([x, z]) => new THREE.Vector2(x, z)), []).forEach((t) => W.tri(...t.map((k) => V(R[k])), UP, 0x6f8f4c));
      R.forEach((a, i) => { const b = R[(i + 1) % R.length], f = frame(a, b), y0 = p.y(...a), y1 = p.y(...b); if (Math.abs(y0 - y1) > 0.1) return; if (p.stone) { const r = rng(40 + i); box(f, -0.1, f.L + 0.1, y0 - 0.6, y0 + p.h + 0.02, -0.12, 0.12, 0x6f6c66); for (const d of [0.13, -0.13]) { const e = d > 0 ? f : frame(b, a); for (let y = 0, k = 0; y < p.h - 0.05; y += 0.36, k++) for (let s = -(k % 2) * 0.3; s < e.L; s += 0.66) { const s0 = Math.max(0, s + 0.02), s1 = Math.min(e.L, s + 0.64); if (s1 - s0 > 0.1) rect(e, s0, s1, y0 + y + 0.02, y0 + Math.min(p.h, y + 0.34), 0.13, [0x83807a, 0x75726c, 0x918d86][Math.floor(r() * 3)]); } } box(f, -0.14, f.L + 0.14, y0 + p.h + 0.02, y0 + p.h + 0.12, -0.17, 0.17, 0xbdb9b0); return; } box(f, -0.1, f.L + 0.1, y0 - 0.5, y0 + p.h + 0.1, -0.1, 0.1, p.white ? 0xf0eee8 : 0xcfcabd); });
    }
    const S = LIB_STAIR_S, top = lift(18.2) + 0.5, wallAt = (a, b, lo = lift(17) - 0.6) => { const f = frame(a, b); box(f, 0, f.L, lo, top, -0.18, 0.18, STONE); box(f, -0.05, f.L + 0.05, top, top + 0.1, -0.24, 0.24, 0xe2dccf); };
    wallAt(libAt(-0.1, 5.1), libAt(S - 2.05, 5.1), lift(14.9) - 0.6); wallAt(libAt(S + 2.05, 5.1), libAt(24, 5.1)); wallAt(libAt(24, 5.1), libAt(24, 8.3)); wallAt(libAt(-0.1, -0.3), libAt(-0.1, 5.1), lift(14.9) - 0.6);
  }
  { // 12/19 影片 IMG_7445：圖書館側門的 L 型樓梯（沿牆一段、平台轉 90 度往外一段）——白色水泥扶手、紅褐色細欄杆、底下亂石砌牆
    let V = (s, d, y) => { const p = libAt(s, d); return [p[0], y, p[1]]; }, U1 = [0.888, 0, 0.459], U2 = [-0.888, 0, -0.459], E1 = [-0.459, 0, 0.888], E2 = [0.459, 0, -0.888];
    const st = (n) => T.stairs.find((q) => q.name === n), lo = st("圖書館側門左邊樓梯").ha, hi = st("圖書館側門").hb, mid = st("圖書館側門右邊樓梯").ha, A = lift(18.9), r = rng(7445), CW = 0xe2ddd0, RB = 0x8c5a52;
    const turn = () => { const v = V; V = (a, b, y) => v(b, a, y); [U1, U2, E1, E2] = [E1, E2, U1, U2]; }; // 換成往外那一段的方向（第一個數字＝d、第二個＝s）
    // 斜的長條：d0→d1，高度 a→b（底）、再加 h（頂），寬 w
    const beam = (s, d0, d1, a0, b0, a1, b1, w, col) => { const l = s - w / 2, g = s + w / 2; W.quad(V(g, d0, a0), V(g, d1, b0), V(g, d1, b1), V(g, d0, a1), U1, col); W.quad(V(l, d0, a0), V(l, d1, b0), V(l, d1, b1), V(l, d0, a1), U2, col); W.quad(V(l, d0, a1), V(g, d0, a1), V(g, d1, b1), V(l, d1, b1), UP, col); W.quad(V(l, d0, a0), V(g, d0, a0), V(g, d1, b0), V(l, d1, b0), DN, col); W.quad(V(l, d0, a0), V(g, d0, a0), V(g, d0, a1), V(l, d0, a1), d0 > d1 ? E1 : E2, col); W.quad(V(l, d1, b0), V(g, d1, b0), V(g, d1, b1), V(l, d1, b1), d0 > d1 ? E2 : E1, col); };
    const side = (s, d0, d1, y0, y1) => { // 一道欄杆：斜梁、扶手、水泥柱、細欄杆
      beam(s, d0, d1, y0 - 0.3, y1 - 0.3, y0 + 0.16, y1 + 0.16, 0.2, CW); beam(s, d0, d1, y0 + 0.82, y1 + 0.82, y0 + 1, y1 + 1, 0.26, CW); beam(s, d0, d1, y0 + 1, y1 + 1, y0 + 1.03, y1 + 1.03, 0.16, RB);
      const L = Math.abs(d1 - d0), n = Math.max(1, Math.round(L / 2)), Y = (t) => y0 + (y1 - y0) * t, D = (t) => d0 + (d1 - d0) * t, q = 0.1 / L;
      for (let i = 0; i <= n; i++) { const t = Math.min(1 - q, Math.max(q, i / n)); beam(s, D(t - q), D(t + q), Y(t) - 0.3, Y(t) - 0.3, Y(t) + 1, Y(t) + 1, 0.24, CW); }
      const m = Math.round(L / 0.3); for (let i = 1; i < m; i++) { const t = i / m, e = 0.02 / L; beam(s, D(t - e), D(t + e), Y(t) + 0.1, Y(t) + 0.1, Y(t) + 0.85, Y(t) + 0.85, 0.04, RB); } };
    for (const s of [36.68, 38.72]) side(s, -2, -6, lo, hi);
    turn(); for (const d of [-6.02, -8.02]) side(d, 38.72, 40.2, hi, mid); side(-8.02, 36.68, 38.72, hi, hi); turn();
    // 平台
    W.quad(V(36.78, -8, hi + 0.01), V(38.72, -8, hi + 0.01), V(38.72, -6, hi + 0.01), V(36.78, -6, hi + 0.01), UP, 0xb9b4a8); beam(36.75, -6, -8, lo, lo, hi, hi, 0.2, 0xa9a498);
    // 亂石牆：外側和樓梯底
    const stones = (s, d0, d1, y, YS, out) => { const g = Math.sign(d1 - d0), N = out > 0 ? U1 : U2; for (let t = 0; t < Math.abs(d1 - d0) - 0.02; t += 0.5) { const d = d0 + g * t, e = g * Math.min(g * d1, g * d + 0.5), m = Math.abs(e - d) / 0.5, a = YS(d), b = YS(e); W.quad(V(s, d, y), V(s, e, y), V(s, e, b), V(s, d, a), N, 0x8e8c86); for (let h = y + 0.08; h < Math.min(a, b) - 0.14; h += 0.3) for (const k of [0.03, 0.27]) { const j = r() * 0.05, c = [0x6f6f6c, 0x7d7b75, 0x66686a, 0x898680][Math.floor(r() * 4)], x = s + out * 0.015, o = Math.min(Math.min(a, b) - 0.04, h + 0.25 - j), q = (v) => d + g * v * m; W.quad(V(x, q(k + j), h + j), V(x, q(k + 0.21), h), V(x, q(k + 0.2 - j), o), V(x, q(k), o - j), N, c); } } };
    const upL = (d) => lo + ((hi - lo) * Math.min(4, -2 - d)) / 4 - 0.25, dnR = (s) => hi - ((hi - mid) * Math.max(0, s - 38.72)) / 1.48 - 0.25;
    stones(38.78, -2, -6, lo - 0.4, upL, 1); stones(36.62, -2, -8, lo - 0.4, upL, -1);
    turn(); stones(-5.96, 38.72, 40.2, A - 0.4, dnR, 1); stones(-8.08, 36.6, 40.2, A - 0.4, dnR, -1); turn();
    beam(38.86, -5.7, -5.82, A, A, hi + 0.6, hi + 0.6, 0.1, 0xe9e6dd); // 轉角的白色落水管
    for (const d of [-6.02, -8.02]) beam(38.72, d + 0.16, d - 0.16, hi - 0.3, hi - 0.3, hi + 1.07, hi + 1.07, 0.32, CW); // 轉角的柱子
    for (const [s0, s1, d0, d1, y, c] of [[36.6, 38.95, 1.3, -3, lo - 0.02, 0xcdc8bd], [38.75, 40.4, 1.3, -6.1, A - 0.05, 0x9b9b9d]]) W.quad(V(s0, d0, y), V(s1, d0, y), V(s1, d1, y), V(s0, d1, y), UP, c); // 地面接縫底下墊一層，才不會透出天空
    // 柏油和低走道之間的矮石牆、長草的水泥邊
    beam(38.84, 1.35, -2, lo - 0.4, lo - 0.4, A + 0.05, A + 0.05, 0.36, 0xa29e94); for (let i = 0; i < 9; i++) { const p = libAt(39.05, 1 - i * 0.75 - r() * 0.4); W.geo(new THREE.IcosahedronGeometry(0.1 + r() * 0.06, 0), 0x6f9a48, M4(p[0], A + 0.05, p[1])); }
    for (const d of [-3.5, -5]) { beam(33.9, d + 0.5, d - 0.5, lo, lo, lo + 1.9, lo + 1.9, 0.1, 0x2c2826); } // 騎樓底下的兩扇小門
  }
  { // 12/17 使用者黑框：圖書館側門洗石子地外緣的三階弧形小臺階
    const y0 = lift(18.9), E = [0, 1, 2].map(lawnStep), top = (p, k) => [p[0], y0 + 0.012 + (lawnRise(p[0], p[1]) * k) / 3, p[1]], nose = E.map((L, k) => L.map((p, i) => { const q = E[k === 2 ? 1 : k + 1][i], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, w = (k === 2 ? -0.09 : 0.09) * Math.min(1, d / 0.3); return [p[0] + ((q[0] - p[0]) / d) * w, p[1] + ((q[1] - p[1]) / d) * w]; }));
    for (let i = 0; i < E[0].length - 1; i++) for (let k = 0; k < 3; k++) {
      const a = E[k][i], b = E[k][i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L], lo = (p) => (k ? top(p, k) : [p[0], y0 - 0.25, p[1]]);
      W.quad(lo(a), lo(b), top(b, k + 1), top(a, k + 1), n, 0x98938a);
      const na = nose[k][i], nb = nose[k][i + 1], up = (p, r) => [p[0], top(r, k + 1)[1] + 0.004, p[1]];
      if (k < 2) W.quad(top(a, k + 1), top(b, k + 1), [E[k + 1][i + 1][0], top(b, k + 1)[1], E[k + 1][i + 1][1]], [E[k + 1][i][0], top(a, k + 1)[1], E[k + 1][i][1]], UP, 0xbab5a9);
      W.quad(up(a, a), up(b, b), up(nb, b), up(na, a), UP, 0xdedacf); // 每階邊緣淺色
    }
    const j = E[0].length - 1, e = [0, 1, 2].map((k) => E[k][j]); // 靠圖書館那頭收邊
    for (const k of [0, 1]) W.quad([e[k][0], y0 - 0.25, e[k][1]], [e[k + 1][0], y0 - 0.25, e[k + 1][1]], [e[k + 1][0], top(e[k], k + 1)[1], e[k + 1][1]], top(e[k], k + 1), [-1, 0, 0], 0xa29d93);
  }
  for (const p of PLANTERS.filter((q) => q.kind === "wave")) { // 12/17 影片 IMG_7087：行政大樓側面花台——頂上一波一波的水泥矮牆，裡面是土
    const pts = [], R = p.rim; let far = 0; // 每 0.2 m 一點，波浪才圓
    for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.2)); for (let k = 0; k < n + (i === R.length - 2 ? 1 : 0); k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, far + (L * k) / n]); far += L; }
    const V = pts.map(([x, z, d], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], s = p.back ? (inPoly(x + n[0] * 0.15, z + n[1] * 0.15, R) ? -1 : 1) : n[0] * 0.89 + n[1] * 0.455 + (i > pts.length - 12 ? n[0] * -0.455 + n[1] * 0.89 : 0) < 0 ? -1 : 1, soil = p.y(x, z) + p.h; return { x, z, n: [n[0] * s, n[1] * s], soil, top: soil + 0.08 + 0.14 * Math.abs(Math.sin((Math.PI * d) / 0.9)), lo: hAt(x, z) - 0.5 }; });
    const at = (v, d, y) => [v.x + v.n[0] * d, y, v.z + v.n[1] * d];
    for (let i = 0; i < V.length - 1; i++) {
      const a = V[i], b = V[i + 1], n = N3(a.n), C = 0xc9c6bc, ga = hAt(a.x, a.z), gb = hAt(b.x, b.z);
      W.quad(at(a, 0.1, a.lo), at(b, 0.1, b.lo), at(b, 0.1, gb + 0.1), at(a, 0.1, ga + 0.1), n, 0x9aa07f, [0.9, 0.9, 1, 1]); W.quad(at(a, 0.1, ga + 0.1), at(b, 0.1, gb + 0.1), at(b, 0.1, b.top), at(a, 0.1, a.top), n, C, [0.86, 0.86, 1, 1]);
      W.quad(at(a, -0.1, a.soil - 0.1), at(b, -0.1, b.soil - 0.1), at(b, -0.1, b.top), at(a, -0.1, a.top), N3(a.n, -1), C, [0.8, 0.8, 0.95, 0.95]); W.quad(at(a, 0.1, a.top), at(b, 0.1, b.top), at(b, -0.1, b.top), at(a, -0.1, a.top), UP, 0xd9d6cc);
      const w = (v) => { if (p.back) { const q = p.back(v.x, v.z); return [q[0], v.soil, q[1]]; } const s = (v.x - 11.8) * -0.455 + (v.z + 30.5) * 0.89, q = awAt(s, -0.05); return [q[0], v.soil, q[1]]; }; W.quad([a.x, a.soil, a.z], [b.x, b.soil, b.z], w(b), w(a), UP, 0x6f7d48);
    }
  }
  // 12/18 使用者照片：小機房長牆的彩繪——藍色雲海、彩色氣球、紙飛機，右邊一顆寫著 FHSH 的熱氣球。座標直接用照片的像素，X、Y 再換算到畫布
  const balloonMural = () => {
    const cv = document.createElement("canvas"); cv.width = 1280; cv.height = 600; const c = cv.getContext("2d"), X = (x) => (x - 660) * 1.766, Y = (y) => (y - 600) * 2.6, K = 2.1;
    c.fillStyle = "#f1f1ee"; c.fillRect(0, 0, 1280, 600);
    const puffs = (L, col) => { c.fillStyle = col; for (const [x, y, r] of L) { c.beginPath(); c.arc(X(x), Y(y), r * K, 0, 6.3); c.fill(); } };
    puffs([[670, 775, 36], [705, 765, 34], [750, 765, 38], [800, 770, 36], [850, 765, 34], [900, 775, 34], [950, 790, 30], [1000, 795, 32], [1050, 800, 34], [1110, 790, 34], [1160, 770, 38], [1200, 755, 38], [1240, 745, 38], [1290, 735, 36], [1335, 725, 34], [1375, 720, 36]], "#a9d6ea");
    puffs([[690, 795, 34], [735, 800, 36], [790, 800, 34], [850, 800, 36], [905, 805, 36], [965, 808, 32], [1020, 815, 30], [1085, 815, 32], [1150, 800, 36], [1210, 780, 36], [1265, 770, 36], [1320, 765, 36], [1370, 760, 36]], "#6db9da");
    puffs([[670, 825, 30], [720, 830, 32], [775, 832, 28], [835, 828, 34], [890, 828, 36], [940, 835, 30], [1000, 838, 28], [1060, 840, 30], [1120, 835, 30], [1180, 825, 34]], "#2f93bf");
    puffs([[1250, 800, 34], [1300, 805, 34], [1350, 800, 34], [1380, 790, 30], [1215, 815, 28]], "#9ccfe6"); puffs([[1245, 790, 20], [1290, 780, 18], [1330, 790, 22], [1370, 775, 18], [1275, 815, 22], [700, 770, 14], [760, 775, 15], [1200, 765, 15]], "#cfe8f3");
    const pl = (P, col) => { c.beginPath(); P.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](X(x), Y(y))); c.closePath(); c.fillStyle = col; c.fill(); };
    for (const [x, y, k, t] of [[682, 681, 0.45, 0.2], [728, 688, 0.5, 0.3], [782, 707, 0.6, 0.3], [842, 735, 1, 0.25], [920, 765, 1, 0.35], [985, 805, 1.15, 0.5], [1023, 628, 0.35, 0], [1315, 665, 0.7, 0.3], [1335, 748, 1, -0.75], [1276, 792, 1.1, -0.7], [1250, 625, 0.35, 0.2]]) { // 紙飛機
      const q = (a, b) => [x + (a * Math.cos(t) - b * Math.sin(t)) * k, y + (a * Math.sin(t) + b * Math.cos(t)) * k * 0.8]; pl([q(-32, -18), q(30, 10), q(-26, 12)], "#efe9d6"); pl([q(-32, -18), q(30, 10), q(-10, 14)], "#fbf7ea"); pl([q(-26, 12), q(30, 10), q(-12, 22)], "#b9b29c");
    }
    const R = "#b3202f", N = "#1d4a7c", G = "#3d7a55", O = "#e8ad3c";
    for (const [x, y, r, col] of [[673, 649, 15, R], [716, 667, 11, G], [737, 671, 9, O], [692, 722, 16, N], [717, 739, 19, R], [706, 774, 11, N], [774, 734, 11, G], [827, 641, 7, R], [835, 686, 10, O], [872, 680, 9, G], [902, 709, 10, N], [919, 648, 9, G], [814, 780, 19, N], [846, 790, 24, O], [960, 628, 5, R], [972, 636, 5, N], [969, 651, 6, O], [1005, 659, 8, G], [992, 670, 9, N], [974, 700, 9, R], [1031, 691, 7, N], [1050, 685, 7, O], [1047, 722, 8, G], [992, 744, 10, O], [1251, 688, 13, O], [1268, 634, 8, N], [1302, 607, 6, N], [1327, 628, 9, R], [1357, 626, 9, N], [1352, 657, 9, G], [1300, 687, 10, N], [1357, 694, 11, R], [1366, 681, 7, N], [1320, 697, 6, O], [1378, 648, 7, O], [1243, 623, 5, R]]) {
      const px = X(x), py = Y(y), s = r * K; c.strokeStyle = "#4b4f55"; c.lineWidth = 2; c.beginPath(); c.moveTo(px - s * 0.3, py + s * 0.9); c.quadraticCurveTo(px - s * 1.1, py + s * 1.3, px - s * 1.3, py + s * 2); c.stroke();
      c.fillStyle = col; c.beginPath(); c.ellipse(px, py, s * 1.04, s, -0.3, 0, 6.3); c.fill(); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.ellipse(px - s * 0.4, py - s * 0.45, s * 0.16, s * 0.1, -0.6, 0, 6.3); c.fill();
    }
    // 熱氣球：往右傾，籃子在左下
    c.save(); c.translate(X(1158), Y(668)); c.rotate(0.42); c.scale(2.25, 2.25); c.lineJoin = "round";
    const body = new Path2D("M-15 98 C-34 72 -82 44 -82 -8 C-82 -52 -46 -78 0 -78 C46 -78 82 -52 82 -8 C82 44 34 72 15 98 Z");
    c.save(); c.clip(body); c.fillStyle = "#8f1d30"; c.fillRect(-90, -90, 180, 200);
    for (const [a, col] of [[-62, "#a52b3b"], [-10, "#a52b3b"], [40, "#a52b3b"]]) { c.fillStyle = col; c.beginPath(); c.moveTo(a * 0.3, -80); c.quadraticCurveTo(a * 1.15, -10, a * 0.25, 100); c.lineTo((a + 24) * 0.25, 100); c.quadraticCurveTo((a + 24) * 1.15, -10, (a + 24) * 0.3, -80); c.fill(); }
    c.fillStyle = "#e6a92f"; c.beginPath(); c.moveTo(-90, -90); c.lineTo(90, -90); c.lineTo(90, -18); for (const x of [56, 22, -12, -46, -80]) c.quadraticCurveTo(x + 17, -62, x, -44 + Math.abs(x) * 0.22); c.fill(); // 上緣黃色
    c.strokeStyle = "#5c1220"; c.lineWidth = 2; for (const a of [-70, -42, -14, 14, 42, 70]) { c.beginPath(); c.moveTo(a * 0.3, -78); c.quadraticCurveTo(a * 1.25, -10, a * 0.22, 98); c.stroke(); }
    c.fillStyle = "#47506b"; c.beginPath(); c.moveTo(-90, -2); c.quadraticCurveTo(0, 22, 90, -2); c.lineTo(90, 36); c.quadraticCurveTo(0, 62, -90, 36); c.fill(); // 字帶
    c.fillStyle = "#f3f5f6"; c.font = "900 39px Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; [["F", -45, 25, 0.16], ["H", -16, 29, 0.05], ["S", 15, 29, -0.05], ["H", 45, 25, -0.16]].forEach(([t, x, y, a]) => { c.save(); c.translate(x, y); c.rotate(a); c.fillText(t, 0, 0); c.restore(); });
    c.restore(); c.strokeStyle = "#4a1722"; c.lineWidth = 2.5; c.stroke(body);
    c.strokeStyle = "#f7f7f5"; c.lineWidth = 3; c.beginPath(); for (const a of [-14, -5, 5, 14]) { c.moveTo(a, 98); c.lineTo(a * 1.2, 122); } c.stroke(); c.fillStyle = "#39405a"; c.fillRect(-17, 95, 34, 6);
    c.fillStyle = "#8a6a45"; c.beginPath(); c.moveTo(-22, 120); c.lineTo(22, 120); c.lineTo(18, 148); c.lineTo(-18, 148); c.fill(); c.strokeStyle = "#5d4429"; c.lineWidth = 1.6; c.beginPath(); for (const y of [127, 134, 141]) { c.moveTo(-21, y); c.lineTo(21, y); } c.stroke(); c.fillStyle = "#b08c5e"; c.fillRect(-24, 117, 48, 5); c.restore();
    return cv;
  };
  /* ================= 彩繪小機房（12/17 使用者空拍圖＋照片「圖書館(2)」）：淺綠浪板平頂、白色鐵皮牆，朝校徽廣場那面左邊鐵網門、右邊彩繪（氣球、紙飛機、雲、畫出來的黑門） ================= */
  {
    const Q = HUT, F = frame(libAt(Q.s1, Q.d0), libAt(Q.s1, Q.d1)), g = lift(18.9), w = F.L, len = Q.s1 - Q.s0, H = 2.75, WH = 0xeceae4, bx = (s0, s1, y0, y1, d0, d1, c) => box(F, s0, s1, g + y0, g + y1, d0, d1, c);
    bx(0, w, -1.6, H, -len, 0, WH);
    for (const s of [0, w - 0.1]) for (const d of [-len - 0.02, -0.06]) bx(s - 0.02, s + 0.12, -0.1, H, d, d + 0.1, 0xf7f6f1); // 白色鐵框
    bx(0, w, -0.05, 0.1, -0.02, 0.05, 0xf7f6f1); bx(0, w, H - 0.14, H, -0.02, 0.06, 0xf7f6f1);
    for (let d = 0.7; d < len; d += 0.7) bx(w - 0.01, w + 0.015, 0, H - 0.1, -d - 0.02, -d + 0.02, 0xd9d7d0); // 靠行政大樓那側的鐵皮接縫
    bx(-0.26, -0.2, H - 0.02, H + 0.17, -len - 0.2, 0.22, 0x7d5540); // 12/18 照片：朝圖書館那側的屋簷是鏽褐色浪板
    bx(-0.2, w + 0.2, H, H + 0.16, -len - 0.2, 0.22, 0x6d9480); bx(-0.16, w + 0.16, H + 0.16, H + 0.2, -len - 0.16, 0.18, 0xa5d3c5);
    for (let s = -0.1; s < w + 0.1; s += 0.36) bx(s, s + 0.07, H + 0.2, H + 0.25, -len - 0.16, 0.18, 0xb9dfd3); // 浪板
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 680; const c = cv.getContext("2d");
    // 照片座標 → 正面圖：照片裡牆面左高右低，先拉平
    const q = (x, y) => { const k = (x - 178) / 1009, a = 208 - 12 * k, b = 815 - 128 * k; return [k * 1024, ((y - a) / (b - a)) * 680]; }, poly = (P, col) => { c.beginPath(); P.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...q(...p))); c.closePath(); c.fillStyle = col; c.fill(); };
    const puff = (L, col) => { c.fillStyle = col; for (const [x, y, r] of L) { c.beginPath(); c.arc(...q(x, y), r, 0, 6.3); c.fill(); } };
    c.fillStyle = "#f3f3ef"; c.fillRect(0, 0, 1024, 680);
    c.save(); { const [x0] = q(704, 500); c.beginPath(); c.rect(x0, 0, 1024, 680); c.clip(); }
    puff([[735, 650, 120], [830, 640, 130], [925, 570, 108], [1000, 560, 120], [1095, 500, 110], [1165, 470, 105], [1180, 640, 150], [1060, 680, 130]], "#9fd0ec");
    puff([[1075, 455, 62]], "#7fbfe4"); puff([[1150, 560, 84], [985, 625, 92], [905, 655, 62]], "#c3e2f3"); puff([[770, 712, 108], [950, 640, 60], [1010, 655, 52], [1085, 690, 78], [1165, 660, 52], [1060, 560, 40]], "#f4f9fb"); puff([[860, 740, 70], [1010, 740, 62]], "#b4daf0"); c.restore();
    poly([[473, 380], [655, 447], [704, 470], [704, 790], [473, 790]], "#6f747d"); poly([[473, 380], [655, 447], [640, 505], [549, 480], [549, 790], [473, 790]], "#7d828b"); poly([[549, 479], [638, 507], [638, 765], [549, 775]], "#15161a");
    c.fillStyle = "#4d5257"; { const [x0, y0] = q(210, 382), [x1] = q(472, 382); c.fillRect(x0, y0, x1 - x0, 680); c.strokeStyle = "#d4d6d5"; c.lineWidth = 2.4; c.beginPath(); for (let x = x0; x < x1; x += 10) { c.moveTo(x, y0); c.lineTo(x, 680); } for (let y = y0; y < 680; y += 10) { c.moveTo(x0, y); c.lineTo(x1, y); } c.stroke(); c.lineWidth = 9; c.strokeStyle = "#f0f0ec"; c.strokeRect(x0, y0, x1 - x0, 690 - y0); c.beginPath(); c.moveTo(x0, y0 + 175); c.lineTo(x1, y0 + 175); c.stroke(); c.fillStyle = "#33363a"; c.fillRect(x1 - 34, y0 + 236, 24, 42); } // 鐵網門
    for (const [P, dark] of [[[[770, 549], [893, 535], [857, 608], [822, 572], [812, 598], [806, 566]], [[806, 566], [893, 535], [822, 572], [812, 598]]], [[[1018, 459], [1114, 423], [1133, 538], [1087, 478], [1068, 506], [1066, 470]], [[1066, 470], [1114, 423], [1087, 478], [1068, 506]]]]) { poly(P, "#fbfaf4"); poly(dark, "#a9a9a4"); } // 紙飛機
    const RED = "#b8374a", NAVY = "#1f4a80", OR = "#eba63f", GR = "#4f7f68";
    for (const [x, y, r, col, tx, ty] of [[723, 522, 36, NAVY, 640, 590], [672, 493, 46, RED], [742, 354, 28, OR, 714, 440], [768, 402, 26, GR, 722, 462], [800, 515, 22, OR, 776, 566], [844, 486, 32, NAVY], [931, 300, 16, GR, 906, 336], [933, 357, 22, RED, 887, 402], [960, 469, 17, NAVY], [1022, 566, 37, OR, 965, 655], [926, 680, 37, RED], [1121, 633, 35, GR, 1082, 700], [1116, 337, 23, NAVY, 1082, 390]]) {
      const [X, Y] = q(x, y); if (tx) { const [A, B] = q(tx, ty); c.strokeStyle = "#3a3d40"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo((X + A) / 2 + 8, (Y + B) / 2 + 10, A, B); c.stroke(); }
      c.fillStyle = col; c.beginPath(); c.ellipse(X, Y, r, r * 1.06, 0.2, 0, 6.3); c.fill(); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.ellipse(X - r * 0.35, Y - r * 0.45, r * 0.16, r * 0.1, -0.6, 0, 6.3); c.fill();
    }
    const hang = (canvas, pw, pos, n) => { const tx = new THREE.CanvasTexture(canvas); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, H - 0.24), new THREE.MeshLambertMaterial({ map: tx })); m.position.set(...pos); m.rotation.y = Math.atan2(n[0], n[1]); m.receiveShadow = shadow; scene.add(m); };
    hang(cv, w - 0.2, F.P(w / 2, g + (H - 0.04) / 2, 0.02), F.n);
    hang(balloonMural(), len - 0.2, F.P(-0.03, g + (H - 0.04) / 2, -len / 2), [-F.u[0], -F.u[1]]); // 12/18 照片：朝圖書館那面長牆
  }
  /* ================= 警衛室（12/17 使用者空拍照＋夜間照片）：水泥平屋頂長著草、朝校門空地一道藍綠色弧形雨遮、靠階梯那角內凹開白色門；外圍鐵欄杆使用者說不要做 ================= */
  {
    const G = GUARD, g = lift(14.9), r = rng(1217), F = frame(libAt(0, G.d1), libAt(-8, G.d1)), bx = (s0, s1, y0, y1, d0, d1, c) => box(F, -s1, -s0, g + y0, g + y1, d0 - G.d1, d1 - G.d1, c), P = (s, y, d) => F.P(-s, g + y, d - G.d1);
    const WALL = 0xd6d6d1, TR = 0x9aa0a0, GLS = 0x86a9ad, CON = 0xb9b7af, GRAN = 0xc9c7c0;
    bx(G.s0, G.rs, -0.6, 2.75, G.d0, G.d1, WALL); bx(G.rs, G.s1, -0.6, 2.75, G.d0, G.rd, 0xe2e2dd);
    bx(G.rs, 0.3, -0.5, 0.05, G.d0 - 0.2, G.d1 + 0.1, 0xcfcdc5); // 門口那條水泥地
    // 郵局 ATM：綠色磨石子牆、金色波浪鐵門、中華郵政招牌
    bx(G.atm, G.s0, -0.6, 2.75, G.d0, G.d1 - 0.2, 0x5f8d84); bx(G.atm + 0.1, G.s0 - 0.1, 2.05, 2.45, G.d1 - 0.2, G.d1 - 0.15, 0xf4f6f2); bx(G.atm + 0.15, G.s0 - 0.15, 2.1, 2.25, G.d1 - 0.16, G.d1 - 0.12, 0x2f8a5a);
    bx(G.atm + 0.2, G.atm + 1.1, 0.25, 1.85, G.d1 - 0.16, G.d1 - 0.1, 0x6e7a5c); for (let k = 0; k < 5; k++) bx(G.atm + 0.25, G.atm + 1.05, 0.45 + k * 0.3, 0.52 + k * 0.3, G.d1 - 0.11, G.d1 - 0.07, 0xc9a648);
    bx(G.atm + 1.3, G.s0 - 0.2, 0.9, 1.7, G.d1 - 0.16, G.d1 - 0.12, 0xdfe6e3); bx(G.atm + 1.45, G.s0 - 0.35, 1.25, 1.6, G.d1 - 0.12, G.d1 - 0.1, 0x30383c);
    // 大柱子：灰色洗石子，比屋頂高一點
    bx(G.col, G.atm, -0.6, 3.4, G.d0, G.d1 + 0.2, GRAN); bx(G.col - 0.05, G.atm + 0.05, 3.4, 3.55, G.d0 - 0.05, G.d1 + 0.25, 0xd8d6cf);
    for (let k = 0; k < 4; k++) bx(G.atm + 0.03, G.atm + 0.07, 0.2, 1.7, G.d1 + 0.1 + k * 0.12, G.d1 + 0.15 + k * 0.12, k % 2 ? 0xe6d63c : 0x2c2f31); // 靠在柱子旁的黃黑桿子
    bx(G.atm - 0.05, G.s1 + 0.25, 2.75, 2.98, G.d0 - 0.2, G.d1 + 0.25, CON); // 平屋頂
    for (const [a, b, c, d] of [[G.atm - 0.05, G.s1 + 0.25, G.d0 - 0.2, G.d0 - 0.05], [G.atm - 0.05, G.s1 + 0.25, G.d1 + 0.1, G.d1 + 0.25], [G.s1 + 0.1, G.s1 + 0.25, G.d0 - 0.2, G.d1 + 0.25]]) bx(a, b, 2.98, 3.12, c, d, 0xcac8c0);
    { const q = (s0, s1, d0, d1, y, c) => W.quad(P(s0, y, d0), P(s1, y, d0), P(s1, y, d1), P(s0, y, d1), UP, c); q(G.atm, G.s1 + 0.1, G.d0 - 0.05, G.d1 + 0.1, 3, 0x9d9a8c); q(G.atm + 0.3, G.s1 - 0.5, G.d0 + 0.6, G.d1 - 1.1, 3.015, 0x8fa35c); // 屋頂上的青苔和落葉
      for (let i = 0; i < 30; i++) { const s = G.atm + 0.3 + r() * 6.6, d = G.d0 + 0.3 + r() * 3.2, w = 0.2 + r() * 0.4; q(s, s + w, d, d + w * 0.8, 3.02 + i * 0.001, [0xa9b96a, 0x7d9450, 0x9a7a55, 0xb7a67a][Math.floor(r() * 4)]); } }
    // 警衛室正面：一排櫃台窗、外面一道直條鐵欄杆
    bx(G.s0 + 0.3, G.rs - 0.3, 0.95, 2.25, G.d1, G.d1 + 0.04, 0xf0f0ec); bx(G.s0 + 0.36, G.rs - 0.36, 1.01, 2.19, G.d1 + 0.02, G.d1 + 0.06, GLS); bx(G.s0 + 0.3, G.rs - 0.3, 0.86, 0.95, G.d1, G.d1 + 0.4, 0xc9ccca);
    for (let s = G.s0 + 0.35; s < G.rs - 0.3; s += 0.16) bx(s - 0.018, s + 0.018, 0.1, 2.3, G.d1 + 0.42, G.d1 + 0.46, 0xb4babc); for (const y of [0.1, 1.2, 2.28]) bx(G.s0 + 0.3, G.rs - 0.3, y, y + 0.05, G.d1 + 0.41, G.d1 + 0.47, 0xb4babc);
    bx(G.rs + 0.35, G.rs + 1.3, 0.05, 2.15, G.rd, G.rd + 0.06, 0xf6f4ec); bx(G.rs + 0.28, G.rs + 1.37, 2.15, 2.24, G.rd, G.rd + 0.08, TR); bx(G.rs + 1.13, G.rs + 1.2, 1, 1.08, G.rd + 0.06, G.rd + 0.12, 0x6d6f70); bx(G.rs + 0.3, G.rs + 1.5, 2.6, 2.68, G.rd + 0.5, G.rd + 0.62, 0xfdfbe8);
    { // 綠棚（12/18 使用者照片）：從屋頂往外伸的薄平頂，外側兩根黃黑柱子；底下外食鐵架、白長桌、白桶、三角錐
      const H = G.shed, ST = 0xc3c9cb;
      bx(H.s0, H.s1, 2.62, 2.7, H.d0, H.d1, 0x5fae9f); bx(H.s0, H.s1, 2.52, 2.63, H.d1 - 0.1, H.d1, 0x3f7f78);
      for (let s = H.s0 + 0.5; s < H.s1; s += 0.9) bx(s, s + 0.06, 2.7, 2.73, H.d0, H.d1, 0x7cc4b6); // 浪板
      for (const s of [H.s0 + 0.9, H.s1 - 0.1]) for (let k = 0; k < 8; k++) bx(s, s + 0.1, k * 0.33, (k + 1) * 0.33, H.d1 - 0.12, H.d1 - 0.02, k % 2 ? 0xe6d63c : 0x2c2f31);
      const rack = (s0, s1, d0, d1) => { for (const s of [s0, s1 - 0.04]) for (const d of [d0, d1 - 0.04]) bx(s, s + 0.04, 0, 1.85, d, d + 0.04, ST); for (const y of [0.2, 0.6, 1, 1.4, 1.8]) { bx(s0, s1, y, y + 0.04, d0, d1, ST); bx(s0 + 0.1, s0 + 0.5, y + 0.04, y + 0.2, d0 + 0.08, d1 - 0.08, y < 1.7 ? [0xf2efe6, 0xe9b56a, 0xd98a63, 0xf6f2e4][Math.round(y / 0.4) % 4] : ST); } };
      rack(-7.4, -6.6, G.d1 + 0.6, G.d1 + 1.1); rack(-4.6, -3.8, G.d1 + 0.6, G.d1 + 1.1);
      bx(-6.4, -4.8, 0.72, 0.77, G.d1 + 0.5, G.d1 + 1.1, 0xf7f6f1); for (const s of [-6.35, -4.89]) for (const d of [G.d1 + 0.54, G.d1 + 1.02]) bx(s, s + 0.04, 0, 0.72, d, d + 0.04, 0x55595b); // 白長桌
      for (const s of [-6.2, -5.75, -5.3, -4.85]) W.geo(new THREE.CylinderGeometry(0.17, 0.15, 0.45, 10), 0xfaf8f2, M4(...P(s, 0.22, G.d1 + 0.8)));
      for (const [s, d] of [[-8.1, G.d1 + 0.9], [-7.6, G.d1 + 1.6], [-3.4, G.d1 + 1.2]]) { W.geo(new THREE.ConeGeometry(0.2, 0.7, 10), 0xf06a2c, M4(...P(s, 0.38, d))); W.geo(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 10), 0xf06a2c, M4(...P(s, 0.03, d))); W.geo(new THREE.CylinderGeometry(0.12, 0.15, 0.1, 10), 0xffffff, M4(...P(s, 0.4, d))); }
    }
    { // 12/18 使用者照片：圖書館東側草坪靠大樓那條石板地上的狗屋（木箱、咖啡色魚鱗瓦屋頂）
      const a = [17.4, -48.4], b = [23.4, -59.5], f = frame(a, b);
      for (const [s, sz] of [[4.7, 1], [6.8, 1.05]]) { const p = f.P(s, 0, 0.05), y = hAt(p[0], p[2]), w = 0.36 * sz, h = 0.55 * sz;
        box(f, s - w, s + w, y, y + h, 0.05 - w, 0.05 + w, 0xc9955c); box(f, s - w * 0.45, s + w * 0.45, y + 0.04, y + h * 0.7, 0.05 - w - 0.01, 0.05 - w + 0.01, 0x4a3426);
        for (let k = 0; k < 3; k++) { const t = k / 3, yy = y + h + 0.32 * sz * t, e = (w + 0.08) * (1 - t); box(f, s - w - 0.06, s + w + 0.06, yy, yy + 0.13 * sz, 0.05 - e, 0.05 + e, k % 2 ? 0x7a4a2c : 0x8a5634); } }
    }
    // 紫線：後面的深色亂石牆（圖書館平台的端牆，一路接到警衛室後面的山坡）
    const stone = (e, y1) => { for (let a = 0; a < e.L - 0.01; a += 0.62) for (let y = -0.4; y < y1 - 0.01; y += 0.42) { const k = 0.78 + r() * 0.4; rect(e, a, Math.min(e.L, a + 0.62), g + y, g + Math.min(y1, y + 0.42), 0, [0x6f6b62, 0x7d786c, 0x625f58][Math.floor(r() * 3)], k); } };
    const top = lift(18.2) + 0.5 - g; stone(frame(libAt(-0.3, 5.1), libAt(-0.3, 1.25)), top); box(frame(libAt(-0.1, 1.2), libAt(-1.35, 1.2)), 0, 1.25 + 0.05, g - 0.4, g + 3.4, -0.15, 0.12, 0x6f6b62); stone(offset(frame(libAt(-0.2, 1.2), libAt(-1.35, 1.2)), 0.14), 3.4);
  }
  flush();
  /* ================= 12/19 使用者四張照片：勤學樓旁的機車停車場 ================= */
  {
    const G = lift(14.9) + 0.02, r = rng(1219), RD = 0x8a3b36, WT = 0xe4e0d4, V = (s, d, y) => { const p = pkAt(s, d); return [p[0], G + y, p[1]]; };
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 6), cube = new THREE.BoxGeometry(1, 1, 1), wheel = new THREE.CylinderGeometry(0.25, 0.25, 0.13, 10).rotateX(Math.PI / 2), ball = new THREE.SphereGeometry(0.16, 8, 6), blob = new THREE.IcosahedronGeometry(1, 0);
    const bar = (a, b, w, col) => { const p = new THREE.Vector3(...a), v = new THREE.Vector3(...b).sub(p), L = v.length(); W.geo(cyl, col, new THREE.Matrix4().compose(p.addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(w, L, w))); };
    // 波浪鐵皮屋頂：一條一條深淺交錯，底下看得到淺色背面
    const roofOf = (s0, s1, d0, d1, y0, y1, cols) => { const n = Math.round((s1 - s0) / 0.45); for (let i = 0; i < n; i++) { const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n; W.quad(V(a, d0, y0), V(b, d0, y0), V(b, d1, y1), V(a, d1, y1), UP, cols[i % 2]); W.quad(V(a, d0, y0 - 0.06), V(b, d0, y0 - 0.06), V(b, d1, y1 - 0.06), V(a, d1, y1 - 0.06), DN, i % 2 ? 0xa9acab : 0xb9bcba); }
      for (const [a, b] of [[V(s0, d0, y0), V(s1, d0, y0)], [V(s0, d1, y1), V(s1, d1, y1)], [V(s0, d0, y0), V(s0, d1, y1)], [V(s1, d0, y0), V(s1, d1, y1)]]) bar(a, b, 0.05, 0x77807f); };
    // 前棚：左右兩片屋頂，左片高一點蓋過右片；白柱子、柱腳和橫梁鏽紅色
    roofOf(4.7, 18.9, 0.7, 4.4, 2.5, 3.2, [0x7f8b8b, 0x8d9997]); roofOf(4.7, 18.9, 3.9, 7.2, 2.95, 2.4, [0x7a8686, 0x899593]);
    for (const s of [5, 8.4, 11.8, 15.2, 18.6]) { for (const [d, y] of [[0.95, 2.45], [3, 2.8], [6.65, 2.4]]) { bar(V(s, d, -0.1), V(s, d, 0.5), 0.1, RD); bar(V(s, d, 0.5), V(s, d, y), 0.09, WT); } bar(V(s, 0.95, 2.3), V(s, 6.65, 2.3), 0.07, RD); bar(V(s, 0.95, 2.42), V(s, 4.2, 3.05), 0.06, WT); bar(V(s, 4, 2.3), V(s, 4, 2.9), 0.07, RD); }
    for (const [d, y] of [[1.6, 2.58], [2.8, 2.8], [5.2, 2.65], [6.3, 2.47]]) bar(V(4.8, d, y), V(18.8, d, y), 0.04, 0xc9b98f);
    // 後棚：單斜屋頂、細的鏽紅色鋼架
    roofOf(12.8, 22.1, -9.2, -0.2, 2.15, 2.6, [0x8d9997, 0x9ba6a3]);
    for (const s of [13, 17.5, 21.9]) { for (const d of [-9, -4.7, -0.5]) bar(V(s, d, -0.1), V(s, d, 2.15 + (d + 9.2) * 0.05), 0.055, RD); bar(V(s, -9, 2.08), V(s, -0.5, 2.5), 0.05, RD); }
    for (let d = -8.2; d < -0.6; d += 1.5) bar(V(12.9, d, 2.06 + (d + 9.2) * 0.05), V(22, d, 2.06 + (d + 9.2) * 0.05), 0.035, RD);
    // 機車：車頭朝 (hs, hd) 方向
    const scooter = (s, d, hs, hd) => {
      const p = pkAt(s, d), q = pkAt(s + hs, d + hd), base = M4(p[0], G, p[1], 0, Math.atan2(-(q[1] - p[1]), q[0] - p[0]) + (r() - 0.5) * 0.16), col = [0x2d2f33, 0x2d2f33, 0x3c4046, 0xe9e8e3, 0xe9e8e3, 0xb3272c, 0x6d7a86, 0x4c6f8f][Math.floor(r() * 8)], DK = 0x232427;
      const add = (g, c, x, y, z, sx = 1, sy = sx, sz = sx, rz = 0) => W.geo(g, c, base.clone().multiply(M4(x, y, z, 0, 0, rz, sx, sy, sz)));
      add(wheel, DK, 0.62, 0.25, 0); add(wheel, DK, -0.6, 0.25, 0);
      add(cube, col, -0.42, 0.55, 0, 0.82, 0.3, 0.32, -0.08); add(cube, DK, -0.3, 0.75, 0, 0.8, 0.12, 0.3); add(cube, DK, 0.17, 0.33, 0, 0.5, 0.1, 0.32);
      add(cube, col, 0.46, 0.63, 0, 0.12, 0.66, 0.4, 0.28); add(cube, col, 0.42, 0.97, 0, 0.2, 0.18, 0.26); add(cube, DK, 0.33, 1.04, 0, 0.07, 0.06, 0.66); add(cube, col, 0.64, 0.5, 0, 0.36, 0.07, 0.18);
      add(cube, 0xf2f1ea, -0.86, 0.5, 0, 0.03, 0.15, 0.24); add(cube, 0xc8332d, -0.84, 0.66, 0, 0.04, 0.08, 0.26); if (r() < 0.3) add(ball, [0xe7e5df, 0x35383d, 0xc9a44a][Math.floor(r() * 3)], -0.1, 0.92, 0);
    };
    for (const a of [5.5, 13.2]) for (let k = 0; k < 4; k++) scooter(a + 0.63 + k * 1.25, 1.85, 0.12, -1);
    for (let s = 6.14; s < 18; s += 1.27) if (r() > 0.2) scooter(s + 0.1, 5.75, 0.45, 1);
    for (let d = -1.37; d > -8.7; d -= 1.14) { if (r() > 0.12) scooter(14.1, d, -1, 0.1); if (r() > 0.12) scooter(18.75, d, 1, 0.1); if (r() > 0.2) scooter(20.95, d, -1, -0.1); }
    // 弧形洗石子矮牆、牆後花圃、黑色網格圍籬
    const E = [[5.4, 6.8], [4.3, 6.85], [3.3, 7.15], [2.7, 7.7]]; for (let i = 0; i < 3; i++) { const f = frame(pkAt(...E[i]), pkAt(...E[i + 1])); box(f, -0.04, f.L + 0.04, G - 0.4, G + 0.75, -0.13, 0.13, 0xb7b2a8); box(f, -0.06, f.L + 0.06, G + 0.75, G + 0.81, -0.16, 0.16, 0xcfcabf); }
    const fd = (s) => 7.2 + 0.1045 * s; for (let s = 2.8; s <= 23.9; s += 2.1) { bar(V(s, fd(s), 0), V(s, fd(s), 2.1), 0.045, 0x2c2e30); if (s < 22) { for (const y of [0.35, 0.8, 1.25, 1.7, 2.05]) bar(V(s, fd(s), y), V(s + 2.1, fd(s + 2.1), y), 0.016, 0x2c2e30); for (let k = 0.3; k < 2; k += 0.3) bar(V(s + k, fd(s + k), 0.3), V(s + k, fd(s + k), 2.05), 0.011, 0x2c2e30); } }
    // 盡頭矮牆（下面是勤學、篤行之間的低地）、牆邊的姑婆芋、勤學樓牆邊的冷氣室外機
    W.quad(V(17.6, -9.9, -3.6), V(23.8, -9.9, -3.6), V(23.8, -12.2, -3.6), V(17.6, -12.2, -3.6), UP, 0x7f8a62); // 矮牆腳的地面接縫底下墊一層
    W.quad(V(21.5, -10, -0.1), V(24, -10, -0.1), V(24, 0.4, -0.1), V(21.5, 0.4, -0.1), UP, 0xc3bfb4); W.quad(V(21.5, 0.4, -0.1), V(24.4, 0.4, -0.1), V(24.4, 6, -0.1), V(21.5, 6, -0.1), UP, 0x9b9b9d);
    { const f = frame(pkAt(17.8, -10.05), pkAt(23.6, -10.05)); box(f, 0, f.L, lift(12) - 0.6, G + 0.95, -0.15, 0.15, 0xb7b2a8); box(f, 0, f.L, G + 0.95, G + 1.03, -0.2, 0.2, 0xcfcabf); }
    for (let i = 0; i < 26; i++) { const d = -9.2 + i * 0.54, s = 23.1 + r() * 0.35, y = 0.35 + r() * 0.55, p = V(s, d, y); W.geo(blob, [0x4f8f45, 0x62a552, 0x3f7a3b][i % 3], M4(p[0], p[1], p[2], (r() - 0.5) * 0.8, r() * 6, (r() - 0.5) * 0.8, 0.42, 0.07, 0.34)); bar(V(s, d, 0), V(s, d, y), 0.02, 0x6f9a52); }
    for (const [d, c, h] of [[-1.6, 0xd9a92e, 1], [-2.8, 0xd9a92e, 1], [-4.6, 0xe9e7e0, 0.8], [-7.6, 0xe9e7e0, 0.8]]) { const f = frame(pkAt(10.95, d - 0.45), pkAt(10.95, d + 0.45)); box(f, 0, f.L, G, G + h, -0.18, 0.18, c); const p = V(10.95, d, h * 0.55); W.geo(new THREE.CylinderGeometry(0.3, 0.3, 0.42, 12).rotateX(Math.PI / 2), 0x8f9290, M4(p[0], p[1], p[2], 0, Math.atan2(-0.5407, 0.8411))); }
    // 藍線車位裡的深灰色休旅車
    { const p = pkAt(0.9, 5.3), q = pkAt(0, 5.3), base = M4(p[0], G, p[1], 0, Math.atan2(-(q[1] - p[1]), q[0] - p[0])), add = (g, c, x, y, z, sx = 1, sy = sx, sz = sx) => W.geo(g, c, base.clone().multiply(M4(x, y, z, 0, 0, 0, sx, sy, sz))), C1 = 0x4a505a;
      add(cube, C1, 0, 0.62, 0, 4.1, 0.62, 1.7); add(cube, 0x2f3a44, -0.35, 1.18, 0, 2.7, 0.52, 1.5); add(cube, C1, -0.4, 1.48, 0, 2.4, 0.1, 1.48); for (const x of [-1.25, 1.3]) for (const z of [-0.78, 0.78]) add(wheel, 0x232427, x, 0.33, z, 1.3); for (const z of [-0.6, 0.6]) { add(cube, 0xf4f0dc, 2.06, 0.72, z, 0.05, 0.16, 0.36); add(cube, 0xc8332d, -2.06, 0.78, z, 0.05, 0.2, 0.3); } add(cube, 0xf2f1ea, 2.07, 0.5, 0, 0.04, 0.16, 0.5); }
  }
  flush();
  /* ================= 校界矮牆、校外白色量體 ================= */
  {
    const ring = orient(C.boundary);
    edges(ring).forEach((f) => { const n = Math.max(1, Math.ceil(f.L / 2)); for (let i = 0; i < n; i++) { const s0 = (f.L * i) / n, s1 = (f.L * (i + 1)) / n, a = f.P(s0, 0, -3.2), b = f.P(s1, 0, -3.2), o = f.P(s0, 0, 3.2), o2 = f.P(s1, 0, 3.2), ya = T.gridH(a[0], a[2]), yb = T.gridH(b[0], b[2]), la = Math.min(ya, T.gridH(o[0], o[2])) - 0.6, lb = Math.min(yb, T.gridH(o2[0], o2[2])) - 0.6;
      if (Math.hypot((a[0] + b[0]) / 2 + 37.7, (a[2] + b[2]) / 2 + 48.6) < 7.6) continue; // 校門開口
      { const q = f.P((s0 + s1) / 2, 0, 0), t = (q[0] + 68) * 0.902 + (q[2] - 91.2) * 0.431, d = (q[0] + 68) * 0.431 - (q[2] - 91.2) * 0.902; if (Math.abs(d) < 1 && t > 7.6 && t < 55.6) continue; } // 小南門路邊的斑駁水泥矮牆另外做
      { const q = f.P((s0 + s1) / 2, 0, 0); if (Math.hypot(q[0] - 30.2, q[2] - 127.4) < 3) continue; } // 藝術大樓旁伸縮門開口
      if (Math.hypot(f.P((s0 + s1) / 2, 0, 0)[0] - SG.mid[0], f.P((s0 + s1) / 2, 0, 0)[2] - SG.mid[1]) < 2.7) continue; // 小南門開口
      { const fx = f.P((s0 + s1) / 2, 0, 0); if (fx[0] > 80.5 && fx[0] < 106.4 && fx[2] > (fx[0] < 100 ? -35 : -32.6) && fx[2] < -7.2) continue; } // 東側門那一段另外做
      const Q = (s, y, d) => f.P(s, y, d); W.quad(Q(s0, la, 0.45), Q(s1, lb, 0.45), Q(s1, yb + 0.9, 0.45), Q(s0, ya + 0.9, 0.45), N3(f.n), 0xd6ccb9, [0.78, 0.78, 1, 1]); W.quad(Q(s0, ya - 0.5, -0.35), Q(s1, yb - 0.5, -0.35), Q(s1, yb + 0.9, -0.35), Q(s0, ya + 0.9, -0.35), N3(f.n, -1), 0xe2d8c5, [0.8, 0.8, 1, 1]); W.quad(Q(s0, ya + 0.9, -0.35), Q(s1, yb + 0.9, -0.35), Q(s1, yb + 0.9, 0.45), Q(s0, ya + 0.9, 0.45), UP, 0xf3ecde); } });
    const r2 = rng(97);
    C.context.forEach(([lv, poly]) => { const ring2 = orient(poly), h = lv ? lv * 3.2 : 9 + Math.floor(r2() * 4) * 3.2, y = Math.min(...ring2.map(([x, z]) => hAt(x, z))) - 0.5; edges(ring2).forEach((f) => W.quad(f.P(0, y), f.P(f.L, y), f.P(f.L, y + h), f.P(0, y + h), N3(f.n), 0xf4efe5, [0.84, 0.84, 1, 1])); flat(ring2, y + h, 0xf8f4eb); });
  }

  /* ================= 東側門（12/16 使用者四張照片＋空照圖）：從門外柏油空地往裡看，左到右＝鏽色鐵欄杆、伸縮門（下去藝術大樓）、矮柱小鐵門公布欄、棕色雙開鐵門、四片彩色牌子，全部同一面；右邊高牆才往外轉 ================= */
  {
    const g = lift(SIDE_H), PEB = 0xb5b0a7, RUST = 0x7d4b36, BRN = 0x6d4331, ST = 0xd3d9dc, GOLD = 0xcfa440, fr = (p, q) => frame(p, q);
    const stick = (f, s0, y0, s1, y1, w, dd, d, col) => { const p = f.P((s0 + s1) / 2, (y0 + y1) / 2, d); W.geo(new THREE.BoxGeometry(Math.hypot(s1 - s0, y1 - y0), w, dd), col, M4(p[0], p[1], p[2], 0, -Math.atan2(f.u[1], f.u[0]), Math.atan2(y1 - y0, s1 - s0))); };
    const picket = (f, s0, s1, y0, y1, h, d = 0) => { // 鏽色鐵欄杆，可以跟著斜
      const n = Math.max(1, Math.round((s1 - s0) / 0.2)), y = (s) => y0 + ((y1 - y0) * (s - s0)) / (s1 - s0);
      for (const k of [0.12, h - 0.12]) stick(f, s0, y0 + k, s1, y1 + k, 0.06, 0.05, d, RUST); for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, big = i % 10 === 0 ? 0.05 : 0.018; box(f, s - big, s + big, y(s), y(s) + h + (big > 0.03 ? 0.1 : 0), d - big, d + big, RUST); }
    };
    const pil = (f, s, w, h, d = 0.3) => { box(f, s, s + w, g - 1, g + h, -d, d, PEB); box(f, s - 0.05, s + w + 0.05, g + h, g + h + 0.1, -d - 0.05, d + 0.05, 0xcbc6bc); };
    { // 最左邊：草地旁的鏽色鐵欄杆，底下矮牆跟著地勢走
      [SIDE.AL, ...SIDE.fence].slice(0, -1).forEach((p, i) => { const f = fr(p, SIDE.fence[i]), n = Math.ceil(f.L / 2); for (let k = 0; k < n; k++) { const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, hs = (s) => Math.max(...[-1.5, 1.5].map((d) => { const q = f.P(s, 0, d); return hAt(q[0], q[2]); })), y0 = hs(s0), y1 = hs(s1), lo = Math.min(y0, y1) - 2;
        for (const [d, m] of [[0.15, 1], [-0.15, -1]]) W.quad(f.P(s0, lo, d), f.P(s1, lo, d), f.P(s1, y1 + 0.35, d), f.P(s0, y0 + 0.35, d), N3(f.n, m), PEB); W.quad(f.P(s0, y0 + 0.35, -0.15), f.P(s1, y1 + 0.35, -0.15), f.P(s1, y1 + 0.35, 0.15), f.P(s0, y0 + 0.35, 0.15), UP, 0xcbc6bc); picket(f, s0, s1, y0 + 0.35, y1 + 0.35, 1.35); } });
    }
    { // 不鏽鋼伸縮門：整排拉開，頂端一個一個彎拱，橫過往藝術大樓的下坡路
      const f = fr(SIDE.AR, SIDE.AL), ry = -Math.atan2(f.u[1], f.u[0]); pil(f, f.L - 0.3, 0.4, 1.6, 0.2); box(f, 0.1, 0.55, g, g + 1.3, -0.26, 0.26, 0x9aa3a8); rect(f, 0.16, 0.5, g + 0.75, g + 1.1, 0.27, 0x5d666b);
      for (let s = 0.7, k = 0; s < f.L - 0.65; s += 0.4, k++) {
        for (const [a, d] of [[0, 0.16], [0.26, -0.16]]) box(f, s + a - 0.025, s + a + 0.025, g + 0.06, g + 1.32, d - 0.025, d + 0.025, ST);
        const p = f.P(s + 0.13, g + 1.32, 0); W.geo(new THREE.TorusGeometry(0.14, 0.026, 5, 9, Math.PI), ST, M4(p[0], p[1], p[2], 0, ry, 0, 1, 1.25, 1));
        if (s < f.L - 1) for (const [a, b] of [[0.15, 0.72], [0.72, 1.25]]) { stick(f, s, g + a, s + 0.4, g + b, 0.045, 0.03, 0.18, ST); stick(f, s, g + b, s + 0.4, g + a, 0.045, 0.03, 0.2, 0xb3bcc1); }
      }
      box(f, 0.1, f.L - 0.3, g + 0.01, g + 0.03, -0.1, 0.1, 0x6c7072);
    }
    { // 鐵門左邊：石柱（掛一面告示）、矮牆上的鐵欄杆，接到伸縮門
      const f = fr(SIDE.GL, SIDE.AR); pil(f, 0, 0.75, 2.05, 0.32); for (const s of [1.5, f.L - 0.35]) pil(f, s, 0.38, 1.95, 0.2);
      rect(f, 0.14, 0.6, g + 1.15, g + 1.8, 0.33, 0xf4f2ea); { const p = f.P(0.37, g + 1.6, 0.34); W.geo(new THREE.TorusGeometry(0.1, 0.025, 6, 16), 0xc9402f, M4(p[0], p[1], p[2], 0, Math.atan2(f.n[0], f.n[1]), 0)); }
      for (const [a, b] of [[0.75, 1.5], [1.88, f.L - 0.35]]) { box(f, a, b, g - 1, g + 0.45, -0.15, 0.15, PEB); picket(f, a, b, g + 0.45, g + 0.45, 1.2); }
    }
    { // 棕色雙開鐵門：右扇全開、左扇半開
      const f = fr(SIDE.GR, SIDE.GL), DK = 0x5a4034;
      for (const [h, k, c, d] of [[0.12, 1, 0.95, -1.5], [f.L - 0.06, -1, 1.45, -1.05]]) { const a = f.P(h, 0, -0.05), b = f.P(h + k * c, 0, d), e = fr([a[0], a[2]], [b[0], b[2]]), y = g + 0.14; rect(e, 0, e.L, y + 0.05, y + 0.8, 0.02, DK); rect(fr(e.b, e.a), 0, e.L, y + 0.05, y + 0.8, 0.02, DK); for (const q of [0, 0.8, 1.1, 1.75]) box(e, 0, e.L, y + q, y + q + 0.06, -0.035, 0.035, DK); for (const s of [0, e.L - 0.07]) box(e, s, s + 0.07, y, y + 1.85, -0.04, 0.04, DK); for (let s = 0.16; s < e.L - 0.1; s += 0.14) box(e, s, s + 0.03, y + 0.8, y + 1.95, -0.015, 0.015, DK); }
    }
    { // 鐵門右邊同一面：洗石子矮牆，牆頂先平、再往右斜上去；四片小牌子（紅、黃、深藍、綠）、兩根斜的金色柱子、牆頂鏽色欄杆
      const f = fr(SIDE.W0, SIDE.GR), L = f.L, S = (x) => L - x, hh = (x) => 2.1 + 2.1 * Math.max(0, (x - 2) / (L - 2)), cut = [0, 1, 2, 3, 4, 5, L];
      for (let i = 0; i < cut.length - 1; i++) { const a = cut[i], b = cut[i + 1]; for (const [d, m] of [[0.25, 1], [-0.25, -1]]) W.quad(f.P(S(a), g - 1.5, d), f.P(S(b), g - 1.5, d), f.P(S(b), g + hh(b), d), f.P(S(a), g + hh(a), d), N3(f.n, m), PEB, [0.82, 0.82, 1, 1]); W.quad(f.P(S(a), g + hh(a), -0.3), f.P(S(b), g + hh(b), -0.3), f.P(S(b), g + hh(b), 0.3), f.P(S(a), g + hh(a), 0.3), UP, 0xcbc6bc); }
      W.quad(f.P(L, g - 1.5, -0.25), f.P(L, g - 1.5, 0.25), f.P(L, g + 2.1, 0.25), f.P(L, g + 2.1, -0.25), U3(f), PEB); picket(f, 0, L - 2, g + hh(L), g + 2.1, 0.95);
      const ry = Math.atan2(f.n[0], f.n[1]), PW = 1.36, PH = 1.6, WH = 0xfbfaf4;
      // 一節一節的白色身體（相對於板子中心，公尺）；每片兩個人
      const POSE = [[[0, 1, 0.12, 1.6, 0.22], [0.1, 1.55, -0.5, 1.95, 0.11], [0.1, 1.55, 0.5, 1.9, 0.11], [0, 1.02, -0.4, 0.1, 0.16], [0, 1.02, 0.35, 0.12, 0.16]], [[0, 1, -0.14, 1.6, 0.22], [0, 1.05, 0.05, 0.1, 0.16], [0, 1.02, 0.62, 1.1, 0.15], [-0.12, 1.55, -0.6, 1.8, 0.11], [-0.12, 1.55, 0.3, 2, 0.11]], [[0, 0.7, 0.2, 1.25, 0.22], [0, 0.72, -0.45, 0.6, 0.16], [-0.45, 0.6, -0.5, 0.1, 0.14], [0, 0.72, 0.45, 0.1, 0.16], [0.2, 1.2, 0.65, 1.6, 0.11], [0.2, 1.2, -0.4, 1.3, 0.11]]], HEAD = [[0.2, 1.86], [-0.2, 1.86], [0.3, 1.52]];
      const SHAPE = [[[0, 1], [1, 0.82], [0.88, 0], [0.06, 0.12]], [[0.1, 0.92], [1, 1], [1, 0], [0, 0.22]], [[0, 0.88], [0.86, 1.06], [1, 0.05], [0, 0]], [[0, 0.9], [1, 1], [0.92, 0.02], [0.12, 0.04]]], PAIR = [[0, 1], [1, 0], [2, 0], [1, 2]];
      [0xc92f35, 0xf0c22e, 0x26357f, 0x1f9448].forEach((c, k) => {
        const x0 = 0.18 + k * 1.46, yb = g + 0.42 + k * 0.05, at = (q, d) => f.P(S(x0 + q[0] * PW), yb + q[1] * PH, d), m = SHAPE[k].reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0]), shrink = (r) => SHAPE[k].map((q) => [m[0] + (q[0] - m[0]) * r, m[1] + (q[1] - m[1]) * r]), face = (r, d, col) => W.quad(...shrink(r).map((q) => at(q, d)), N3(f.n), col);
        face(1, 0.38, c); for (let i = 0; i < 4; i++) { const p = SHAPE[k][i], q = SHAPE[k][(i + 1) % 4]; W.quad(at(p, 0.25), at(q, 0.25), at(q, 0.38), at(p, 0.38), i === 0 ? UP : i === 2 ? DN : U3(f, i === 1 ? -1 : 1), c, [0.8, 0.8, 0.8, 0.8]); } face(0.9, 0.42, WH); face(0.84, 0.46, c);
        for (let r = 0; r < 6; r++) for (let i = 0; i < 7; i++) { const X = (j) => 0.17 + (0.66 * j) / 7, Y = (j) => 0.2 + r * 0.118 + Math.sin(j * 1.25 + r * 2.1 + k) * 0.035, a = [X(i), Y(i)], b = [X(i + 1.1), Y(i + 1.1)]; stick(f, S(x0 + a[0] * PW), yb + a[1] * PH, S(x0 + b[0] * PW), yb + b[1] * PH, 0.032, 0.02, 0.48, WH); }
        PAIR[k].forEach((n, j) => { const z = 0.5, px = x0 + PW * (j ? 0.66 : 0.34), X = (v) => S(px + v * z), Y = (v) => yb + 0.28 + v * z; POSE[n].forEach(([a, b, q, h, w]) => stick(f, X(a), Y(b), X(q), Y(h), w * z * 1.25, 0.03, 0.53, 0xffffff)); const o = f.P(X(HEAD[n][0]), Y(HEAD[n][1]), 0.53); W.geo(new THREE.SphereGeometry(1, 10, 7), 0xffffff, M4(o[0], o[1], o[2], 0, ry, 0, 0.08, 0.095, 0.03)); });
      });
      for (const [k, t] of [[1, 0.11], [3, -0.1]]) { const x = 0.16 + k * 1.46; stick(f, S(x - t), g + 0.1, S(x + t), g + 2.15, 0.15, 0.14, 0.5, GOLD); }
    }
    { // 牌子右邊往外轉的洗石子高牆：到轉角是弧形，灰色雙開鐵門，上面浪板遮雨棚
      const cv = new THREE.CatmullRomCurve3(SIDE.wall.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal"), N = 24, pt = cv.getSpacedPoints(N).map((p) => [p.x, p.z]).reverse(), H = 4.4;
      for (let i = 0; i < N; i++) { const f = fr(pt[i], pt[i + 1]), e = 0.04; box(f, -e, f.L + e, g - 2.5, g + H, -0.25, 0.25, PEB); box(f, -e, f.L + e, g + H, g + H + 0.1, -0.3, 0.3, 0xcbc6bc); if (i > 9 && i % 3 === 0) box(f, 0.2, 0.5, g - 0.5, g + H - 0.6, 0.25, 0.42, 0xa8a39a);
        if (i < 10) for (let k = 0; k < 2; k++) { const s0 = (f.L * k) / 2, s1 = (f.L * (k + 1)) / 2; W.quad(f.P(s0, g + H + 0.3, 0.5), f.P(s1, g + H + 0.3, 0.5), f.P(s1, g + H + 0.75, -1.8), f.P(s0, g + H + 0.75, -1.8), UP, k ? 0x9cc7ad : 0x86b598); W.quad(f.P(s0, g + H + 0.27, 0.5), f.P(s1, g + H + 0.27, 0.5), f.P(s1, g + H + 0.72, -1.8), f.P(s0, g + H + 0.72, -1.8), DN, 0x6f9c82); } }
      const f = fr(pt[4], pt[7]), m = f.L / 2; box(f, m - 1.2, m + 1.2, g, g + 2.6, 0.05, 0.4, 0x9aa1a5); for (const k of [-1, 1]) { rect(f, Math.min(m, m + k * 1.1), Math.max(m, m + k * 1.1), g + 0.06, g + 2.5, 0.42, 0xcfd4d6); box(f, m + k * 0.12 - 0.03, m + k * 0.12 + 0.03, g + 1.05, g + 1.4, 0.42, 0.5, 0x6c7072); } rect(f, m - 0.015, m + 0.015, g + 0.06, g + 2.5, 0.43, 0x7c8488);
    }
  }
  /* ================= 東門下來的小路（12/19 使用者照片＋影片）：中間花台、樓梯旁擋土牆、冷卻水塔、矮房子（12/19 使用者：回收場不要做） ================= */
  {
    const F = frame(hkAt(0, 0), hkAt(10, 0)), m = F.n[0] * 0.858 + F.n[1] * 0.514 > 0 ? 1 : -1, PEB = 0xb5b0a7, CAP = 0xcbc6bc, IN3 = [-0.858, 0, -0.514], OUT3 = [0.858, 0, 0.514], P = (s, o, y) => { const p = hkAt(s, o); return [p[0], y, p[1]]; };
    const bx = (s0, s1, o0, o1, y0, y1, col) => box(F, s0, s1, y0, y1, Math.min(m * o0, m * o1), Math.max(m * o0, m * o1), col);
    { // 花台：洗石子矮牆、牆頂跟著右邊的樓梯往下降，上面是草
      const S = [EG.N, 15, 10, 5, 0, EG.TOP, EG.F1, EG.LAND, -11, EG.F2, -17, -20.6], T0 = 0.22;
      for (let i = 0; i < S.length - 1; i++) {
        const a = S[i], b = S[i + 1], [ya, yb] = [EG.wall(a), EG.wall(b)], [a0, a1, b0, b1] = [EG.in(a), EG.out(a), EG.in(b), EG.out(b)], la = Math.min(EG.path(a), EG.road(a)) - 1, lb = Math.min(EG.path(b - 0.05), EG.road(b)) - 1;
        W.quad(P(a, a1, la), P(b, b1, lb), P(b, b1, yb), P(a, a1, ya), OUT3, PEB, [0.85, 0.85, 1, 1]); W.quad(P(a, a0, la), P(b, b0, lb), P(b, b0, yb), P(a, a0, ya), IN3, PEB, [0.85, 0.85, 1, 1]);
        for (const [p, q, r, t, dy, c] of [[a0, a0 + T0, b0, b0 + T0, 0, CAP], [a1 - T0, a1, b1 - T0, b1, 0, CAP], [a0 + T0, a1 - T0, b0 + T0, b1 - T0, -0.06, 0x8fae5a]]) W.quad(P(a, p, ya + dy), P(a, q, ya + dy), P(b, t, yb + dy), P(b, r, yb + dy), UP, c);
      }
      for (const [s, k] of [[EG.N, 1], [-20.6, -1]]) { const y = EG.wall(s), l = EG.road(s) - 1; W.quad(P(s, EG.in(s), l), P(s, EG.out(s), l), P(s, EG.out(s), y), P(s, EG.in(s), y), [0.514 * k, 0, -0.858 * k], PEB); }
      bx(EG.N - 0.1, EG.N + 0.35, EG.in(EG.N) + 0.35, EG.in(EG.N) + 0.8, EG.road(EG.N) - 0.5, EG.wall(EG.N) + 0.95, 0xa8a39a); // 起頭的石柱
    }
    { // 樓梯靠中正堂那側的擋土牆，跟水塔平台
      { const S = [EG.TOP, EG.F1, EG.LAND, -11, -13.9], t = (s) => EG.pocket(s) + 0.55; for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], [p, q] = [EG.side(a), EG.side(b)]; W.quad(P(a, p, 12), P(b, q, 12), P(b, q, t(b)), P(a, p, t(a)), OUT3, PEB, [0.8, 0.8, 1, 1]); W.quad(P(a, p - 0.4, 12), P(b, q - 0.4, 12), P(b, q - 0.4, t(b)), P(a, p - 0.4, t(a)), IN3, PEB); W.quad(P(a, p - 0.42, t(a)), P(a, p + 0.03, t(a)), P(b, q + 0.03, t(b)), P(b, q - 0.42, t(b)), UP, CAP); } const p = EG.side(EG.TOP); W.quad(P(EG.TOP, p - 0.4, 15), P(EG.TOP, p, 15), P(EG.TOP, p, t(EG.TOP)), P(EG.TOP, p - 0.4, t(EG.TOP)), [0.514, 0, -0.858], PEB); }
      const y = 17.2; bx(-7.9, -4.1, 2.9, 5.8, y - 0.2, y + 1.1, 0x6f767c); bx(-7.95, -4.05, 2.85, 5.85, y + 1.1, y + 1.2, CAP);
      const c = hkAt(-6, 4.5), cy = (r0, r1, h, y0, col) => W.geo(new THREE.CylinderGeometry(r0, r1, h, 20), col, M4(c[0], y0 + h / 2, c[1]));
      cy(1.25, 1.25, 0.5, y + 1.2, 0x8f979b); cy(1.35, 1.2, 1.5, y + 1.7, 0xf1f0ea); cy(0.8, 1.35, 0.6, y + 3.2, 0xe6e4dc); cy(0.85, 0.8, 0.45, y + 3.8, 0xf1f0ea);
      const o = 0.8; for (let k = 0; k < 5; k++) bx(-2.6, 0.2, o - 0.8, o + 1.9 - k * 0.36, y + k * 0.17, y + (k + 1) * 0.17, k % 2 ? 0xbdb9ae : 0xb0aca1); // 上中正堂側門的階梯
      bx(-2.2, -0.2, o - 0.8, o + 0.05, y + 0.85, y + 3.05, 0xc9cfd2); bx(-1.22, -1.18, o, o + 0.08, y + 0.9, y + 2.95, 0x6c7478); for (const s of [-1.38, -1.06]) bx(s, s + 0.04, o + 0.05, o + 0.14, y + 1.75, y + 2.15, 0x5b6367);
    }
    { // 下段樓梯旁的平頂矮房子
      const y = EG.low; bx(-19.6, -14, 2.4, 6.6, y - 0.6, y + 2.35, 0xd9d5cb); bx(-19.9, -13.7, 2.4, 7, y + 2.35, y + 2.6, 0xbab5aa);
      for (const [a, b] of [[-15.6, -14.7], [-18.9, -18]]) bx(a, b, 6.5, 6.64, y, y + 2, 0x7d8a8f); bx(-17.5, -16.1, 6.5, 6.63, y + 1.1, y + 1.9, 0x6d8f98);
    }
  }
  { // 12/19 使用者影片 IMG_7386：藝術大樓牆邊的黑橘色指示牌（內容照影片）
    const [s, d] = ART_SIGN, H = 2.35, w = 0.88, c = zbAt(s, d), y = hAt(...c) + 0.1, f = frame(zbAt(s - w / 2, d), zbAt(s + w / 2, d));
    box(f, -0.14, f.L + 0.14, y - 0.5, y + 0.06, -0.22, 0.22, 0xc8503c); box(f, 0, f.L, y + 0.06, y + 0.06 + H, -0.08, 0.08, 0x23272b);
    const cv = document.createElement("canvas"); cv.width = 384; cv.height = 1024; const g = cv.getContext("2d"), OR = "#ee8a66", path = (p, col) => { g.fillStyle = col; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill(); }, ln = (a, b, col, q) => { g.strokeStyle = col; g.lineWidth = q; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }, tx = (t, a, b, q) => { g.font = `bold ${q}px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif`; g.fillText(t, a, b); };
    g.fillStyle = "#0f1319"; g.fillRect(0, 0, 384, 1024); path([[0, 0], [384, 0], [384, 10], [0, 222]], OR); ln([0, 226], [384, 14], "#f4f1ea", 6); ln([0, 322], [384, 520], OR, 8); ln([0, 840], [384, 606], "#f4f1ea", 7); g.fillStyle = OR; g.fillRect(0, 962, 384, 62);
    { // 校徽：白底三角、藍色城牆、綠黃紅三道
      const tri = [[244, 182], [334, 312], [154, 312]]; g.lineJoin = "round"; g.strokeStyle = "#f6f4ee"; g.lineWidth = 26; path(tri, "#f6f4ee"); g.stroke(); ln([244, 190], [168, 300], "#27458f", 13); ln([250, 196], [322, 304], "#27458f", 9);
      g.strokeStyle = "#27458f"; g.lineWidth = 10; g.beginPath(); g.moveTo(164, 314); for (let i = 0; i < 4; i++) { const a = 170 + i * 32; g.lineTo(a, 314); g.lineTo(a, 284); g.lineTo(a + 16, 284); g.lineTo(a + 16, 314); } g.stroke();
      [["#3f9a48", 0], ["#f0bf2c", 22], ["#d8372f", 44]].forEach(([col, o]) => { g.strokeStyle = col; g.lineWidth = 15; g.beginPath(); g.moveTo(216 + o, 266); g.quadraticCurveTo(224 + o, 232, 252 + o, 224); g.stroke(); }); }
    g.fillStyle = "#f6f4ee"; tx("藝術大樓", 34, 492, 33); ["山劇院", "山藝廊", "藝文講堂", "藝術組", "藝術類科"].forEach((v, i) => tx(v, 44, 536 + i * 37, 26)); ["復興大樓", "敬業樓", "實踐樓", "樂群樓"].forEach((v, i) => tx(v, 206, 800 + i * 42, 29));
    const arrow = (a, b, k) => { ln([a - 32 * k, b], [a + 32 * k, b], "#f6f4ee", 7); ln([a + 32 * k, b], [a + 14 * k, b - 16], "#f6f4ee", 7); ln([a + 32 * k, b], [a + 14 * k, b + 16], "#f6f4ee", 7); }; arrow(262, 592, 1); arrow(124, 884, -1);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.05, H - 0.05), new THREE.MeshLambertMaterial({ map: t })); m.position.set(c[0] - 0.935 * 0.09, y + 0.06 + H / 2, c[1] - 0.355 * 0.09); m.rotation.y = Math.atan2(-0.935, -0.355); scene.add(m);
  }
  { // 12/19 使用者影片 IMG_7386／7389：往莊敬樓後面的樓梯（兩側水泥牆）、路邊擋土牆和綠色圍網、角落石砌花台與 3 棵大榕樹的氣生根
    const PEB = 0xbdb9b0, CAP = 0xd0ccc2, DS = 0x6d6a64, NT = 0x4a9a70, r = rng(1220), low = ZB.low, top = lift(12.03), P = (s, d, y) => { const p = zbAt(s, d); return [p[0], y, p[1]]; }, U = [-0.355, 0, 0.935], N = [-0.935, 0, -0.355], neg = (v) => v.map((c) => -c);
    // 沿路方向的一道牆：d0～d1 厚，頂高 f(s)
    const wall = (S, d0, d1, f, bot = low - 0.8) => { for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], [x, y] = [f(a), f(b)]; W.quad(P(a, d1, bot), P(b, d1, bot), P(b, d1, y), P(a, d1, x), N, PEB, [0.8, 0.8, 1, 1]); W.quad(P(a, d0, bot), P(b, d0, bot), P(b, d0, y), P(a, d0, x), neg(N), PEB, [0.8, 0.8, 1, 1]); W.quad(P(a, d0 - 0.04, x), P(a, d1 + 0.04, x), P(b, d1 + 0.04, y), P(b, d0 - 0.04, y), UP, CAP); } const a = S[0], b = S[S.length - 1]; W.quad(P(a, d0, bot), P(a, d1, bot), P(a, d1, f(a)), P(a, d0, f(a)), neg(U), PEB); W.quad(P(b, d0, bot), P(b, d1, bot), P(b, d1, f(b)), P(b, d0, f(b)), U, PEB); };
    wall([ZB.T, 0, 4, 10, 16, 22.2, 30, ZB.end], 3.5, 3.95, (s) => ZB.road(s) + 0.55);
    const st = (s) => top + ((low - top) * Math.max(0, Math.min(1, s < -1 ? (s + 4) / 6 : s < 0.2 ? 0.5 : 0.5 + (s - 0.2) / 6))) + 0.95; wall([ZB.T, -1, 0.2, ZB.F], 7.02, 7.32, st);
    { // 小路下面的深色石砌擋土牆，上面水泥矮牆
      const pts = [zbAt(ZB.T, 7.25), zbAt(-6, 7.25), zbAt(-5.3, 13.9)]; for (let i = 0; i < 2; i++) { const f = frame(pts[i], pts[i + 1]); box(f, -0.1, f.L + 0.1, low - 0.8, top - 0.15, -0.2, 0.2, DS); box(f, -0.1, f.L + 0.1, top - 0.15, top + 0.85, -0.15, 0.15, PEB); box(f, -0.14, f.L + 0.14, top + 0.85, top + 0.95, -0.19, 0.19, CAP);
        for (let k = 0; k < f.L * 5; k++) { const q = 0.2 + r() * 0.16, p = f.P(0.3 + r() * (f.L - 0.6), low + 0.3 + r() * (top - low - 0.8), (r() > 0.5 ? 1 : -1) * 0.18); W.geo(new THREE.IcosahedronGeometry(1, 0), [0x7a766f, 0x625f5a, 0x86827a][k % 3], M4(p[0], p[1], p[2], 0, r() * 6, 0, q, q * 0.8, q * 0.5)); } } }
    { // 綠色圍網：路邊矮牆上一段、草磚地盡頭橫一段
      const net = (a, b, ya, yb, H) => { const f = frame(a, b), n = Math.round(f.L / 0.4), y = (s) => ya + ((yb - ya) * s) / f.L; for (let i = 0; i <= n; i++) { const s = (f.L * i) / n, g = i % 6 ? 0.012 : 0.035; box(f, s - g, s + g, y(s), y(s) + H, -g, g, i % 6 ? NT : 0x3a7a58); } const m = Math.max(1, Math.round(f.L / 3)); for (let k = 0; k < m; k++) for (let v = 0; v <= H; v += 0.35) { const s0 = (f.L * k) / m, s1 = (f.L * (k + 1)) / m, p = f.P(s0, y(s0) + v, 0), q = f.P(s1, y(s1) + v, 0), p2 = [p[0], p[1] + 0.03, p[2]], q2 = [q[0], q[1] + 0.03, q[2]]; W.quad(p, q, q2, p2, N3(f.n, 1), NT); W.quad(q, p, p2, q2, N3(f.n, -1), NT); } };
      net(zbAt(8, 3.72), zbAt(30, 3.72), ZB.road(8) + 0.55, ZB.road(30) + 0.55, 1.4); net(zbAt(9.5, 3.95), zbAt(9.5, 7.3), low, low, 1.75);
    }
    { // 石砌矮花台、落葉土、三叢抱在一起的氣生根樹幹
      const p = PLANTERS.find((q) => q.kind === "bank"), y = low + p.h; flat([...p.rim, ...p.inner], y, 0x8a5f48);
      p.rim.slice(1).forEach((b, i) => { const f = frame(p.rim[i], b); box(f, -0.12, f.L + 0.12, low - 0.5, y + 0.08, -0.18, 0.18, 0x9a968a); for (let k = 0; k < f.L * 2.2; k++) { const c = f.P(r() * f.L, low + 0.15 + r() * 0.35, (k % 2 ? 1 : -1) * 0.15), q = 0.16 + r() * 0.12; W.geo(new THREE.IcosahedronGeometry(1, 0), [0xa8a498, 0x87837a, 0xb3ae9f][k % 3], M4(c[0], c[1], c[2], 0, r() * 6, 0, q * 1.4, q, q * 0.7)); } });
      for (const [[, [x, z], s], y] of [...p.trees.map((t) => [t, low + p.h]), ...PLANTERS.find((q) => q.kind === "sci").trees.map(([i, at, k]) => [[i, at, k * 0.72], SC.h + 0.5])]) { const R0 = 0.62 * s;
        for (let i = 0; i < 18; i++) { const a = i * 0.35 + r() * 0.2, R = R0 * (i % 2 ? 1 : 0.78), q = 0.15 + r() * 0.16, dx = Math.cos(a), dz = Math.sin(a), H = 3.3 * s; W.geo(new THREE.CylinderGeometry(q * 0.65, q, H, 6), [0x9a6f52, 0x835a41, 0xb08a68][i % 3], M4(x + dx * R, y + H / 2 - 0.1, z + dz * R, -dz * 0.07, 0, dx * 0.07)); if (i % 2) W.geo(new THREE.IcosahedronGeometry(1, 0), 0x8f6a4f, M4(x + dx * (R + 0.5), y + 0.04, z + dz * (R + 0.5), 0, -a, 0, 0.6, 0.16, 0.14)); }
        for (let i = 0; i < 12; i++) { const a = r() * 6.28, R = (1.1 + r() * 0.9) * s, H = (1.4 + r() * 1.4) * s; W.geo(new THREE.CylinderGeometry(0.035, 0.03, H, 4), 0x8a6248, M4(x + Math.cos(a) * R, y + 3.4 * s - H / 2, z + Math.sin(a) * R)); } } // 垂下來的細鬚
    }
  }
  { // 12/19 使用者影片 IMG_7393／7409／7414：空橋往下的走廊、科學館南側棚架、水泥空地的鐵門、小南門
    const r = rng(1221), CD = 0xc9c5bb, BR2 = 0x5d4a40, WH = 0xf1f1ec, ST = 0xc9ced0, gy = (p) => hAt(p[0], p[1]);
    { // 走廊：兩排灰色方柱、上面一根根橫樑；科學館那側種紅葉植物
      const { w, y, posts } = SG_HALL, f = frame(zbAt(45.4, 0), zbAt(59, 0)), at = (s, d) => { const p = f.P(s, 0, d); return [p[0], p[2]]; };
      for (const s of posts) for (const d of [-w, w]) { const c = zbAt(s, d), g = frame(zbAt(s - 0.28, d), zbAt(s + 0.28, d)); box(g, 0, g.L, gy(c) - 0.8, y, -0.28, 0.28, CD); }
      { // 白色樓梯間：莊敬樓和科學館交界，屋頂橫段接到這裡
        const [a, b, p, q] = SG_HALL.tower, g = frame(zbAt(a, p), zbAt(b, p)), k = g.P(0, 0, 1)[0] < g.P(0, 0, 0)[0] ? 1 : -1, D = q - p, lo = Math.min(...[[a, p], [b, p], [a, q], [b, q]].map((v) => gy(zbAt(...v)))) - 0.6, d0 = Math.min(0, k * D), d1 = Math.max(0, k * D);
        box(g, 0, g.L, lo, y + 2.2, d0, d1, WH); box(g, -0.2, g.L + 0.2, y + 2.2, y + 2.5, d0 - 0.2, d1 + 0.2, 0xdad7cf);
        for (const v of [10.6, 13.6]) { const o = k > 0 ? [-0.04, 0] : [0, 0.04]; box(g, 1.2, g.L - 1.2, v, v + 1.5, o[0], o[1], 0x6f97a3); }
      }
      const sc = f.P(0, 0, w)[0] < f.P(0, 0, -w)[0] ? 1 : -1; // 科學館在西邊
      for (let s = 1.4; s < f.L; s += 1.25) { const p = at(s, sc * (w + 0.15 + r() * 0.3)), g = gy(p); for (let k = 0; k < 5; k++) { const t = k * 1.257 + r(); W.geo(new THREE.ConeGeometry(0.1, 0.95, 4), [0x8c2f4e, 0xc93a78, 0x6f3048][k % 3], M4(p[0] + Math.cos(t) * 0.18, g + 0.6, p[1] + Math.sin(t) * 0.18, Math.sin(t) * 0.45, 0, -Math.cos(t) * 0.45)); } }
    }
    const bar = (f, s0, s1, y, h, col, step = 0.2) => { for (const v of [0.12, h - 0.14]) box(f, s0, s1, y + v, y + v + 0.07, -0.035, 0.035, col); for (let s = s0; s <= s1 + 0.01; s += step) box(f, s - 0.02, s + 0.02, y, y + h, -0.02, 0.02, col); };
    const vine = (f, s0, s1, y, hw, n, fl) => { for (let i = 0; i < n; i++) { const p = f.P(s0 + r() * (s1 - s0), y + (r() - 0.4) * 0.4, (r() - 0.5) * 2 * hw), q = 0.22 + r() * 0.2; W.geo(new THREE.IcosahedronGeometry(1, 0), fl && i % 4 === 0 ? 0xf0c62e : [0x5f8f3e, 0x74a24a, 0x4f7d36][i % 3], fl && i % 4 === 0 ? M4(p[0], p[1] + 0.15, p[2], 0, r() * 6, 0, 0.13, 0.11, 0.13) : M4(p[0], p[1], p[2], 0, r() * 6, 0, q * 1.3, q * 0.8, q)); } };
    { // 白色棚架（開黃花的藤）、旁邊幾道白色拱形水管架
      const g = 5.4, f = frame(bdAt(72.6, 5), bdAt(77.6, 5)); for (const s of [0, 1.7, 3.3, 5]) { for (const d of [-1.35, 1.35]) box(f, s - 0.05, s + 0.05, g - 0.2, g + 2.5, d - 0.05, d + 0.05, WH); box(f, s - 0.05, s + 0.05, g + 2.42, g + 2.52, -1.35, 1.35, WH); } for (const d of [-1.35, 1.35]) for (const v of [0.8, 1.6, 2.42]) box(f, 0, 5, g + v, g + v + 0.06, d - 0.03, d + 0.03, WH); vine(f, 0.2, 4.8, g + 2.65, 1.5, 46, true); for (const d of [-1.35, 1.35]) for (let i = 0; i < 8; i++) { const p = f.P(0.3 + r() * 4.4, g + 0.5 + r() * 1.7, d); W.geo(new THREE.IcosahedronGeometry(1, 0), 0x6b9844, M4(p[0], p[1], p[2], 0, r() * 6, 0, 0.3, 0.26, 0.2)); }
      const h = frame([25.6, 119.6], [19.6, 125.6]); for (let s = 0; s <= h.L; s += h.L / 6) { const p = h.P(s, g, 0); W.geo(new THREE.TorusGeometry(1.15, 0.035, 5, 14, Math.PI), ST, M4(p[0], p[1], p[2], 0, Math.atan2(h.n[0], h.n[1]) + Math.PI / 2, 0)); } for (const [d, v] of [[0, 1.13], [-0.85, 0.75], [0.85, 0.75]]) box(h, 0, h.L, g + v, g + v + 0.05, d - 0.025, d + 0.025, ST);
    }
    { // 12/19 影片 IMG_7414／7417：小南門那段路——對面斑駁水泥矮牆和牆後的樹台、反光鏡、減速丘、宿舍牆腳紅磚花台
      const GN2 = [0x5f8f3e, 0x74a24a, 0x4f7d36, 0x8fb04f], blob = (p, y, q) => W.geo(new THREE.IcosahedronGeometry(1, 1), GN2[Math.floor(r() * 4)], M4(p[0], y, p[1], 0, r() * 6, 0, q * 1.2, q * 0.8, q));
      for (let t = 7.2; t < 55.9; t += 2) { const e = Math.min(56, t + 2.01), y = gy(bdAt(t + 1, 1)), w = frame(bdAt(t, -0.1), bdAt(e, -0.1)), b = frame(bdAt(t, -1.9), bdAt(e, -1.9));
        box(w, 0, w.L, y - 0.8, y + 1.35, -0.2, 0.2, [0xb3afa2, 0xa8a496, 0xbbb7ab][Math.floor(r() * 3)]); box(w, 0, w.L, y + 1.35, y + 1.45, -0.24, 0.24, 0x8f8d82); box(b, 0, b.L, y - 2, y + 1.2, -1.65, 1.65, 0x75863f);
        if (r() > 0.45) { const a = 0.2 + r() * 0.7, h = 0.35 + r() * 0.4; box(w, a, a + 0.7, y + h, y + h + 0.45, -0.22, 0.22, [0x9fb8b3, 0xc2a3a0, 0xa9b48d, 0xc9bf9a][Math.floor(r() * 4)]); }
        for (const k of [0.4, 1.4]) { const p = bdAt(t + k, -0.75 - r() * 0.4); blob(p, y + 1.45, 0.45 + r() * 0.2); } }
      { const p = bdAt(43, 1), y = gy(p); W.geo(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 7), 0xb5402f, M4(p[0], y + 1.25, p[1])); const ry = Math.atan2(0.431, -0.902); W.geo(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 18).rotateX(Math.PI / 2), 0xc23a2c, M4(p[0], y + 2.6, p[1], 0, ry)); W.geo(new THREE.CylinderGeometry(0.37, 0.37, 0.04, 18).rotateX(Math.PI / 2), 0xc6d6da, M4(p[0] + 0.431 * 0.07, y + 2.6, p[1] - 0.902 * 0.07, 0, ry)); }
      { const f = frame(bdAt(-5, 1), bdAt(-5, 8.6)), n = 12, w = f.L / n; for (let i = 0; i < n; i++) { const p = f.P((i + 0.5) * w, 0, 0), y = gy([p[0], p[2]]); box(f, i * w, (i + 1) * w, y - 0.1, y + 0.06, -0.2, 0.2, i % 2 ? 0x3b3d3f : 0xf0eee6); } }
      for (let s = 3; s < 17.9; s += 1.5) { const f = frame(dmAt(s, 0.36), dmAt(s + 1.5, 0.36)), y = gy(dmAt(s + 0.75, 1.2)); box(f, 0, f.L, y - 0.6, y + 0.34, -0.3, 0.3, 0xa9503d); box(f, 0, f.L, y + 0.34, y + 0.4, -0.2, 0.2, 0x7f9a4a); if (s > 14) continue; if (Math.floor(s / 1.5) % 3 === 0) blob(dmAt(s + 0.7, 0.35), y + 0.5, 0.24); }
    }
    { // 12/19 影片 IMG_7410／7411：科學館中庭——一樓教室（白牆、橘黃色牆裙）、二樓走廊、轉角小機房、樓梯旁的白磁磚牆
      const g = SC.h, OR = 0xe09a34, WL = 0xf4f2ec, GL = 0x55737a, face = (a, b, to) => { const f = frame(scAt(...a), scAt(...b)), m = f.P(f.L / 2, 0, 0), t = scAt(...to), k = (t[0] - m[0]) * f.n[0] + (t[1] - m[2]) * f.n[1] > 0 ? 1 : -1; return [f, (s0, s1, y0, y1, d0, d1, c) => box(f, s0, s1, y0, y1, Math.min(k * d0, k * d1), Math.max(k * d0, k * d1), c)]; };
      const y2 = 9.65, room = (B, L, win, door) => { B(0, L, g - 0.4, g + 0.15, 0, 2, 0xc9c8c1); B(0, L, g, y2, 0, 0.62, WL); B(0, L, g + 0.15, g + 1.15, 0.62, 0.66, OR); B(0, L, y2, y2 + 0.2, 0, 2.1, WL); B(0, L, y2 + 0.2, y2 + 1.25, 1.95, 2.1, WL); B(0, L, y2 + 1.25, y2 + 1.33, 1.9, 2.15, 0xd9b27a);
        for (const [a, b] of win) { B(a - 0.08, b + 0.08, g + 1.4, g + 3, 0.62, 0.68, 0x8d9790); B(a, b, g + 1.48, g + 2.92, 0.68, 0.7, GL); for (let s = a; s < b; s += 0.6) B(s - 0.02, s + 0.02, g + 1.48, g + 2.92, 0.7, 0.72, 0xd7dbd6); } for (const [s, c] of door) B(s, s + 1.05, g + 0.15, g + 2.45, 0.62, 0.7, c); };
      { const [f, B] = face([20.2, 16.9], [43.3, 16.4], [30, 10]); room(B, f.L, [[1.6, 4.4], [7.6, 10.6], [15.4, 19]], [[5, 0xa9a39a], [11.2, 0xa9a39a], [14, 0xa9a39a]]); B(12.5, 13.8, g + 1.4, g + 2.5, 0.66, 0.72, 0x2e7561); B(6.3, 7.1, g + 1.4, g + 2.4, 0.66, 0.72, 0xd8d3c3); B(20.4, 22.4, g + 0.15, g + 2.9, 0.62, 0.7, 0xb9bec0); B(20.4, 22.4, g + 2.5, g + 2.9, 0.7, 0.73, 0x2f4f86); }
      { const [f, B] = face([18.7, 15], [18.7, 12.4], [30, 13]); B(0, f.L, g, y2, 0, 0.62, WL); B(0, f.L, g + 0.15, g + 1.15, 0.62, 0.66, OR); B(0.4, 2.1, g + 1.5, g + 2.6, 0.62, 0.68, 0xc9cfc9); B(0, f.L, y2, y2 + 1.25, 0.5, 0.75, WL); B(0.8, 1.7, y2 + 0.4, y2 + 0.95, 0.75, 0.79, 0xc2273a); }
      { const [f, B] = face([23.6, 7.2], [23.6, 11.7], [30, 9]); for (let i = 0; i < 4; i++) { const y = y2 + i * 3.6; B(0, f.L, y, y + 0.2, 0, 1.7, WL); B(0, f.L, y + 0.2, y + 1.2, 1.55, 1.7, WL); } B(1, 4.4, g - 0.3, g + 2.3, 0, 1.9, 0xe8e1c8); B(0.95, 4.45, g + 2.3, g + 2.4, 0, 1.95, 0xcfc8ae); for (const s of [2.1, 3.3]) B(s - 0.02, s + 0.02, g, g + 2.2, 1.9, 1.92, 0xb5ae96); }
      { const [f, B] = face([43.4, 13.28], [51, 12.6], [47, 8]); B(0, f.L, g - 0.5, 10.9, 0, 0.14, 0xeceae4); B(3, 5.4, 7.1, 9.5, 0.14, 0.17, 0x6b6f6d); B(3, 5.4, 7.1, 7.95, 0.17, 0.19, OR); for (let i = 0; i < 8; i++) B(3.1 + i * 0.28, 3.4 + i * 0.28, 7.2 + i * 0.22, 7.32 + i * 0.22, 0.19, 0.26, 0x3a2f33); B(2.6, 5.8, 9.5, 10.6, 0.14, 0.5, WL);
        const p = scAt(46.3, 12.45); W.geo(new THREE.CylinderGeometry(0.26, 0.18, 0.34, 10), 0xd2cdc2, M4(p[0], 7.37, p[1])); for (let i = 0; i < 8; i++) W.geo(new THREE.IcosahedronGeometry(1, 0), i % 2 ? 0x86b83f : 0x6fa233, M4(p[0] + (r() - 0.5) * 0.7, 7.8 + r() * 0.7, p[1] + (r() - 0.5) * 0.7, r(), r() * 6, 0, 0.26, 0.16, 0.26)); }
      { const f = frame(scAt(51.2, 13.1), scAt(55, 12.9)); box(f, 0, f.L, 6, 10, -0.2, 0.2, 0x8a887e); box(f, -0.05, f.L + 0.05, 10, 10.12, -0.25, 0.25, 0x7c9152); } // 長青苔的矮牆
      { const [f, B] = face([54.5, 11.1], [55, 17.2], [50, 14]); B(0, f.L, 8.5, 12.4, 0, 0.08, 0xe4e0d8); B(3, 4.8, 10.2, 11.6, 0.08, 0.14, 0x6f8f80); B(3.1, 4.7, 10.3, 11.5, 0.14, 0.16, 0x8a6f78); B(2.8, 5, 11.75, 11.85, 0.08, 0.8, 0x7dbf9f); } // 綠色雨遮的窗
      { const [f, B] = face([59.5, 10.36], [68, 9.26], [64, 5]); B(0.6, 5.2, 9, 9.85, 0.1, 0.65, 0x4fb4c8); B(0.6, 5.2, 9.85, 11.1, 0.1, 0.16, 0x67c3d2); B(1, 4.8, 10.2, 10.8, 0.16, 0.18, 0xdfe9e6); B(1, 2.7, 9.1, 9.6, 0.65, 0.67, 0x2c6f80); B(3, 4.8, 9.1, 9.6, 0.65, 0.67, 0x2c6f80); } // 莊敬樓前藍色馬賽克洗手台
    }
    { // 12/19 使用者照片：往小田園的岔路
      const GR = 0xb7b5ad, CM = 0xcfccc2, fr2 = (s0, d0, s1, d1) => frame(fkAt(s0, d0), fkAt(s1, d1)), lv = (p) => gy([p[0], p[2]]);
      const fenceOn = (f, base, n, top) => { const L = f.L, N = Math.max(1, Math.round(L / 3)); for (let k = 0; k <= N; k++) { const s = (L * k) / N, y = base(s); box(f, s - 0.2, s + 0.2, y - 0.4, y + top + 0.2, -0.2, 0.2, GR); box(f, s - 0.26, s + 0.26, y + top + 0.2, y + top + 0.32, -0.26, 0.26, 0xcbc9c1); if (k < N) { const a = s + 0.2, b = s + L / N - 0.2, ym = base((a + b) / 2); bar(f, a + 0.1, b - 0.1, ym + n, top - n, BR2, 0.22); if (n > 0.3) { box(f, a, b, ym - 0.6, ym + n - 0.1, -0.14, 0.14, CM); box(f, a, b, ym + n - 0.1, ym + n, -0.2, 0.2, 0xdedbd2); } } } };
      { const [a, b, d] = FK.wall, f = fr2(a, d, b, d); fenceOn(f, (s) => lv(f.P(s, 0, 0)), 0.95, 1.95); // 灰石柱、水泥矮牆、棕色鐵欄杆；柱頂一面反光鏡
        const p = fkAt(a + 1.2, d), y = gy(p) + 2.75, ry = Math.atan2(0.273, -0.962); box(f, 1.16, 1.24, gy(p) + 1, y, -0.04, 0.04, 0x9aa0a2); W.geo(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 18).rotateX(Math.PI / 2), 0xc4583e, M4(p[0], y, p[1], 0, ry)); W.geo(new THREE.CylinderGeometry(0.35, 0.35, 0.04, 18).rotateX(Math.PI / 2), 0xc6d6da, M4(p[0] + 0.273 * 0.07, y, p[1] - 0.962 * 0.07, 0, ry)); }
      { // 校界：石板路、水泥空地外側的棕色鐵欄杆（站在原本的矮牆上）
        for (const [p, q] of [[bdAt(58, 0), [-5.8, 120.9]], [[-5.8, 120.9], [26.6, 131.8]]]) { const f = frame(p, q); fenceOn(f, (s) => lv(f.P(s, 0, 0)) + 0.85, 0.05, 1.15); } }
      { // 不鏽鋼伸縮門：一格一格交叉，尖頂
        const f = fr2(FK.gate, -2.5, FK.gate, 2.5), g = gy(fkAt(FK.gate, 0)), n = 14, w = f.L / n; for (let k = 0; k <= n; k++) { const s = k * w; box(f, s - 0.03, s + 0.03, g + 0.08, g + 1.35, -0.14, 0.14, ST); const t = f.P(s, g + 1.45, 0); W.geo(new THREE.ConeGeometry(0.05, 0.2, 5), ST, M4(t[0], t[1], t[2])); if (k < n) for (const m of [1, -1]) for (const v of [0.35, 0.95]) { const c = f.P(s + w / 2, g + v, 0), A = Math.atan2(0.55, w); W.geo(new THREE.BoxGeometry(Math.hypot(w, 0.55), 0.035, 0.035), 0xaab1b4, M4(c[0], c[1], c[2], 0, -Math.atan2(f.u[1], f.u[0]), m * A)); } } box(f, 0, f.L, g + 0.02, g + 0.1, -0.12, 0.12, 0x8d9497); }
      { // 左邊的水泥小機房：朝路那面鐵捲門、側面爬梯、門口綠色地墊
        const [a, b, p, q] = FK.shed, f = fr2(a, q, b, q), k = f.n[0] * -0.962 + f.n[1] * -0.273 > 0 ? 1 : -1, D = q - p, o = (x, y) => [Math.min(k * x, k * y), Math.max(k * x, k * y)], g = Math.min(...[[a, p], [b, p], [a, q], [b, q]].map((v) => gy(fkAt(...v)))), B = (s0, s1, y0, y1, d0, d1, c) => { const [m, n] = o(d0, d1); box(f, s0, s1, g + y0, g + y1, m, n, c); };
        B(0, f.L, -0.6, 3.6, -D, 0, 0xc3c2bd); B(-0.1, f.L + 0.1, 3.6, 3.8, -D - 0.1, 0.1, 0xd8d6d0); B(3.4, 5.4, 0, 2.5, 0, 0.06, 0x8d9296); for (let y = 0.25; y < 2.5; y += 0.25) B(3.4, 5.4, y, y + 0.03, 0.06, 0.08, 0x6f7478); { const top = Math.max(...[3.2, 4.4, 5.6].flatMap((s) => [0.2, 0.7, 1.2].map((d) => lv(f.P(s, 0, k * d))))) - g; B(3.2, 5.6, top - 0.3, top + 0.05, 0.1, 1.2, 0x3f9b73); }
        for (const s of [1, 1.5]) B(s, s + 0.06, 0.3, 3.7, 0.12, 0.18, 0xb39a72); for (let y = 0.5; y < 3.6; y += 0.35) B(1, 1.56, y, y + 0.05, 0.12, 0.17, 0xb39a72); B(2.5, 2.7, 2.7, 2.85, 0, 0.35, 0x3a3f42); }
      const blob = (p, y, q, c) => W.geo(new THREE.IcosahedronGeometry(1, 1), c, M4(p[0], y, p[1], 0, r() * 6, 0, q * 1.1, q * 0.85, q)), GN2 = [0x5f8f3e, 0x74a24a, 0x4f7d36, 0x8fb04f];
      const pot = (p, big, c = 0xa8583c) => { const g = gy(p); W.geo(new THREE.CylinderGeometry(0.26 * big, 0.18 * big, 0.36 * big, 10), c, M4(p[0], g + 0.18 * big, p[1])); box(frame(p, [p[0] + 0.05, p[1]]), 0, 0.05, g + 0.3, g + 0.95 * big, -0.02, 0.02, 0x7a5c40); for (let k = 0; k < 4; k++) blob([p[0] + (r() - 0.5) * 0.4, p[1] + (r() - 0.5) * 0.4], g + (0.75 + r() * 0.5) * big, 0.22 * big, GN2[k]); };
      { // 左邊花床：黑褐色石頭邊、矮灌木、一盆黃花
        const B = FK.bed; for (let i = 0; i < 2; i++) { const f = frame(B[i], B[i + 1]); for (let s = 0.2; s < f.L; s += 0.42) { const p = f.P(s, 0, 0); W.geo(new THREE.DodecahedronGeometry(1, 0), [0x5f5a52, 0x6f6a61, 0x514d47][Math.floor(r() * 3)], M4(p[0], lv(p) + 0.1, p[2], r(), r() * 6, r(), 0.27, 0.2, 0.2)); } }
        for (const [s, d, q] of [[-9, -3.8, 0.5], [-7.4, -4.4, 0.45], [-5.8, -3.6, 0.6], [-4.3, -4.5, 0.5], [-3, -3.6, 0.62], [-1.9, -4.2, 0.4]]) { const p = fkAt(s, d); blob(p, gy(p) + q * 0.6, q, GN2[Math.floor(r() * 4)]); } const y0 = fkAt(-0.1, -3.3); pot(y0, 1.25); for (let k = 0; k < 5; k++) W.geo(new THREE.IcosahedronGeometry(0.06, 0), 0xf2c52e, M4(y0[0] + (r() - 0.5) * 0.7, gy(y0) + 1.2 + r() * 0.5, y0[1] + (r() - 0.5) * 0.7)); }
      for (const [s, d, c] of [[2.2, 3.5, 0x3f6f63], [3.2, 3.6, 0xa8583c], [4.2, 3.5, 0xa8583c]]) pot(fkAt(s, d), 1, c); // 牆內側一排盆栽
      { // 小田園：石頭邊、棕色尖頭木柵欄、菜和小花
        const g = FK.garden, WD = 0x7a5238; for (let i = 0; i < 4; i++) { const f = frame(g[i], g[i + 1]); for (let s = i ? 0.1 : 0; s < f.L; s += 0.17) { if (!i && s < f.L - 1.8) continue; const p = f.P(s, 0, 0), y = lv(p); box(f, s - 0.045, s + 0.045, y, y + 0.5, -0.02, 0.02, WD); W.geo(new THREE.ConeGeometry(0.06, 0.1, 4), WD, M4(p[0], y + 0.55, p[2])); } for (let s = i ? 0 : f.L - 1.8; s < f.L - 0.05; s += 0.9) { const e = Math.min(f.L, s + 0.9), p = f.P((s + e) / 2, 0, 0), y = lv(p); box(f, s, e, y + 0.22, y + 0.28, -0.035, 0.035, WD); if (i === 1 || i === 2) box(f, s + 0.02, e - 0.02, y - 0.2, y + 0.14, 0.15, 0.4, 0x8b867b); } }
        for (let k = 0; k < 46; k++) { const p = gdAt(25 + r() * 9.2, 2.4 + r() * 3); if (!inPoly(p[0], p[1], g)) continue; const q = 0.14 + r() * 0.2; blob(p, gy(p) + q * 0.6, q, GN2[Math.floor(r() * 4)]); if (k % 6 === 0) W.geo(new THREE.IcosahedronGeometry(0.07, 0), [0xe8604c, 0xf2c52e, 0xf1f1ec][k % 3], M4(p[0], gy(p) + q * 1.4 + 0.05, p[1])); } }
    }
    { // 水泥空地：棕色鐵門（半開）、下斜坡的不鏽鋼扶手
      const f = frame(bdAt(57, 0.5), bdAt(57, 3.2)), g = gy(bdAt(57, 2)); bar(f, 0, f.L, g, 1.85, BR2); box(f, f.L - 0.06, f.L + 0.06, g - 0.3, g + 2, -0.06, 0.06, BR2); box(f, -0.5, 0, g - 0.5, g + 2.1, -0.25, 0.25, 0xaaa69c);
      for (let t = 50; t < 56.5; t += 1.3) { const a = bdAt(t, 2.6), b = bdAt(t + 1.3, 2.6); bar(frame(a, b), 0, 1.3, (gy(a) + gy(b)) / 2, 1.05, ST, 0.16); }
    }
    { // 小南門：棕色雙開鐵柵門、門上爬滿藤、兩側水泥柱，旁邊兩面反光鏡和「停車再開」牌子
      let f = frame(bdAt(0, 0), bdAt(12, 0)), S = (t) => t; if (f.n[0] * 0.431 - f.n[1] * 0.902 < 0) { f = frame(bdAt(12, 0), bdAt(0, 0)); S = (t) => 12 - t; }
      const g = gy(bdAt(3.8, 1.2)), bx = (t0, t1, y0, y1, d0, d1, c) => box(f, Math.min(S(t0), S(t1)), Math.max(S(t0), S(t1)), g + y0, g + y1, d0, d1, c), { a, b } = SG, m = (a + b) / 2;
      for (const [p, q] of [[a, m - 0.05], [m + 0.05, b]]) bar(f, Math.min(S(p), S(q)), Math.max(S(p), S(q)), g + 0.06, 2.25, BR2, 0.19); for (const t of [a, m, b]) bx(t - 0.07, t + 0.07, -0.3, 2.45, -0.07, 0.07, BR2); bx(a, b, 2.4, 2.5, -0.05, 0.05, BR2); bx(m - 0.35, m + 0.35, 1.05, 1.12, 0.03, 0.1, 0x3b3029);
      for (const t of [a - 0.75, b + 0.1]) { bx(t, t + 0.65, -0.6, 1.75, -0.35, 0.35, 0xa5a198); bx(t - 0.05, t + 0.7, 1.75, 1.85, -0.4, 0.4, 0xc4c0b6); } vine(f, Math.min(S(a - 0.6), S(b + 0.6)), Math.max(S(a - 0.6), S(b + 0.6)), g + 2.55, 0.3, 44, false);
      for (const t of [8.4, 10]) { const p = f.P(S(t), 0, 0.95), y = gy([p[0], p[2]]), ry = Math.atan2(f.n[0], f.n[1]); W.geo(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 7), 0xa4abae, M4(p[0], y + 1.6, p[2])); W.geo(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 18).rotateX(Math.PI / 2), 0xb23a32, M4(p[0] + f.n[0] * 0.06, y + 3.15, p[2] + f.n[1] * 0.06, 0, ry)); W.geo(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 18).rotateX(Math.PI / 2), 0xbfd6dd, M4(p[0] + f.n[0] * 0.12, y + 3.15, p[2] + f.n[1] * 0.12, 0, ry)); }
      { const y = gy(bdAt(8.4, 0.95)) - g; bx(8.12, 8.68, y + 1.5, y + 2.5, 1.01, 1.05, 0xf7f6f1); for (let k = 0; k < 4; k++) bx(8.34, 8.46, y + 0.3 + k * 0.3, y + 0.45 + k * 0.3, 0.89, 1.01, 0xe6b422); sign("停車再開", f, S(8.4), g + y + 2, 0.23, { vertical: true, color: "#22262a", d: 1.07 }); }
    }
  }
  { // 藝術大樓到莊敬樓的空橋（12/19 影片 IMG_7393）：橋面在 2 樓、上面一片屋頂，兩側花槽種矮灌木，底下走人走車
    const f = frame(brAt(0, 0), brAt(BR.L, 0)), { w, y, L } = BR, CC = 0xdad7cf, CD = 0xc9c5bb, r = rng(1219);
    box(f, -0.4, L, y - 0.5, y, -w, w, CC);
    { const Y = SG_HALL.y, all = [SG_HALL.main, ...SG_HALL.arms], g = frame(zbAt(0, 0), zbAt(10, 0)), k = g.n[0] * -0.935 + g.n[1] * -0.355 > 0 ? 1 : -1, R = (a, b, p, q, y0, y1, c) => box(g, a, b, y0, y1, Math.min(k * p, k * q), Math.max(k * p, k * q), c);
      for (const [a, b, p, q] of all) { R(a, b, p, q, Y, Y + 0.45, CC); R(a + 0.3, b - 0.3, p === 4.2 ? p - 0.35 : p + 0.3, q === -4.5 ? q + 0.35 : q - 0.3, Y + 0.45, Y + 0.5, 0x63666a); } // 深灰屋面、白邊
      for (let s = 24; s < 59; s += 5.2) R(s, s + 0.08, -4.2, 3.9, Y + 0.5, Y + 0.52, 0x54575b); }
    for (const t of [...BR.posts, 16.6]) { for (const d of [-w + 0.25, w - 0.25]) { const p = brAt(t, d); box(f, t - 0.25, t + 0.25, t > 16 ? y : hAt(p[0], p[1]) - 0.8, y + 3, d - 0.25, d + 0.25, CD); } box(f, t - 0.18, t + 0.18, y - 0.8, y - 0.5, -w, w, CD); }
    for (const k of [-1, 1]) for (const [a, b] of [[0, 2.3], [2.9, 5.3], [5.9, 12.6], [13.2, 16.3]]) {
      const d0 = k > 0 ? w - 0.55 : -w - 0.1, d1 = d0 + 0.65; box(f, a, b, y, y + 0.95, d0, d1, CC); box(f, a + 0.08, b - 0.08, y + 0.95, y + 0.98, d0 + 0.08, d1 - 0.08, 0x6d5a42);
      for (let s = a + 0.5; s < b - 0.3; s += 0.75) { const p = f.P(s, y + 1.15, (d0 + d1) / 2), q = 0.34 + r() * 0.14; W.geo(new THREE.IcosahedronGeometry(1, 1), [0x7fa052, 0x6d9148, 0x8fae5a][Math.floor(r() * 3)], M4(p[0], p[1], p[2], r(), r() * 3, 0, q, q * 0.8, q * 0.8)); }
    }
  }
  { // 校門校名石的金字：位置跟 makeProps 裡的校門同一組座標（a＝8.9、d＝2.3）
    const c = [-37.7, -48.64], F = { u: [0.417, -0.909], n: [-0.909, -0.417], P: (s, h, d) => [c[0] + 0.417 * s - 0.909 * d, h, c[1] - 0.909 * s - 0.417 * d] }, p = F.P(-8.9, 0, 2.3);
    sign("臺北市立復興高級中學", F, -8.9, hAt(p[0], p[2]) + 1.22, 0.36, { color: "#e3bf62", d: 2.47 });
  }
  flush();
  return { roofs, keep, keepLine };
}

/* ---------- 小物件：黃色圓燈、野餐桌、白色雕塑、校門、圍欄 ---------- */
export function makeProps({ scene, C, T, mats, shadow }) {
  const hAt = T.gridH, W = new Buf(), box = (x, y, z, a, h, b, ry, col) => W.geo(new THREE.BoxGeometry(a, h, b), col, M4(x, y + h / 2, z, 0, ry, 0));
  const lamp = (x, z) => { const q = planterOf(x, z), y = q?.y ? q.y(x, z) + q.h : hAt(x, z); W.geo(new THREE.CylinderGeometry(0.06, 0.09, 3.4, 7), 0x7b4a42, M4(x, y + 1.7, z)); W.geo(new THREE.SphereGeometry(0.34, 14, 10), 0xf6b73c, M4(x, y + 3.6, z), (a, b, c, n) => 0.95 + n * 0.12); };
  [[-30, -36], libAt(4.9, 6.9), [-4, -48], libAt(8, 6.9), [19.4, -51], fxAt(-12.2, 5.4), fxAt(1.1, 5.6), fxAt(23.6, 1.75), [45, -48], awAt(12.1, 1.75), [10, -69], [-3, -76], twAt(-2.4, 4.4)].forEach((p) => lamp(...p));
  const table = (x, z, ry) => { const y = hAt(x, z), c = Math.cos(ry), s = Math.sin(ry); box(x, y + 0.68, z, 1.9, 0.09, 0.85, ry, 0xa8754f); for (const d of [-0.75, 0.75]) box(x + s * d, y + 0.38, z + c * d, 1.9, 0.08, 0.3, ry, 0x9a6a47); for (const e of [-0.6, 0.6]) box(x + c * e, y, z - s * e, 0.1, 0.68, 1.5, ry, 0x7e5539); };
  table(4, -73.6, -0.46); table(12, -69.6, -0.46); table(20, -65.8, -0.46);
  // 12/14 使用者：圖書館第二段樓梯左邊的平台，放一組跟復興大樓前一樣的桌椅
  table(...libAt(4.9, 1.4), -0.46); // 12/16 使用者：桌椅在內側（靠圖書館），兩棵龍柏在矮牆邊（world.js）
  // 白色拱形雕塑：三條交會的弧線（照片 6、24）
  { // 12/16 使用者空拍照：比想像中小，大約兩個人寬、1.5 個人高——上面一個白色圓環，四支往外張開的彎腳，腳下幾顆石頭，沒有底座
    const [x, z] = ARCH, y = hAt(x, z), r0 = 1.16, H = 2.6, WHT = 0xfdfbf5; W.geo(new THREE.TorusGeometry(r0, 0.16, 8, 30), WHT, M4(x, y + H, z, Math.PI / 2, 0, 0, 1, 1, 0.8));
    for (const a of [0.6, 1.95, 3.75, 5.1]) { const c = Math.cos(a), s = Math.sin(a), q = (r, h) => new THREE.Vector3(x + c * r, y + h, z + s * r); for (const t of [-0.09, 0, 0.09]) W.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([q(r0 - 0.02, H), q(1.5, 2), q(1.73, 1.15), q(1.85, -0.1)].map((p, i) => p.add(new THREE.Vector3(-s * t * (1 + i * 0.5), 0, c * t * (1 + i * 0.5))))), 12, 0.085, 6, false), WHT, M4(0, 0, 0)); }
    for (const [dx, dz, s] of [[0.15, -0.2, 0.3], [1.95, 0.9, 0.34], [2.2, 0.35, 0.26]]) W.geo(new THREE.IcosahedronGeometry(1, 1), 0xb9b5ab, M4(x + dx, y + s * 0.4, z + dz, 0.3, dx * 3, 0, s * 1.3, s * 0.75, s)); }
  // 校門（12/16 使用者照片，從校外往裡看）：左邊兩根矮柱＋白色水滴、金色弧線；中間綠色伸縮門；右邊兩根柱子頂著一疊白色雲朵、金色線圈；最右邊黑色校名石
  { // a＝從校外看由左到右（公尺，0 在伸縮門中間偏左）、d＝往校外
    const u = [-0.417, 0.909], n = [-0.909, -0.417], c = [-37.7, -48.64], y = hAt(-36, -47), ry = -Math.atan2(u[1], u[0]), at = (a, d) => [c[0] + u[0] * a + n[0] * d, c[1] + u[1] * a + n[1] * d];
    const CON = 0xc6c3bc, WH = 0xfdfbf5, GO = 0xc9a44c;
    const gb = (a0, a1, y0, y1, d0, d1, col) => { const p = at((a0 + a1) / 2, (d0 + d1) / 2); W.geo(new THREE.BoxGeometry(a1 - a0, y1 - y0, d1 - d0), col, M4(p[0], y + (y0 + y1) / 2, p[1], 0, ry, 0)); };
    const oval = (a, h, rx, rh, rd, d = 0, col = WH) => { const p = at(a, d); W.geo(new THREE.SphereGeometry(1, 20, 12), col, M4(p[0], y + h, p[1], 0, ry, 0, rx, rh, rd)); };
    const tube = (pts, r, col, d = 0) => W.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, h, e = 0]) => { const p = at(a, d + e); return new THREE.Vector3(p[0], y + h, p[1]); })), 26, r, 8, false), col, M4(0, 0, 0));
    const stick = (a0, h0, a1, h1, w, dd, d, col) => { const p = at((a0 + a1) / 2, d), L = Math.hypot(a1 - a0, h1 - h0); W.geo(new THREE.BoxGeometry(L, w, dd), col, M4(p[0], y + (h0 + h1) / 2, p[1], 0, ry, Math.atan2(h1 - h0, a1 - a0))); };
    // 柱子：洗石子柱身，正反兩面都有金色底、白色風帆
    const pillar = (a0, a1, h) => {
      gb(a0, a1, -0.5, h, -0.45, 0.45, CON); const w = a1 - a0 - 0.12, H = h - 0.3;
      const s1 = new THREE.Shape(); s1.moveTo(0, 0); s1.lineTo(w, 0); s1.lineTo(w, H * 0.2); s1.quadraticCurveTo(w * 0.35, H * 0.26, 0, H * 0.55); s1.lineTo(0, 0);
      const s2 = new THREE.Shape(); s2.moveTo(w * 0.1, H * 0.98); s2.quadraticCurveTo(w * 0.95, H * 0.85, w, H * 0.3); s2.quadraticCurveTo(w * 0.45, H * 0.42, w * 0.1, H * 0.98);
      for (const k of [1, -1]) { gb(a0 + 0.06, a1 - 0.06, 0.15, h - 0.15, k > 0 ? 0.45 : -0.47, k > 0 ? 0.47 : -0.45, GO); for (const s of [s1, s2]) { const p = at(k > 0 ? a0 + 0.06 : a1 - 0.06, k * 0.47); W.geo(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 8 }), WH, M4(p[0], y + 0.15, p[1], 0, k > 0 ? Math.atan2(n[0], n[1]) : Math.atan2(-n[0], -n[1]), 0)); } }
    };
    for (const [a0, a1, h] of [[-7.2, -6.05, 2.8], [-5.1, -4.05, 2.8], [3.75, 4.8, 3.3], [6.35, 7.35, 3.3]]) pillar(a0, a1, h);
    // 兩扇小門：金色鏤空波浪片
    for (const [a0, a1, h] of [[-6.05, -5.1, 1.95], [4.8, 6.35, 2.1]]) { gb(a0, a1, 0.08, h, -0.03, 0.03, 0x57472c); for (const s of [0.08, h]) gb(a0, a1, s - 0.04, s + 0.04, -0.07, 0.07, GO);
      for (let r = 0, yy = 0.22; yy < h - 0.1; yy += 0.17, r++) for (let a = a0 + (r % 2 ? 0.02 : 0.2); a < a1 - 0.2; a += 0.42) stick(a, yy - 0.03, Math.min(a1 - 0.02, a + 0.34), yy + (r % 3 ? 0.04 : -0.06), 0.085, 0.12, 0, r % 2 ? GO : 0xb8923f); }
    // 伸縮門：一排淺綠直桿、頂端彎勾、中間綠色交叉
    for (let k = 0, a = -3.95; a < 3.7; a += 0.34, k++) { gb(a, a + 0.06, 0.05, 1.62, -0.16, -0.1, 0xd6ece1); gb(a + 0.12, a + 0.17, 0.05, 1.5, 0.1, 0.16, 0xa9d8bf); oval(a + 0.03, 1.66, 0.075, 0.075, 0.075, -0.13, 0xeaf6f0); if (a < 3.4) { const G1 = [0x3f9b63, 0x57b85f, 0x2f8a5c][k % 3]; for (const [h0, h1] of [[0.12, 0.72], [0.72, 1.32]]) { stick(a, h0, a + 0.4, h1, 0.05, 0.05, 0.03, G1); stick(a, h1, a + 0.4, h0, 0.05, 0.05, -0.03, 0x7ccf6a); } } }
    // 左邊：白色大水滴拖著尾巴垂到地上、金色弧線跨到第二根柱子、地上兩顆白球
    oval(-6.75, 3.02, 0.85, 0.3, 0.55, 0.05); tube([[-7.1, 3.02, 0], [-7.75, 2.62, 0.25], [-8.2, 1.9, 0.5], [-8.35, 1.1, 0.65], [-8.15, 0.25, 0.7]], 0.19, WH); oval(-8.13, 0.2, 0.24, 0.26, 0.24, 0.7);
    oval(-4.6, 2.98, 0.72, 0.2, 0.5, 0); tube([[-6.4, 3.1], [-6.2, 3.85], [-5.8, 4.1], [-5.35, 3.8], [-5.1, 3.45], [-4.75, 3.1]], 0.055, 0xe0b548); oval(-9, 0.22, 0.26, 0.26, 0.26, 0.9); oval(-9.45, 0.14, 0.2, 0.2, 0.2, 0.75);
    // 右邊：金色線圈上一疊白色雲朵，往右一片一片低下來
    for (let k = 0; k < 4; k++) { const p = at(4.3, 0); W.geo(new THREE.TorusGeometry(0.36, 0.085, 8, 22), 0xd9ac43, M4(p[0], y + 3.4 + k * 0.14, p[1], Math.PI / 2, 0, 0)); } { const p = at(4.3, 0); W.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.6, 14), 0xb88d34, M4(p[0], y + 3.6, p[1])); }
    for (const [a, h, rx, rh, rd] of [[4.85, 4.05, 1.65, 0.23, 0.95], [3.9, 4.27, 0.65, 0.16, 0.55], [3.65, 4.46, 1.05, 0.2, 0.8], [6.05, 3.8, 0.9, 0.17, 0.7], [6.85, 3.5, 0.75, 0.15, 0.62]]) oval(a, h, rx, rh, rd);
    // 校名石：黑色橢圓石板、金字、紅色腰線，兩個石墩
    { const a = 8.9, d = 2.3, p = at(a, d), yg = hAt(...p) - y; for (const k of [-1.1, 1.1]) gb(a + k - 0.3, a + k + 0.3, yg - 0.4, yg + 0.55, d - 0.25, d + 0.25, 0xb9b6ae);
      const s = new THREE.Shape(); s.moveTo(-2.15, 0); s.lineTo(2.15, 0); s.quadraticCurveTo(2.4, 0.5, 2.05, 0.95); s.quadraticCurveTo(0, 1.45, -2.05, 0.95); s.quadraticCurveTo(-2.4, 0.5, -2.15, 0);
      const q = at(a, d - 0.15); W.geo(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 10 }), 0x23252b, M4(q[0], y + yg + 0.5, q[1], 0, Math.atan2(n[0], n[1]), 0));
      gb(a - 2, a + 2, yg + 0.58, yg + 0.72, d + 0.14, d + 0.165, 0xb5503a); gb(a - 1.5, a + 1.5, yg + 0.95, yg + 0.97, d + 0.14, d + 0.165, 0xd9b45a); } // 金字在 makeBuildings 結尾（sign 在那裡才有）
  }
  // 圖書館東側草坪的白色圍欄（照片 3）
  { const p = LAWN.slice(0, 6); for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, y = hAt(mx, mz); for (const h of [0.35, 0.75, 1.1]) box(mx, y + h, mz, L, 0.06, 0.05, ry, 0xfaf6ec); for (let q = 0; q <= 2; q++) box(a[0] + ((b[0] - a[0]) * q) / 2, y - 0.1, a[1] + ((b[1] - a[1]) * q) / 2, 0.11, 1.35, 0.11, ry, 0xfaf6ec); } }
  // 籃架：籃柱、籃板、籃框（六組，對準地上畫的禁區）
  const K = courtsOf(C);
  if (K) for (const k of [-1, 0, 1]) for (const s of [-1, 1]) {
    const hl = K.len / 2, ry = -Math.atan2(K.L[1], K.L[0]), p = K.at(k, 0, s * (hl + 0.9)), b = K.at(k, 0, s * (hl - 1.15)), r = K.at(k, 0, s * (hl - 1.5)), m = K.at(k, 0, s * (hl - 0.1)), y = hAt(...p);
    W.geo(new THREE.CylinderGeometry(0.1, 0.13, 3.1, 8), 0x4f8fb8, M4(p[0], y + 1.55, p[1])); box(m[0], y + 2.95, m[1], 0.12, 0.12, 2.1, ry, 0x4f8fb8);
    box(b[0], y + 2.8, b[1], 1.8, 1.1, 0.07, ry, 0xfbf9f2); { const q = K.at(k, 0, s * (hl - 1.2)); box(q[0], y + 2.95, q[1], 0.62, 0.48, 0.03, ry, 0xd9634f); const w = K.at(k, 0, s * (hl - 1.22)); box(w[0], y + 3.01, w[1], 0.5, 0.36, 0.03, ry, 0xfbf9f2); }
    W.geo(new THREE.TorusGeometry(0.24, 0.03, 6, 16), 0xe2703f, M4(r[0], y + 3.05, r[1], Math.PI / 2, 0, 0));
  }
  /* ---------- 地標（2026-12-12，照片「1211校園地圖照片JPG」） ---------- */
  { // 水塔：混凝土塔身、深色中段、傘形水箱，底部有橘色的人和花
    const [x, z] = WATER_TOWER, y = hAt(x, z), OR = 0xe08a3c, cyl = (r0, r1, h, at, col, seg = 22) => W.geo(new THREE.CylinderGeometry(r0, r1, h, seg), col, M4(x, y + at + h / 2, z));
    cyl(3.4, 3.5, 0.45, -0.1, 0xcac5ba, 30); cyl(1.35, 1.4, 4.4, 0.3, 0xcfcabd); cyl(1.35, 1.35, 4.2, 4.7, 0x7c7d82); cyl(1.35, 1.35, 6.6, 8.9, 0xbab6ab);
    cyl(3.3, 1.35, 1.7, 15.5, 0xaba79d); cyl(3.3, 3.3, 3, 17.2, 0xc6c2b7); cyl(1.2, 3.4, 0.9, 20.2, 0xb5b1a6);
    const S = (a, h, r = 1.42) => [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r], dot = (a, h, sx, sy, rot = 0) => { const p = S(a, h); W.geo(new THREE.SphereGeometry(1, 10, 7), OR, M4(p[0], p[1], p[2], 0, Math.PI / 2 - a, rot, sx, sy, 0.05)); };
    for (const a0 of [0.35, 2.6, 4.7]) { // 三面都畫，從哪邊走過來都看得到
      for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.283; dot(a0 + (Math.cos(q) * 0.34) / 1.4, 1.25 + Math.sin(q) * 0.34, 0.26, 0.11, -q); } dot(a0, 1.25, 0.13, 0.13);
      dot(a0 - 0.85, 2.75, 0.15, 0.17); dot(a0 - 0.85, 2.15, 0.17, 0.46); for (const s of [-1, 1]) { dot(a0 - 0.85 + s * 0.07, 1.4, 0.07, 0.42); dot(a0 - 0.85 + s * 0.19, 2.15, 0.05, 0.4, s * 0.25); }
      for (let i = 0; i < 9; i++) dot(a0 + 0.35 - i * 0.17, 2.2 + Math.sin(i * 1.1) * 0.35 + i * 0.12, 0.13, 0.045, i % 2 ? 0.7 : -0.5);
    }
  }
  { // 鐵樹（復興坡裝置藝術，12/12 照片）：四片鏡面不鏽鋼葉片排成十字，鏤空圓洞裡嵌紅、藍色片；
    // 站在路邊的小鋪面上，靠操場那一側有欄杆可以往下看籃球場；路的上下兩邊接波浪矮牆
    const [x, z] = SCULPTURE, y = hAt(x, z), u = [-0.555, 0.832], v = [0.832, 0.555], ry = -Math.atan2(u[1], u[0]), leaf = new THREE.Shape();
    leaf.moveTo(0.05, 0); leaf.bezierCurveTo(0.6, 0.15, 1.55, 0.8, 1.5, 1.8); leaf.bezierCurveTo(1.45, 2.7, 0.9, 3, 0.95, 3.7); leaf.bezierCurveTo(1, 4.3, 0.6, 4.8, 0.05, 5); leaf.lineTo(0.05, 0);
    const eyes = [[0.8, 1.1, 0.3, 0.2, 0.5], [0.75, 1.95, 0.22, 0.36, 0.3], [0.5, 2.85, 0.17, 0.3, -0.2], [0.55, 3.7, 0.2, 0.16, 0.4], [0.35, 4.35, 0.12, 0.2, 0]];
    eyes.forEach(([cx, cy, rx, r2, a]) => { const h = new THREE.Path(); h.absellipse(cx, cy, rx, r2, 0, Math.PI * 2, true, a); leaf.holes.push(h); });
    const g = new THREE.ExtrudeGeometry(leaf, { depth: 0.07, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.035);
    const face = ry; // 葉片沿著路排開，葉面朝操場和對面的校舍
    for (const [k, turn] of [[0, 0], [1, Math.PI / 2], [2, Math.PI], [3, Math.PI * 1.5]]) { // 12/12 使用者：四片葉子排成十字、交錯
      const r = face + turn;
      W.geo(g, 0xdde5ea, M4(x, y + 0.25, z, 0, r, 0), (a, b) => 0.68 + 0.5 * Math.abs(Math.sin(b * 1.9 + k * 1.3)) ** 2); // 鏡面：亮暗反光帶
      eyes.forEach(([cx, cy, rx, r2, a], i) => { if (i === 4) return; const d = new THREE.CylinderGeometry(1, 1, 1, 14).scale(rx * 0.82, 0.03, r2 * 0.82).rotateX(Math.PI / 2).rotateZ(a).translate(cx, cy, 0); W.geo(d, (i + k) % 2 ? 0x3f6fc2 : 0xd8443b, M4(x, y + 0.25, z, 0, r, 0)); });
    }
    W.geo(new THREE.CylinderGeometry(0.09, 0.12, 0.6, 10), 0xb8c2c8, M4(x, y + 0.1, z)); // 兩片葉子合在一起的底座
    W.geo(new THREE.CylinderGeometry(0.75, 0.8, 0.2, 20), 0x8d8a86, M4(x, y + 0.05, z));
    { // 靠操場那一側的欄杆：一直線、兩道橫桿
      const c0 = [x + v[0] * 1.7, z + v[1] * 1.7], at = (s) => [c0[0] + u[0] * s, c0[1] + u[1] * s], yy = y, RC = 0xd7dbdc;
      for (const h of [0.55, 1.05]) W.geo(new THREE.BoxGeometry(4, 0.05, 0.05), RC, M4(c0[0], yy + h, c0[1], 0, ry, 0));
      for (let i = 0; i <= 4; i++) { const p = at(-2 + i); W.geo(new THREE.BoxGeometry(0.06, 1.1, 0.06), RC, M4(p[0], yy + 0.55, p[1])); }
    }

  }
  // 中庭草坪南緣的香蕉樹（靠復興大樓那一側，造景用，不在樹木清冊裡）：2026-12-12 使用者要求地圖只放清冊的樹，先關掉
  if (false) for (let i = 0; i < 7; i++) { const x = 53 + i * 4.6 + (i % 2) * 0.8, z = -83.7 + (x - 17.4) * 0.501 - 2.6 - (i % 3) * 0.5, y = hAt(x, z), k = 0.85 + (i % 3) * 0.15; W.geo(new THREE.CylinderGeometry(0.1, 0.16, 1.6 * k, 7), 0x93a356, M4(x, y + 0.8 * k, z)); for (let j = 0; j < 7; j++) { const a = (j / 7) * 6.283 + i, c = Math.cos(a), s = Math.sin(a), P = (r, h, w) => [x + c * r - s * w, y + h * k, z + s * r + c * w], q = [[0.05, 1.5, 0.06], [0.75, 2.5, 0.3], [1.6, 2.2, 0.28], [2.1, 1.5, 0.03]]; for (let m = 0; m < 3; m++) { const [p, t] = [q[m], q[m + 1]]; for (const up of [1, -1]) W.quad(P(p[0], p[1], -p[2]), P(p[0], p[1], p[2]), P(t[0], t[1], t[2]), P(t[0], t[1], -t[2]), [0, up, 0], j % 2 ? 0x7db04f : 0x92c05c, [0.9, 0.9, 1, 1]); } } }
  const m = new THREE.Mesh(W.build(), mats.solid); m.castShadow = m.receiveShadow = shadow; scene.add(m);
}

/** 灌木的位置：圖書館花台、行政大樓與復興大樓四周、大階梯兩側、其他校舍的長邊（避開路、樓梯、陡坡） */
export function hedgeSpots({ C, T }) {
  const hAt = T.gridH, list = [], rd = C.roads.map(([, l]) => l);
  const nearRoad = (x, z) => rd.some((l) => l.some((p, i) => { if (!i) return false; const a = l[i - 1], dx = p[0] - a[0], dz = p[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 3.4; }));
  const free = (x, z) => !nearRoad(x, z) && !T.onStair(x, z, 1.2) && !T.passages.some((p) => Math.hypot(x - p.a[0], z - p.a[1]) < 7 || Math.hypot(x - p.b[0], z - p.b[1]) < 7) && T.slope(x, z) < 0.45 && inPoly(x, z, C.boundary) && !C.buildings.some((b) => inPoly(x, z, b.poly));
  const row = (f, s0, s1, d, gap, s, hex, y, always) => { for (let t = s0; t < s1; t += gap) { const p = f.P(t, 0, d + Math.sin(t * 3.1) * 0.15); if (always || free(p[0], p[2])) list.push([p[0], p[2], s * (0.85 + ((t * 37) % 1) * 0.3), hex, y]); } };
  const TINT = { 行政大樓: 0xffffff, 復興大樓: 0xf2f3b8, 實踐樓: 0xffffff, 敬業樓: 0xeaf2c4, 樂群樓: 0xffffff, 勤學樓: 0xffffff, 篤行樓: 0xf2f3b8, 自強樓: 0xffffff, 科學館: 0xf2f3b8, 莊敬樓: 0xffffff, 藝術大樓: 0xeaf2c4, 男生宿舍: 0xffffff, 女生宿舍: 0xffffff };
  C.buildings.forEach((b) => { if (!TINT[b.name]) return; const r = orient(b.poly); r.map((p, i) => frame(p, r[(i + 1) % r.length])).forEach((e, i) => { if (e.L > 16 && (b.name !== "行政大樓" || e.n[0] > -0.6)) row(e, 2, e.L - 2, 1.4, 1.7, 0.85, TINT[b.name]); }); });
  { const b = C.buildings.find((q) => q.name === "藝術大樓"), r = orient(b.poly); r.map((p, i) => frame(p, r[(i + 1) % r.length])).forEach((e) => { if (e.L > 8 && (e.a[1] + e.b[1]) / 2 > 64) { row(e, 2, e.L - 2, -1.7, 1.7, 0.8, 0xeaf2c4, b.top + 0.1, true); row(e, 4, e.L - 4, -3.2, 2.6, 1.1, 0xffffff, b.top + 0.1, true); } }); } // 頂樓的空中花圃
  const s = T.stairs.find((q) => q.rainbow); // 大階梯兩側的花台
  for (const sd of [-1, 1]) for (let t = -0.5; t < s.L + 1; t += 1.1) for (const w of [1.3, 2.5, 3.7]) { const k = sd * (s.w / 2 + w), x = s.a[0] + s.ux * t - s.uz * k, z = s.a[1] + s.uz * t + s.ux * k; if (inPoly(x, z, C.boundary) && !C.buildings.some((b) => inPoly(x, z, b.poly))) list.push([x, z, 0.95, w === 2.5 ? 0xf2b9a8 : 0xffffff, hAt(x, z)]); }
  return list;
}
