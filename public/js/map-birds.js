/* 校園的鳥（2026-12-12）
   - 野鴿 10 隻（灰 6、白 3、灰白花 1）、白頭翁 4、麻雀 5：成群停在屋頂（女兒牆上或屋頂中間空曠處）或樹冠上，不定時一起飛到別處。
   - 五色鳥 2 隻：各自只在樹冠之間短程飛。
   - 大冠鷲 2 隻：在校園上空慢慢繞大圈、幾乎不拍翅膀，偶爾停到最高的樹上休息。
   - 下雨、雷雨：小鳥躲進樹冠、少飛；大冠鷲停在樹上。
   每一種顏色是一個 InstancedMesh（共 7 次繪製）；拍翅膀、收翅膀在顯示晶片上算，每隻鳥每張只傳兩個數字。
   鳥比真的大約 2 倍，鏡頭拉遠時再放大一點（不然只剩一個點）；拉得很遠就不畫。偏好減少動態的使用者：鳥一直停著。
   不會讓畫面變成全速：地圖沒東西在動時一秒畫 24 張，鳥就照那個速度動。 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { inset, inPoly } from "./map-kit.js";

const SHOULDER_X = 0.06, WING_Y = 0.13;
const WING_SMALL = [[SHOULDER_X, 0.04], [0.33, -0.05], [0.22, -0.12], [SHOULDER_X, -0.09]];
const WING_BROAD = [[SHOULDER_X, 0.08], [0.4, 0.04], [0.58, -0.05], [0.5, -0.18], [SHOULDER_X, -0.14]]; // 大冠鷲：又寬又長
const sphere = (r, w = 7, h = 5) => new THREE.SphereGeometry(r, w, h);

// 鳥的外型（公尺，正面朝 +z，腳底在 y＝0）：身體、頭、嘴、尾巴、兩片翅膀（aWing＝-1 左、+1 右，身體是 0）
function birdGeometry(col, { wing = WING_SMALL, body = [0.1, 0.09, 0.17], head = 0.062, beak = [0.018, 0.06], extra } = {}) {
  const parts = [];
  const add = (g, c, w = 0) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, cc = new THREE.Color(c), colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([cc.r, cc.g, cc.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("aWing", new THREE.BufferAttribute(new Float32Array(n).fill(w), 1));
    if (g.attributes.uv) g.deleteAttribute("uv");
    parts.push(g);
  };
  add(sphere(1).scale(...body).translate(0, 0.11, 0), col.body);
  add(sphere(1).scale(body[0] * 1.05, body[1] * 0.83, body[2] * 0.7).translate(0, 0.085, 0.03), col.belly);
  add(sphere(head).translate(0, 0.19, 0.12), col.head);
  add(new THREE.ConeGeometry(beak[0], beak[1], 4).rotateX(Math.PI / 2).translate(0, 0.182, 0.12 + head + beak[1] / 2 - 0.012), col.beak);
  add(new THREE.BoxGeometry(0.08, 0.014, 0.12).rotateX(-0.25).translate(0, 0.12, -0.19), col.tail);
  if (col.cheek) [-1, 1].forEach((k) => add(sphere(0.022, 5, 4).translate(k * 0.05, 0.19, 0.13), col.cheek));
  extra?.(add);
  for (const k of [-1, 1]) {
    // 一片翅膀：從肩膀拉成扇形（雙面）
    const P = wing.map(([x, z]) => [k * x, WING_Y, z]), pos = [];
    for (let i = 1; i < P.length - 1; i++) pos.push(...P[0], ...P[i], ...P[i + 1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    add(g, col.wing, k);
  }
  return mergeGeometries(parts);
}

const GREY = { body: "#8e96a3", belly: "#a3abb6", head: "#5d6676", beak: "#2f2f33", tail: "#4a515c", wing: "#9aa2ae" };
const WHITE = { body: "#eeece6", belly: "#f7f5f0", head: "#f3f1ec", beak: "#d9b3a0", tail: "#e2dfd8", wing: "#ebe8e1" };
const PIED = { body: "#eeece6", belly: "#f7f5f0", head: "#5d6676", beak: "#2f2f33", tail: "#4a515c", wing: "#8e96a3" };
// 五色鳥：綠身體、藍臉、黃額頭、喉嚨一點紅、粗嘴
const BARBET = {
  col: { body: "#3f9a3c", belly: "#74bf4f", head: "#3d84c9", beak: "#34302c", tail: "#2f7d33", wing: "#46a640" },
  opt: { head: 0.07, beak: [0.026, 0.07], extra: (add) => {
    add(sphere(0.034, 6, 4).scale(1, 0.6, 1).translate(0, 0.245, 0.14), "#f2cf3a");
    add(sphere(0.024, 6, 4).translate(0, 0.155, 0.17), "#d93a32");
    [-1, 1].forEach((k) => add(sphere(0.016, 5, 4).translate(k * 0.052, 0.205, 0.165), "#1e1e22"));
  } },
};
// 大冠鷲：深褐色、頭後一撮冠羽、黃色嘴基、尾巴一條白帶
const EAGLE = {
  col: { body: "#4d3b2c", belly: "#7b5d41", head: "#2f2620", beak: "#5a5650", tail: "#2f2620", wing: "#5c4733" },
  opt: { wing: WING_BROAD, body: [0.11, 0.1, 0.2], head: 0.07, beak: [0.022, 0.05], extra: (add) => {
    add(new THREE.BoxGeometry(0.1, 0.045, 0.07).translate(0, 0.235, 0.07), "#2f2620");
    add(sphere(0.026, 6, 4).translate(0, 0.19, 0.185), "#e9c645");
    add(new THREE.BoxGeometry(0.1, 0.016, 0.03).rotateX(-0.25).translate(0, 0.121, -0.2), "#efeae0");
  } },
};

// size：比真的大多少倍（野鴿約 32 公分、白頭翁 18、麻雀 14、五色鳥 20；模型本身約 40 公分）
const SPECIES = [
  { name: "野鴿", size: 1.6, speed: 11, roof: 0.85, open: 0.75, variants: [{ n: 6, col: GREY }, { n: 3, col: WHITE }, { n: 1, col: PIED }] },
  { name: "白頭翁", size: 1.05, speed: 9, roof: 0.3, open: 0.4, variants: [{ n: 4, col: { body: "#8c9474", belly: "#d9d6c6", head: "#2b2b2e", beak: "#2b2b2e", tail: "#6f7a52", wing: "#9aa66b", cheek: "#f5f3ea" } }] },
  { name: "麻雀", size: 0.85, speed: 9, roof: 0.4, open: 0.5, variants: [{ n: 5, col: { body: "#8a5a35", belly: "#d8c8ae", head: "#6b3f22", beak: "#3a2a20", tail: "#5e3d24", wing: "#a8733f", cheek: "#efe7d8" } }] },
  { name: "五色鳥", size: 1.25, speed: 7, roof: 0, hop: [12, 60], flocks: 2, variants: [{ n: 1, ...BARBET }] },
];

const distSeg = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const edgeDist = (x, z, ring) => { let d = Infinity; for (let i = 0; i < ring.length; i++) d = Math.min(d, distSeg(x, z, ring[i], ring[(i + 1) % ring.length])); return d; };
const polyArea = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

export function createBirds({ scene, trees, forest, roofInfo, weather = () => "sunny", reduced = false }) {
  const rand = Math.random;
  let ready = false;   // 建立時還不能問天氣（world.js 的天氣變數在後面才宣告）
  const wet = () => { if (!ready) return false; const w = weather(); return w === "rain" || w === "storm"; };
  /* ---------- 可以停的地方：女兒牆上、屋頂中間空曠處、樹冠頂 ---------- */
  const { roofs = [], keep = [], keepLine = [] } = roofInfo || {};
  const blocked = (x, z, r = 0) => keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r);
  const edges = [], opens = [];
  for (const R of roofs) {
    const p = R.ring, top = inset(p, 0.16);   // 女兒牆頂的中線
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1);
      if (L < 7) continue;
      const ux = (x2 - x1) / L, uz = (z2 - z1) / L, t = 2 + rand() * (L - 4), j = (i + 1) % p.length;
      const mx = top[i][0] + (top[j][0] - top[i][0]) * (t / L), mz = top[i][1] + (top[j][1] - top[i][1]) * (t / L);
      if (blocked(mx, mz, 1) || keepLine.some((f) => distSeg(mx, mz, f.a, f.b) < 1.6)) continue;
      edges.push({ roof: true, kind: "edge", x: mx, y: R.y + R.para, z: mz, ux, uz, L: Math.min(t, L - t) * 2, face: Math.atan2(uz, -ux) });   // 外側＝(uz, -ux)
    }
    if (!R.open) continue;
    const ring = R.inner, n = Math.min(4, Math.round(polyArea(ring) / 160));
    const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const mine = [];
    for (let k = 0; k < 60 && mine.length < n; k++) {
      const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      if (!inPoly(x, z, ring) || edgeDist(x, z, ring) < 2.4 || blocked(x, z, 2.4) || mine.some((s) => Math.hypot(s.x - x, s.z - z) < 9)) continue;
      mine.push({ roof: true, kind: "open", x, y: R.y + 0.02, z, face: rand() * Math.PI * 2 });
    }
    opens.push(...mine);
  }
  const crowns = trees.filter((_, i) => i % 5 === 0).map((t) => ({ roof: false, kind: "crown", x: t.x, y: forest.top(t.id) - 0.25, z: t.z, face: rand() * Math.PI * 2 }));
  const tall = trees.map((t) => ({ x: t.x, z: t.z, y: forest.top(t.id) })).sort((a, b) => b.y - a.y).slice(0, 15);
  const used = new Set();
  function pickSpot(sp, from) {
    const [dMin, dMax] = sp.hop || [30, 160];
    for (let k = 0; k < 60; k++) {
      let list = crowns;
      if (!wet() && rand() < sp.roof) list = rand() < sp.open && opens.length ? opens : edges.length ? edges : opens;
      const s = list[Math.floor(rand() * list.length)];
      if (!s || used.has(s)) continue;
      if (s.kind === "edge" && s.L < sp.n * 0.5 + 1) continue;   // 牆太短排不下
      if (from) { const d = Math.hypot(s.x - from.x, s.z - from.z); if (d < dMin || d > dMax) continue; }
      return s;
    }
    return from || crowns[0] || edges[0];
  }
  // 同一群停在一起：女兒牆上沿著牆排一排；屋頂中間散成一小團、大致朝同一個方向；樹上散在樹冠裡
  function seat(s, i, n) {
    if (s.kind === "edge") { const g = Math.min(0.75, (s.L - 1) / n), o = (i - (n - 1) / 2) * g + (rand() - 0.5) * 0.2; return { x: s.x + s.ux * o, y: s.y, z: s.z + s.uz * o, h: s.face + (rand() - 0.5) * 0.6 }; }
    if (s.kind === "open") { const a = i * 2.39996 + s.face, r = 0.6 * Math.sqrt(i + 0.5); return { x: s.x + Math.cos(a) * r, y: s.y, z: s.z + Math.sin(a) * r, h: s.face + (rand() - 0.5) * 2 }; }
    const a = rand() * Math.PI * 2, r = 0.4 + rand() * 1.1;
    return { x: s.x + Math.cos(a) * r, y: s.y - r * 0.35, z: s.z + Math.sin(a) * r, h: rand() * Math.PI * 2 };
  }

  /* ---------- 模型與材質 ---------- */
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aWing; attribute vec2 aAnim;")
      .replace("#include <begin_vertex>", `vec3 transformed = vec3(position);
  if (aWing != 0.0) {
    float sx = ${SHOULDER_X.toFixed(3)} * aWing, fold = aAnim.y, a = aAnim.x * aWing;
    transformed.x = sx + (transformed.x - sx) * mix(1.0, 0.3, fold);     // 收翅膀：翅膀變短、往後貼
    transformed.z -= fold * abs(transformed.x - sx) * 0.6;
    vec2 q = vec2(transformed.x - sx, transformed.y - ${WING_Y.toFixed(3)});
    transformed.x = sx + q.x * cos(a) - q.y * sin(a);
    transformed.y = ${WING_Y.toFixed(3)} + q.x * sin(a) + q.y * cos(a);
  }`);
  };
  const meshes = [];
  function makeMesh(col, opt, n) {
    const geo = birdGeometry(col, opt), anim = new Float32Array(n * 2);
    geo.setAttribute("aAnim", new THREE.InstancedBufferAttribute(anim, 2));
    geo.attributes.aAnim.setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh); meshes.push(mesh);
    return { mesh, anim };
  }
  const newBird = (v, i, s) => ({ v, i, pos: new THREE.Vector3(s.x, s.y, s.z), head: s.h, from: null, delay: 0, phase: rand() * 6.28, look: 3 * rand(), flap: 0, fold: 1, bank: 0, pitch: 0, peck: 0 });

  const flocks = [];
  for (const sp0 of SPECIES) {
    // 同一種的每個顏色共用一個 InstancedMesh（五色鳥 2 群各 1 隻，也共用一個）
    const groups = sp0.flocks || 1;
    const vs = sp0.variants.map((v) => ({ ...makeMesh(v.col, v.opt, v.n * groups), n: v.n }));
    for (let g = 0; g < groups; g++) {
      const sp = { ...sp0, n: sp0.variants.reduce((a, v) => a + v.n, 0) };
      const spot = pickSpot(sp); used.add(spot);
      const birds = [];
      vs.forEach((v) => { for (let k = 0; k < v.n; k++) birds.push(newBird(v, g * v.n + k, seat(spot, birds.length, sp.n))); });
      flocks.push({ sp, birds, spot, state: "perch", t: 0, wait: 4 + rand() * 20, dur: 1, wetSeen: false });
    }
  }

  /* ---------- 大冠鷲：繞大圈 → 滑翔到高樹 → 休息 → 爬升回去繞圈 ---------- */
  const eagleMesh = makeMesh(EAGLE.col, EAGLE.opt, 2);
  const cx = trees.reduce((a, t) => a + t.x, 0) / trees.length, cz = trees.reduce((a, t) => a + t.z, 0) / trees.length;
  const eagles = [0, 1].map((i) => {
    const perch = tall[(i * 5) % tall.length] || { x: cx, y: 20, z: cz };
    const e = { ...newBird(eagleMesh, i, { x: perch.x, y: perch.y, z: perch.z, h: rand() * 6.28 }), state: "perch", t: 0, wait: 8 + rand() * 25, perch,
      c: new THREE.Vector2(cx + (rand() - 0.5) * 80, cz + (rand() - 0.5) * 80), goal: new THREE.Vector2(), R: 38 + rand() * 25, h: 55 + rand() * 25, ang: rand() * 6.28, dir: i ? -1 : 1, dur: 0, burst: 0 };
    e.goal.copy(e.c);
    return e;
  });

  ready = true;
  /* ---------- 每一張畫面 ---------- */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), S = new THREE.Vector3(), N = new THREE.Vector3();
  const bez = (a, b, c, d, u, out) => { const v = 1 - u; return out.set(0, 0, 0).addScaledVector(a, v * v * v).addScaledVector(b, 3 * v * v * u).addScaledVector(c, 3 * v * u * u).addScaledVector(d, u * u * u); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // 一條起飛 → 巡航 → 降落的弧線
  function arc(b, d, cruiseMin) {
    const a = b.pos.clone(), L = Math.hypot(d.x - a.x, d.z - a.z), cruise = Math.max(a.y, d.y, cruiseMin) + 6 + L * 0.06 + rand() * 3;
    const dir = V(d.x - a.x, 0, d.z - a.z).normalize().multiplyScalar(L * 0.2);
    b.from = [a, V(a.x, cruise, a.z).add(dir), V(d.x, cruise, d.z).sub(dir), d];
    return L;
  }
  function takeOff(f) {
    const next = pickSpot(f.sp, f.spot);
    used.delete(f.spot); used.add(next); f.spot = next;
    let dist = 0;
    f.birds.forEach((b, i) => {
      const s = seat(next, i, f.birds.length);
      dist = Math.max(dist, arc(b, V(s.x, s.y, s.z), f.sp.hop ? 12 : 24));
      b.land = s.h; b.delay = i === 0 ? 0 : rand() * 0.6;
    });
    f.dur = Math.max(f.sp.hop ? 3 : 4, dist / f.sp.speed + 2.5);
    f.state = "fly"; f.t = 0;
  }
  // 沿著弧線飛：回傳進度 u0（0～1）
  function flyAlong(b, t, dur, glideOK) {
    const u0 = Math.min(1, Math.max(0, (t - b.delay) / dur)), u = u0 * u0 * (3 - 2 * u0);   // 起飛、降落慢，中間快
    bez(...b.from, u, b.pos);
    bez(...b.from, Math.min(1, u + 0.02), N).sub(b.pos);
    if (N.lengthSq() > 1e-6) {
      const h = Math.atan2(N.x, N.z);
      b.bank += (Math.max(-0.6, Math.min(0.6, -((h - b.head + Math.PI * 3) % (Math.PI * 2) - Math.PI) * 4)) - b.bank) * 0.15;
      b.head = h; b.pitch = Math.max(-0.5, Math.min(0.5, -Math.atan2(N.y, Math.hypot(N.x, N.z)))) * 0.7;
    }
    const glide = u0 > 0.2 && u0 < 0.85 && glideOK(t);
    b.flap = u0 <= 0 || u0 >= 1 ? 0 : (glide ? 0.12 + Math.sin(t * 3 + b.phase) * 0.08 : Math.sin(t * (b.v === eagleMesh ? 9 : 20) + b.phase) * 0.9);
    b.fold = 1 - Math.min(1, u0 * 25) * Math.min(1, (1 - u0) * 25);
    return u0;
  }
  function idle(b, dt) {
    b.flap = 0; b.fold = 1; b.pitch = 0; b.bank = 0;
    // 停著的時候：偶爾轉頭看一看、低頭啄一下
    if (!reduced) { b.look -= dt; if (b.look < 0) { b.look = 1.5 + rand() * 4; if (rand() < 0.5) b.head += (rand() - 0.5) * 1.4; else b.peck = 0.35; } }
    if (b.peck > 0) { b.peck -= dt; b.pitch = 0.5 * Math.sin((Math.max(0, b.peck) / 0.35) * Math.PI); }
  }
  function put(b, size) {
    b.v.anim[b.i * 2] = b.flap; b.v.anim[b.i * 2 + 1] = b.fold;
    E.set(b.pitch, b.head, b.bank); Q.setFromEuler(E);
    M.compose(b.pos, Q, S.set(size, size, size));
    b.v.mesh.setMatrixAt(b.i, M);
  }
  function stepEagle(e, dt, rainy) {
    if (!reduced) e.t += dt;
    if (e.state === "perch") {
      idle(e, dt);
      if (!reduced && !rainy && e.t > e.wait) {   // 爬升回去繞圈
        e.ang = Math.atan2(e.pos.z - e.c.y, e.pos.x - e.c.x);
        const d = V(e.c.x + Math.cos(e.ang) * e.R, e.h, e.c.y + Math.sin(e.ang) * e.R);
        e.dur = Math.max(7, arc(e, d, e.h) / 7 + 3);
        e.from[1].y = (e.pos.y + e.h) / 2; e.from[2].y = e.h;
        e.delay = 0; e.state = "climb"; e.t = 0;
      }
    } else if (e.state === "climb" || e.state === "glide") {
      const u0 = flyAlong(e, e.t, e.dur, () => e.state === "glide" || e.t > e.dur * 0.4);
      if (u0 >= 1) {
        if (e.state === "climb") { e.state = "soar"; e.t = 0; e.wait = 50 + rand() * 70; e.fold = 0; }
        else { e.state = "perch"; e.t = 0; e.wait = 20 + rand() * 30; e.head = e.land; }
      }
    } else {   // soar：慢慢繞圈，圓心也慢慢飄
      e.ang += (e.dir * 8.5 / e.R) * dt;
      if (e.c.distanceTo(e.goal) < 3) e.goal.set(cx + (rand() - 0.5) * 140, cz + (rand() - 0.5) * 140);
      e.c.lerp(e.goal, Math.min(1, dt * 0.02));
      e.pos.set(e.c.x + Math.cos(e.ang) * e.R, e.h + Math.sin(e.t * 0.25 + e.phase) * 3, e.c.y + Math.sin(e.ang) * e.R);
      e.head = Math.atan2(-Math.sin(e.ang) * e.dir, Math.cos(e.ang) * e.dir);
      e.bank = 0.32 * e.dir; e.pitch = 0; e.fold = 0;
      // 幾乎不拍翅膀：翅膀微微上揚；偶爾慢慢拍三下
      e.burst -= dt;
      if (e.burst < -12 - rand() * 10) e.burst = 1.6;
      e.flap = e.burst > 0 ? Math.sin(e.burst * 12) * 0.5 : 0.1 + Math.sin(e.t * 0.8 + e.phase) * 0.03;
      if (e.t > e.wait || rainy) {   // 滑翔到一棵高樹
        e.perch = tall[Math.floor(rand() * tall.length)] || e.perch;
        e.dur = Math.max(6, arc(e, V(e.perch.x, e.perch.y, e.perch.z), e.h) / 9 + 3);
        e.from[1].y = e.from[2].y = e.pos.y;   // 從現在的高度慢慢降下去
        e.delay = 0; e.land = rand() * 6.28; e.state = "glide"; e.t = 0;
      }
    }
  }
  function step(dt, camD) {
    const show = camD < 420, k = Math.min(2.4, Math.max(1, camD / 70)), rainy = wet();
    for (const m of meshes) m.visible = show;
    if (!show) return;
    for (const f of flocks) {
      if (!reduced) {
        f.t += dt;
        // 開始下雨：停在屋頂上的鳥群很快飛進樹裡；雨中少飛
        if (rainy && !f.wetSeen && f.state === "perch") { f.wetSeen = true; if (f.spot.roof) f.wait = Math.min(f.wait, f.t + 1 + rand() * 6); }
        if (!rainy) f.wetSeen = false;
        if (f.state === "perch" && f.t > f.wait) takeOff(f);
        else if (f.state === "fly" && f.t > f.dur + 0.7) { f.state = "perch"; f.t = 0; f.wait = (f.sp.hop ? 6 + rand() * 18 : 10 + rand() * 30) * (rainy ? 3 : 1); }
      }
      f.birds.forEach((b) => {
        if (f.state === "fly") {
          const u0 = flyAlong(b, f.t, f.dur, (t) => Math.sin(t * 0.9 + b.phase) > 0.2);
          // 左右輕輕飄一點，鳥群才不會像排好的隊形
          const sway = Math.sin(f.t * 1.4 + b.phase) * 1.2 * Math.sin(Math.PI * u0);
          b.pos.x += Math.cos(b.head) * sway; b.pos.z -= Math.sin(b.head) * sway;
          if (u0 >= 1) { b.head += (b.land - b.head) * Math.min(1, dt * 3); b.pitch = 0; b.bank = 0; }
        } else idle(b, dt);
        put(b, f.sp.size * k);
      });
    }
    for (const e of eagles) { stepEagle(e, dt, rainy); put(e, 2.1 * k); }
    for (const m of meshes) { m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aAnim.needsUpdate = true; }
  }
  return { step, flocks, eagles, spots: { edges: edges.length, opens: opens.length, crowns: crowns.length } };
}
