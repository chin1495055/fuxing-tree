/* 校園的鳥（2026-12-12）：3 群、每群 4～5 隻（野鴿、白頭翁、麻雀）。
   每群輪流「停在屋頂邊緣或樹冠上 → 不定時一起起飛 → 繞一段弧線 → 降落到別的屋頂或樹上」。
   每一種鳥是一個 InstancedMesh（共 3 次繪製、全部不到 1,000 個三角形）；拍翅膀、收翅膀在顯示晶片上算，每隻鳥每張只傳兩個數字。
   鳥比真的大約 2 倍，鏡頭拉遠時再放大一點（不然只剩一個點）；拉得很遠就不畫。偏好減少動態的使用者：鳥一直停著。
   不會讓畫面變成全速：地圖沒東西在動時一秒畫 24 張，鳥就照那個速度動。 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const SHOULDER_X = 0.06, WING_Y = 0.13;
// 鳥的外型（公尺，正面朝 +z）：身體、頭、嘴、尾巴，加兩片翅膀（aWing＝-1 左、+1 右，身體是 0）
function birdGeometry(col) {
  const parts = [];
  const add = (g, c, wing = 0) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, cc = new THREE.Color(c), colors = new Float32Array(n * 3), w = new Float32Array(n).fill(wing);
    for (let i = 0; i < n; i++) colors.set([cc.r, cc.g, cc.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("aWing", new THREE.BufferAttribute(w, 1));
    g.deleteAttribute("uv");
    parts.push(g);
  };
  add(new THREE.SphereGeometry(1, 7, 5).scale(0.1, 0.09, 0.17).translate(0, 0.11, 0), col.body);
  add(new THREE.SphereGeometry(1, 7, 5).scale(0.105, 0.075, 0.12).translate(0, 0.085, 0.03), col.belly);
  add(new THREE.SphereGeometry(0.062, 7, 5).translate(0, 0.19, 0.12), col.head);
  add(new THREE.ConeGeometry(0.018, 0.06, 4).rotateX(Math.PI / 2).translate(0, 0.182, 0.195), col.beak);
  add(new THREE.BoxGeometry(0.08, 0.014, 0.12).rotateX(-0.25).translate(0, 0.12, -0.19), col.tail);
  if (col.cheek) [-1, 1].forEach((k) => add(new THREE.SphereGeometry(0.022, 5, 4).translate(k * 0.05, 0.19, 0.13), col.cheek));
  for (const k of [-1, 1]) {
    // 一片翅膀：肩膀、翅尖、後緣、根部（兩個三角形，雙面）
    const P = [[SHOULDER_X, 0.04], [0.33, -0.05], [0.22, -0.12], [SHOULDER_X, -0.09]].map(([x, z]) => [k * x, WING_Y, z]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([...P[0], ...P[1], ...P[2], ...P[0], ...P[2], ...P[3]], 3));
    g.computeVertexNormals();
    add(g, col.wing, k);
  }
  return mergeGeometries(parts);
}

// size：比真的大多少倍（真的野鴿約 32 公分、白頭翁 18、麻雀 14；模型本身約 40 公分）
const SPECIES = [
  { name: "野鴿", n: 5, size: 1.6, speed: 11, roof: 0.85, col: { body: "#8e96a3", belly: "#a3abb6", head: "#5d6676", beak: "#2f2f33", tail: "#4a515c", wing: "#9aa2ae" } },
  { name: "白頭翁", n: 4, size: 1.05, speed: 9, roof: 0.3, col: { body: "#8c9474", belly: "#d9d6c6", head: "#2b2b2e", beak: "#2b2b2e", tail: "#6f7a52", wing: "#9aa66b", cheek: "#f5f3ea" } },
  { name: "麻雀", n: 5, size: 0.85, speed: 9, roof: 0.4, col: { body: "#8a5a35", belly: "#d8c8ae", head: "#6b3f22", beak: "#3a2a20", tail: "#5e3d24", wing: "#a8733f", cheek: "#efe7d8" } },
];

export function createBirds({ scene, C, trees, forest, reduced = false }) {
  const rand = Math.random;
  /* ---------- 可以停的地方：屋頂邊緣（女兒牆上）和樹冠頂 ---------- */
  const spots = [];
  for (const b of C.buildings) {
    if (b.name === "中正堂" || !b.poly || b.poly.length < 3) continue;   // 中正堂是弧形屋頂，停不住
    const p = b.poly;
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1);
      if (L < 7) continue;
      const ux = (x2 - x1) / L, uz = (z2 - z1) / L, t = 2 + rand() * (L - 4);
      const mx = x1 + ux * t, mz = z1 + uz * t;
      let nx = -uz, nz = ux;   // 往外的方向：跟「中心 → 這一點」同一邊
      if (nx * (mx - b.c[0]) + nz * (mz - b.c[1]) < 0) { nx = -nx; nz = -nz; }
      spots.push({ roof: true, x: mx - nx * 0.35, y: b.top + 0.45, z: mz - nz * 0.35, ux, uz, face: Math.atan2(nx, nz) });
    }
  }
  const treeSpots = trees.filter((_, i) => i % 5 === 0).map((t) => ({ roof: false, x: t.x, y: forest.top(t.id) - 0.25, z: t.z, face: rand() * Math.PI * 2 }));
  spots.push(...treeSpots);
  const roofs = spots.filter((s) => s.roof), crowns = spots.filter((s) => !s.roof);
  const used = new Set();
  function pickSpot(sp, from) {
    for (let k = 0; k < 40; k++) {
      const list = rand() < sp.roof ? roofs : crowns, s = list[Math.floor(rand() * list.length)];
      if (!s || used.has(s)) continue;
      if (from) { const d = Math.hypot(s.x - from.x, s.z - from.z); if (d < 30 || d > 160) continue; }
      return s;
    }
    return from || roofs[0] || crowns[0];
  }
  // 同一群停在一起：屋頂上沿著牆排一排，樹上散在樹冠裡
  function seat(s, i, n) {
    if (s.roof) { const o = (i - (n - 1) / 2) * 0.75 + (rand() - 0.5) * 0.25; return { x: s.x + s.ux * o, y: s.y, z: s.z + s.uz * o, h: s.face + (rand() - 0.5) * 0.6 }; }
    const a = rand() * Math.PI * 2, r = 0.4 + rand() * 1.1;
    return { x: s.x + Math.cos(a) * r, y: s.y - r * 0.35, z: s.z + Math.sin(a) * r, h: rand() * Math.PI * 2 };
  }

  /* ---------- 模型與材質 ---------- */
  const flocks = [], meshes = [];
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
  for (const sp of SPECIES) {
    const geo = birdGeometry(sp.col), anim = new Float32Array(sp.n * 2);
    geo.setAttribute("aAnim", new THREE.InstancedBufferAttribute(anim, 2));
    const mesh = new THREE.InstancedMesh(geo, mat, sp.n);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.aAnim.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh); meshes.push(mesh);
    const spot = pickSpot(sp); used.add(spot);
    const birds = Array.from({ length: sp.n }, (_, i) => {
      const s = seat(spot, i, sp.n);
      return { pos: new THREE.Vector3(s.x, s.y, s.z), head: s.h, from: null, to: null, delay: 0, phase: rand() * 6.28, look: 3 * rand(), flap: 0, fold: 1, bank: 0, pitch: 0 };
    });
    flocks.push({ sp, mesh, anim, birds, spot, state: "perch", t: 0, wait: 4 + rand() * 20, dur: 1 });
  }

  /* ---------- 每一張畫面 ---------- */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), S = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3();
  const bez = (a, b, c, d, u, out) => { const v = 1 - u; return out.set(0, 0, 0).addScaledVector(a, v * v * v).addScaledVector(b, 3 * v * v * u).addScaledVector(c, 3 * v * u * u).addScaledVector(d, u * u * u); };
  function takeOff(f) {
    const next = pickSpot(f.sp, f.spot);
    used.delete(f.spot); used.add(next); f.spot = next;
    let dist = 0;
    f.birds.forEach((b, i) => {
      const s = seat(next, i, f.birds.length), a = b.pos.clone(), d = new THREE.Vector3(s.x, s.y, s.z);
      const L = Math.hypot(d.x - a.x, d.z - a.z), cruise = Math.max(a.y, d.y, 24) + 6 + L * 0.06 + rand() * 3;
      const dir = new THREE.Vector3(d.x - a.x, 0, d.z - a.z).normalize().multiplyScalar(L * 0.2);
      b.from = [a, new THREE.Vector3(a.x, cruise, a.z).add(dir), new THREE.Vector3(d.x, cruise, d.z).sub(dir), d];
      b.land = s.h; b.delay = i === 0 ? 0 : rand() * 0.6;
      dist = Math.max(dist, L);
    });
    f.dur = Math.max(4, dist / f.sp.speed + 2.5);
    f.state = "fly"; f.t = 0;
  }
  function step(dt, camD) {
    const show = camD < 420, k = Math.min(2.4, Math.max(1, camD / 70));
    for (const f of flocks) {
      f.mesh.visible = show;
      if (!reduced) {
        f.t += dt;
        if (f.state === "perch" && f.t > f.wait) takeOff(f);
        else if (f.state === "fly" && f.t > f.dur + 0.7) { f.state = "perch"; f.t = 0; f.wait = 10 + rand() * 30; }
      }
      f.birds.forEach((b, i) => {
        if (f.state === "fly") {
          const u0 = Math.min(1, Math.max(0, (f.t - b.delay) / f.dur)), u = u0 * u0 * (3 - 2 * u0);   // 起飛、降落慢，中間快
          bez(...b.from, u, b.pos);
          // 左右輕輕飄一點，鳥群才不會像排好的隊形
          const sway = Math.sin(f.t * 1.4 + b.phase) * 1.2 * Math.sin(Math.PI * u);
          bez(...b.from, Math.min(1, u + 0.02), N).sub(b.pos);
          if (N.lengthSq() > 1e-6) {
            const h = Math.atan2(N.x, N.z);
            b.bank += (Math.max(-0.6, Math.min(0.6, -((h - b.head + Math.PI * 3) % (Math.PI * 2) - Math.PI) * 4)) - b.bank) * Math.min(1, dt * 4);
            b.head = h; b.pitch = Math.max(-0.5, Math.min(0.5, -Math.atan2(N.y, Math.hypot(N.x, N.z)))) * 0.7;
          }
          b.pos.x += Math.cos(b.head) * sway; b.pos.z -= Math.sin(b.head) * sway;
          if (u0 >= 1) { b.head += (b.land - b.head) * Math.min(1, dt * 3); b.pitch = 0; b.bank = 0; }
          // 翅膀：起飛和降落用力拍，中間有時候滑翔
          const glide = u0 > 0.2 && u0 < 0.85 && Math.sin(f.t * 0.9 + b.phase) > 0.2;
          b.flap = u0 <= 0 || u0 >= 1 ? 0 : (glide ? 0.12 + Math.sin(f.t * 3 + b.phase) * 0.08 : Math.sin(f.t * 20 + b.phase) * 0.9);
          b.fold = 1 - Math.min(1, u0 * 25) * Math.min(1, (1 - u0) * 25);
        } else {
          b.flap = 0; b.fold = 1; b.pitch = 0; b.bank = 0;
          // 停著的時候：偶爾轉頭看一看、低頭啄一下
          if (!reduced) { b.look -= dt; if (b.look < 0) { b.look = 1.5 + rand() * 4; if (rand() < 0.5) b.head += (rand() - 0.5) * 1.4; else b.peck = 0.35; } }
          if (b.peck > 0) { b.peck -= dt; b.pitch = 0.5 * Math.sin((b.peck / 0.35) * Math.PI); }
        }
        f.anim[i * 2] = b.flap; f.anim[i * 2 + 1] = b.fold;
        E.set(b.pitch, b.head, b.bank); Q.setFromEuler(E);
        const s = f.sp.size * k;
        M.compose(P.copy(b.pos), Q, S.set(s, s, s));
        f.mesh.setMatrixAt(i, M);
      });
      f.mesh.instanceMatrix.needsUpdate = true;
      f.mesh.geometry.attributes.aAnim.needsUpdate = true;
    }
  }
  return { step, flocks, spots: spots.length };
}
