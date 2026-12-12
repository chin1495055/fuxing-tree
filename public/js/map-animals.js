/* 校狗、校貓（2026-12-12）
   - 校狗 3 隻：黑色土狗、柴犬、黃金獵犬。校貓 4 隻：橘貓、三花、賓士、灰虎斑。
   - 每隻各自決定要做什麼：走到附近的樹下（用跟小人一樣的找路，繞開建築、陡坡，上下坡高度照地形）、
     停下來東張西望／聞一聞、趴下休息。狗走得遠、偶爾小跑；貓走得短、多半在休息。
   - 下雨、雷雨：走到最近的屋簷下或穿堂趴著，雨停再出來。
   - 腳、尾巴、頭的動作在顯示晶片上算（跟鳥拍翅膀一樣），每隻每張只傳 6 個數字；7 隻共 8 次繪製（含腳下的影子）。
   - 比真的大約 1.5 倍，鏡頭拉遠時再放大一點；拉得很遠就不畫。偏好減少動態的使用者：動物都停著不動。 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const UPV = new THREE.Vector3(0, 1, 0);
const sphere = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
// 從 base 往 dir 長出去的圓柱（r0 根部、r1 末端）
function stick(r0, r1, len, dir, base, seg = 6) {
  const d = new THREE.Vector3(...dir).normalize();
  return new THREE.CylinderGeometry(r1, r0, len, seg).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d)).translate(...base);
}
const endOf = (len, dir, base) => { const d = new THREE.Vector3(...dir).normalize(); return [base[0] + d.x * len, base[1] + d.y * len, base[2] + d.z * len]; };

/* ---------- 模型：零件編號 aPart 0 身體、1 左前腳、2 右前腳、3 左後腳、4 右後腳、5 尾巴、6 頭；aPivot＝轉軸位置＋w（1＝趴下時腳收到肚子下，貓） ---------- */
function geometry(build) {
  const parts = [];
  const add = (g, c, part = 0, pivot = [0, 0, 0], fold = 0) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, cc = new THREE.Color(c), colors = new Float32Array(n * 3), pv = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { colors.set([cc.r, cc.g, cc.b], i * 3); pv.set([...pivot, fold], i * 4); }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute("aPivot", new THREE.BufferAttribute(pv, 4));
    if (g.attributes.uv) g.deleteAttribute("uv");
    parts.push(g);
  };
  build(add);
  return mergeGeometries(parts);
}

// 狗（公尺，正面朝 +z，腳底 y＝0）
function dog(o) {
  const c = o.col, L = o.legH, [bx, byy, bz] = o.body, by = L + byy - 0.01, legR = o.legR || 0.042;
  return geometry((add) => {
    add(sphere(1, 10, 7).scale(bx, byy, bz).translate(0, by, 0), c.fur);
    add(sphere(1).scale(bx * 0.9, byy * 0.7, bz * 0.72).translate(0, by - byy * 0.38, 0.02), c.belly);
    add(sphere(1, 9, 7).scale(bx * 1.04, byy * 1.08, 0.15 * (o.ruff || 1)).translate(0, by + 0.03, bz * 0.62), c.chest);
    add(stick(0.085, 0.07, 0.2, [0, 0.8, 0.6], [0, by + 0.02, bz * 0.7], 8), c.fur);
    const neck = [0, by + 0.12, bz * 0.82], hs = o.head || 1, hy = by + 0.25, hz = bz * 0.82 + 0.17;
    const H = (g, col) => add(g, col, 6, neck);
    H(sphere(0.115 * hs, 10, 8).scale(1, 0.95, 1.05).translate(0, hy, hz), c.fur);
    H(sphere(1).scale(0.066 * hs, 0.058 * hs, 0.1 * (o.snout || 1)).translate(0, hy - 0.035, hz + 0.1 * hs), c.muzzle);
    H(sphere(0.025, 6, 5).translate(0, hy - 0.012, hz + 0.1 * hs + 0.095 * (o.snout || 1)), c.nose);
    for (const k of [-1, 1]) {
      H(sphere(0.019, 6, 5).translate(k * 0.05 * hs, hy + 0.03, hz + 0.088 * hs), c.eye);
      if (o.ears === "flop") H(sphere(1, 6, 5).scale(0.032, 0.09, 0.06).rotateZ(k * 0.2).translate(k * 0.112 * hs, hy - 0.015, hz - 0.01), c.ear);
      else H(new THREE.ConeGeometry(0.044 * hs, 0.1 * hs, 4).rotateY(Math.PI / 4).rotateZ(-k * 0.28).translate(k * 0.066 * hs, hy + 0.115 * hs, hz - 0.015), c.ear);
      if (c.cheek) H(sphere(0.06, 7, 5).scale(1, 0.75, 0.9).translate(k * 0.062 * hs, hy - 0.045, hz + 0.045), c.cheek);
      if (c.brow) H(sphere(0.015, 5, 4).translate(k * 0.042 * hs, hy + 0.068, hz + 0.09 * hs), c.brow);
    }
    // 四隻腳（前腳 1、2，後腳 3、4）
    [[1, 1, bz * 0.6], [2, -1, bz * 0.6], [3, 1, -bz * 0.62], [4, -1, -bz * 0.62]].forEach(([p, k, z]) => {
      const x = k * bx * 0.66, pivot = [x, L + 0.02, z];
      add(new THREE.CylinderGeometry(legR, legR * 0.9, L + 0.1, 7).translate(x, (L + 0.1) / 2, z), p > 2 ? c.fur : c.leg || c.fur, p, pivot);
      add(sphere(legR * 1.15, 7, 5).scale(1, 0.7, 1.25).translate(x, 0.028, z + 0.015), c.paw, p, pivot);
    });
    // 尾巴
    const tp = [0, by + 0.07, -bz * 0.92];
    if (o.tail === "curl") {
      add(new THREE.TorusGeometry(0.075, 0.037, 6, 12, Math.PI * 1.7).rotateY(-Math.PI / 2).translate(0, by + byy + 0.06, -bz * 0.72), c.tail, 5, tp);
      add(sphere(0.035, 6, 5).translate(0, by + byy + 0.09, -bz * 0.62), c.tailIn, 5, tp);
    } else if (o.tail === "plume") {
      const d = [0, 0.15, -1];
      add(stick(0.05, 0.035, 0.34, d, tp), c.tail, 5, tp);
      add(sphere(1, 7, 5).scale(0.05, 0.075, 0.17).translate(...endOf(0.2, [0, 0.05, -1], [0, tp[1] - 0.04, tp[2]])), c.tailIn, 5, tp);
    } else {
      const d = [0, 0.75, -0.66], e = endOf(0.2, d, tp);
      add(stick(0.04, 0.03, 0.2, d, tp), c.tail, 5, tp);
      add(stick(0.03, 0.012, 0.11, [0, 0.95, 0.2], e), c.tail, 5, tp);
    }
  });
}

// 貓
function cat(o) {
  const c = o.col, L = 0.15, bx = 0.075, byy = 0.075, bz = 0.18, by = L + 0.07;
  return geometry((add) => {
    add(sphere(1, 10, 7).scale(bx, byy, bz).translate(0, by, 0), c.fur);
    add(sphere(1).scale(bx * 0.9, byy * 0.66, bz * 0.74).translate(0, by - 0.028, 0.01), c.belly);
    add(sphere(1).scale(0.07, 0.074, 0.07).translate(0, by + 0.012, bz * 0.66), c.chest);
    (o.stripes ? [-0.11, -0.05, 0.01, 0.07] : []).forEach((z) => add(sphere(1, 10, 6).scale(bx * 1.04, byy * 1.04, 0.017).translate(0, by, z), o.stripes));
    (o.patches || []).forEach(([x, y, z, sx, sy, sz, col]) => add(sphere(1, 7, 5).scale(sx, sy, sz).translate(x, by + y, z), col));
    const neck = [0, by + 0.05, bz * 0.8], hy = by + 0.105, hz = bz + 0.035;
    const H = (g, col) => add(g, col, 6, neck);
    H(sphere(0.072, 10, 8).scale(1.1, 0.95, 1).translate(0, hy, hz), c.head || c.fur);
    H(sphere(1, 7, 5).scale(0.036, 0.027, 0.028).translate(0, hy - 0.026, hz + 0.058), c.muzzle);
    H(sphere(0.011, 5, 4).translate(0, hy - 0.012, hz + 0.083), "#e7a0a0");
    for (const k of [-1, 1]) {
      H(sphere(0.013, 6, 5).translate(k * 0.03, hy + 0.012, hz + 0.06), "#cdbb3c");
      H(sphere(0.0075, 5, 4).translate(k * 0.03, hy + 0.012, hz + 0.071), "#1e1e20");
      H(new THREE.ConeGeometry(0.031, 0.06, 4).rotateY(Math.PI / 4).rotateZ(-k * 0.32).translate(k * 0.043, hy + 0.07, hz - 0.012), c.ear);
    }
    (o.headPatch ? [o.headPatch] : []).forEach(([x, y, z, sx, sy, sz, col]) => H(sphere(1, 7, 5).scale(sx, sy, sz).translate(x, hy + y, hz + z), col));
    [[1, 1, bz * 0.58], [2, -1, bz * 0.58], [3, 1, -bz * 0.6], [4, -1, -bz * 0.6]].forEach(([p, k, z]) => {
      const x = k * 0.045, pivot = [x, L + 0.02, z];
      add(new THREE.CylinderGeometry(0.024, 0.021, L + 0.06, 6).translate(x, (L + 0.06) / 2, z), c.leg || c.fur, p, pivot, 1);
      add(sphere(0.026, 6, 4).scale(1, 0.7, 1.2).translate(x, 0.017, z + 0.01), c.paw, p, pivot, 1);
    });
    const tp = [0, by + 0.03, -bz * 0.95], d1 = [0, 0.35, -0.94], e1 = endOf(0.2, d1, tp), d2 = [0, 0.95, -0.25], e2 = endOf(0.14, d2, e1);
    add(stick(0.02, 0.017, 0.2, d1, tp), c.tail, 5, tp);
    add(stick(0.017, 0.015, 0.14, d2, e1), c.tail, 5, tp);
    add(sphere(0.016, 6, 4).translate(...e2), c.tip || c.tail, 5, tp);
  });
}

const DOGS = [
  { name: "黑色土狗", size: 1.5, legH: 0.3, speed: 1.4, geo: () => dog({ legH: 0.3, body: [0.12, 0.12, 0.29], ears: "up", tail: "sickle",
    col: { fur: "#2a2826", belly: "#2f2c2a", chest: "#2c2a28", muzzle: "#3b3633", nose: "#121112", eye: "#6b4a2a", ear: "#2a2826", paw: "#34302d", tail: "#2a2826" } }) },
  { name: "柴犬", size: 1.3, legH: 0.24, speed: 1.3, geo: () => dog({ legH: 0.24, body: [0.115, 0.115, 0.25], ears: "up", tail: "curl", head: 0.95, snout: 0.85,
    col: { fur: "#cc7a3a", belly: "#f6ecdc", chest: "#f6ecdc", muzzle: "#f6ecdc", nose: "#1e1a18", eye: "#2a1d14", ear: "#c26f30", paw: "#f6ecdc", leg: "#e8c9a4", tail: "#cc7a3a", tailIn: "#f6ecdc", cheek: "#f6ecdc", brow: "#f6ecdc" } }) },
  { name: "黃金獵犬", size: 1.6, legH: 0.31, speed: 1.5, geo: () => dog({ legH: 0.31, body: [0.15, 0.145, 0.32], legR: 0.05, ears: "flop", tail: "plume", head: 1.08, snout: 1.05, ruff: 1.25,
    col: { fur: "#d9a24c", belly: "#ebc27c", chest: "#ebc27c", muzzle: "#e6b86a", nose: "#2a1d17", eye: "#2a1d14", ear: "#c48a3a", paw: "#e3b265", tail: "#d9a24c", tailIn: "#ebc27c" } }) },
];
const CATS = [
  { name: "橘貓", geo: () => cat({ stripes: "#c9772f", col: { fur: "#e5964a", belly: "#f6dcb5", chest: "#f6dcb5", muzzle: "#f8e8cf", ear: "#e08c40", paw: "#f6dcb5", tail: "#e5964a", tip: "#c97a34" } }) },
  { name: "三花", geo: () => cat({ col: { fur: "#f7f3ec", belly: "#f7f3ec", chest: "#f7f3ec", muzzle: "#fbf8f2", ear: "#e3974a", paw: "#f7f3ec", tail: "#2b2826", tip: "#e3974a" },
    patches: [[0.035, 0.05, 0.04, 0.06, 0.045, 0.085, "#e3974a"], [-0.03, 0.045, -0.08, 0.065, 0.05, 0.09, "#2b2826"], [0.02, 0.03, -0.13, 0.05, 0.05, 0.05, "#e3974a"]],
    headPatch: [-0.03, 0.035, -0.005, 0.05, 0.045, 0.06, "#2b2826"] }) },
  { name: "賓士貓", geo: () => cat({ col: { fur: "#252327", head: "#252327", belly: "#f5f3ee", chest: "#f5f3ee", muzzle: "#f5f3ee", ear: "#252327", paw: "#f5f3ee", tail: "#252327" } }) },
  { name: "灰虎斑", geo: () => cat({ stripes: "#5c5852", col: { fur: "#8f8b84", belly: "#cfcac1", chest: "#cfcac1", muzzle: "#dcd7ce", ear: "#86827b", paw: "#cfcac1", tail: "#8f8b84", tip: "#4f4b46" } }) },
].map((c) => ({ ...c, cat: true, size: 1.55, legH: 0.15, speed: 0.75 }));

export function createAnimals({ scene, C, T, nav, trees, weather = () => "sunny", reduced = false }) {
  const rand = Math.random;
  let ready = false;
  const wet = () => { if (!ready) return false; const w = weather(); return w === "rain" || w === "storm"; };
  const gh = (x, z) => T.h(x, z);

  /* ---------- 材質：在顯示晶片上擺腳、搖尾巴、轉頭、趴下 ---------- */
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart; attribute vec4 aPivot; attribute vec4 aAnim; attribute vec2 aHead;")
      .replace("#include <begin_vertex>", `vec3 transformed = vec3(position);
  vec3 q = transformed - aPivot.xyz;
  if (aPart > 0.5 && aPart < 4.5) {           // 腳：對角兩隻同步前後擺（小跑步的步法）
    float lie = aAnim.w, a = sin(aAnim.x + ((aPart < 1.5 || aPart > 3.5) ? 0.0 : 3.14159)) * aAnim.y;
    if (aPivot.w > 0.5) { q.y *= mix(1.0, 0.12, lie); a *= 1.0 - lie; }      // 貓趴下：腳收到肚子下
    else a = mix(a, aPart < 2.5 ? -1.45 : -1.2, lie);                        // 狗趴下：腳往前伸
    transformed = aPivot.xyz + vec3(q.x, q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a));
  } else if (aPart > 4.5 && aPart < 5.5) {    // 尾巴：左右搖
    float t = aAnim.z;
    transformed = aPivot.xyz + vec3(q.x * cos(t) + q.z * sin(t), q.y, -q.x * sin(t) + q.z * cos(t));
  } else if (aPart > 5.5) {                   // 頭：先左右轉、再低頭
    float yw = aHead.y, p = aHead.x;
    q = vec3(q.x * cos(yw) + q.z * sin(yw), q.y, -q.x * sin(yw) + q.z * cos(yw));
    transformed = aPivot.xyz + vec3(q.x, q.y * cos(p) - q.z * sin(p), q.y * sin(p) + q.z * cos(p));
  }`);
  };
  const meshes = [];
  const defs = [...DOGS, ...CATS];
  const animals = defs.map((d) => {
    const geo = d.geo(), anim = new Float32Array(4), headA = new Float32Array(2);
    geo.setAttribute("aAnim", new THREE.InstancedBufferAttribute(anim, 4));
    geo.setAttribute("aHead", new THREE.InstancedBufferAttribute(headA, 2));
    geo.attributes.aAnim.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.aHead.setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.InstancedMesh(geo, mat, 1);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh); meshes.push(mesh);
    return { d, mesh, anim, headA, x: 0, z: 0, head: rand() * 6.28, path: null, state: "idle", t: 0, dur: 2, phase: 0, amp: 0, tail: 0, lie: 0, hp: 0, hy: 0, hyGoal: 0, hpGoal: 0, look: 1, run: false, shelter: null, wag: 0 };
  });
  // 腳下的影子：一個淡淡的橢圓（全部 1 次繪製）
  const blobGeo = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2);
  const blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0x1d2a1a, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), animals.length);
  blobs.frustumCulled = false; blobs.renderOrder = 1;
  blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(blobs); meshes.push(blobs);

  /* ---------- 要去哪裡：樹下、屋簷下 ---------- */
  const near = (x, z, dMin, dMax) => {
    for (let k = 0; k < 25; k++) {
      const t = trees[Math.floor(rand() * trees.length)], d = Math.hypot(t.x - x, t.z - z);
      if (d < dMin || d > dMax) continue;
      const a = rand() * 6.28, r = 1.4 + rand() * 1.8, p = nav.nearestWalkable(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r, 4);
      if (p) return p;
    }
    const a = rand() * 6.28, r = dMin + rand() * (dMax - dMin);
    return nav.nearestWalkable(x + Math.cos(a) * r, z + Math.sin(a) * r, 8);
  };
  // 屋簷下：每面牆外 1.3 公尺；穿堂中間（比較乾，多算幾次）
  const shelters = [];
  for (const b of C.buildings) {
    const p = b.poly; if (!p || p.length < 3) continue;
    const cx = p.reduce((a, q) => a + q[0], 0) / p.length, cz = p.reduce((a, q) => a + q[1], 0) / p.length;
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1);
      if (L < 5) continue;
      for (let s = 2.5; s < L - 2; s += 9) {
        let nx = -(z2 - z1) / L, nz = (x2 - x1) / L;
        const mx = x1 + ((x2 - x1) * s) / L, mz = z1 + ((z2 - z1) * s) / L;
        if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
        const x = mx + nx * 1.3, z = mz + nz * 1.3;
        if (nav.walkable(x, z)) shelters.push({ x, z, face: Math.atan2(nx, nz) });
      }
    }
  }
  for (const ps of T.passages || []) {
    const q = ps.poly, x = q.reduce((a, v) => a + v[0], 0) / q.length, z = q.reduce((a, v) => a + v[1], 0) / q.length;
    if (nav.walkable(x, z)) for (let k = 0; k < 3; k++) shelters.push({ x: x + (rand() - 0.5) * 3, z: z + (rand() - 0.5) * 3, face: rand() * 6.28 });
  }

  function goTo(a, p, run = false) {
    const path = p && nav.findPath([a.x, a.z], p);
    if (!path || !path.length) return false;
    a.path = path; a.state = "walk"; a.run = run; a.t = 0;
    return true;
  }
  // 下一件事
  function decide(a) {
    a.t = 0;
    const cat = a.d.cat, r = rand();
    if (wet()) {   // 下雨：去屋簷下趴著
      if (a.shelter) { a.state = "lie"; a.dur = Infinity; return; }
      const list = shelters.map((s) => [s, Math.hypot(s.x - a.x, s.z - a.z)]).sort((p, q) => p[1] - q[1]).slice(0, 4);
      const s = list.length && list[Math.floor(rand() * list.length)][0];
      if (s && goTo(a, [s.x, s.z], true)) { a.shelter = s; return; }
      a.state = "lie"; a.dur = Infinity; return;
    }
    a.shelter = null;
    if (r < (cat ? 0.35 : 0.55)) {
      const p = cat ? near(a.x, a.z, 4, 25) : near(a.x, a.z, 12, 70);
      if (goTo(a, p, !cat && rand() < 0.3)) return;
    }
    if (r < (cat ? 0.6 : 0.8)) { a.state = "idle"; a.dur = 3 + rand() * 6; a.wag = !cat && rand() < 0.5 ? 1 : 0; return; }
    a.state = "lie"; a.dur = cat ? 30 + rand() * 60 : 15 + rand() * 25;
  }
  // 一開始：散在校園裡不同的樹下
  animals.forEach((a, i) => {
    const t = trees[Math.floor(((i + rand()) / animals.length) * trees.length)] || trees[0];
    const p = nav.nearestWalkable(t.x + 2, t.z + 2, 10) || nav.nearestWalkable(0, 20) || [0, 0];
    a.x = p[0]; a.z = p[1];
    a.state = rand() < 0.5 ? "lie" : "idle"; a.lie = a.state === "lie" ? 1 : 0; a.dur = 2 + rand() * 12;
  });
  ready = true;

  /* ---------- 每一張畫面 ---------- */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), P = new THREE.Vector3(), S = new THREE.Vector3();
  const ease = (v, goal, rate, dt) => v + (goal - v) * Math.min(1, rate * dt);
  const turn = (h, goal, rate, dt) => { const d = ((goal - h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return h + Math.max(-rate * dt, Math.min(rate * dt, d)); };
  let rainWas = false;
  function step(dt, camD, time) {
    const show = camD < 320, k = Math.min(2.2, Math.max(1, camD / 80)), rainy = wet();
    for (const m of meshes) m.visible = show;
    if (!show) return;
    if (!reduced && rainy !== rainWas) {   // 天氣變了：馬上重新決定（下雨去躲雨、雨停出來走走）
      rainWas = rainy;
      animals.forEach((a) => { if (rainy || a.shelter) { a.shelter = rainy ? null : a.shelter; a.dur = rainy ? 0 : 2 + rand() * 8; if (rainy) a.state = "idle"; } });
    }
    animals.forEach((a, i) => {
      const d = a.d, cat = d.cat;
      if (!reduced) a.t += dt;
      let v = 0, slope = 0;
      if (a.state === "walk" && !reduced) {
        a.lie = ease(a.lie, 0, 3, dt);
        const sp = d.speed * (a.run ? (cat ? 1.6 : 1.9) : 1) * (1 - a.lie);
        let tgt = a.path[0], dx = tgt[0] - a.x, dz = tgt[1] - a.z, L = Math.hypot(dx, dz);
        if (L < 0.35) { a.path.shift(); if (!a.path.length) { a.path = null; if (a.shelter) { a.head = a.shelter.face; a.state = "lie"; a.dur = Infinity; } else decide(a); } }
        else {
          a.head = turn(a.head, Math.atan2(dx, dz), 5, dt);
          const go = Math.min(L, sp * dt) * Math.max(0, Math.cos(((Math.atan2(dx, dz) - a.head + Math.PI * 3) % (Math.PI * 2)) - Math.PI));
          a.x += Math.sin(a.head) * go; a.z += Math.cos(a.head) * go; v = go / Math.max(dt, 1e-4);
        }
        a.hyGoal = 0; a.hpGoal = 0.08;
      } else if (a.state === "idle") {
        a.lie = ease(a.lie, 0, 3, dt);
        a.look -= dt;
        if (a.look < 0 && !reduced) { a.look = 1.2 + rand() * 2.5; a.hyGoal = (rand() - 0.5) * 1.4; a.hpGoal = !cat && rand() < 0.35 ? 0.65 : (rand() - 0.6) * 0.3; }   // 東張西望、低頭聞
        if (a.t > a.dur && !reduced) decide(a);
      } else {   // lie
        a.lie = ease(a.lie, 1, 1.8, dt);
        a.look -= dt;
        if (a.look < 0 && !reduced) { a.look = 3 + rand() * 6; a.hyGoal = rand() < 0.5 ? 0 : (rand() - 0.5) * 1.2; a.hpGoal = rand() < 0.5 ? 0.35 : 0.05; }
        if (a.t > a.dur && !reduced) decide(a);
      }
      // 步伐：走得越快腳擺越大
      const stride = (cat ? 0.42 : 0.85) * d.size;
      a.phase += (v / stride) * Math.PI * 2 * dt;
      a.amp = ease(a.amp, v > 0.05 ? (a.run ? 0.75 : 0.5) : 0, 8, dt);
      // 尾巴：狗走路、開心時搖得快；貓慢慢甩
      const wagging = !cat && (v > 0.05 || a.wag) && a.lie < 0.5;
      a.tail = wagging ? Math.sin(time * 11 + i) * (a.wag ? 0.55 : 0.3) : Math.sin(time * (cat ? 1.3 : 0.8) + i * 2) * (cat ? 0.28 : 0.08);
      a.hy = ease(a.hy, a.hyGoal, 4, dt); a.hp = ease(a.hp, a.hpGoal, 4, dt);
      // 上下坡：身體跟著斜一點
      const y = gh(a.x, a.z), ahead = gh(a.x + Math.sin(a.head) * 0.6, a.z + Math.cos(a.head) * 0.6);
      slope = Math.max(-0.5, Math.min(0.5, -Math.atan((ahead - y) / 0.6))) * (1 - a.lie);
      const s = d.size * k, bob = v > 0.05 ? Math.abs(Math.sin(a.phase)) * 0.015 * s : 0;
      a.anim[0] = a.phase; a.anim[1] = a.amp; a.anim[2] = a.tail; a.anim[3] = a.lie;
      a.headA[0] = a.hp + (v > 0.05 ? Math.sin(a.phase * 2) * 0.04 : 0); a.headA[1] = a.hy;
      E.set(slope, a.head, 0); Q.setFromEuler(E);
      M.compose(P.set(a.x, y + bob - a.lie * d.legH * (cat ? 0.9 : 0.92) * s, a.z), Q, S.set(s, s, s));
      a.mesh.setMatrixAt(0, M);
      a.mesh.instanceMatrix.needsUpdate = true;
      a.mesh.geometry.attributes.aAnim.needsUpdate = true;
      a.mesh.geometry.attributes.aHead.needsUpdate = true;
      const len = (cat ? 0.24 : 0.42) * s * (1 + a.lie * 0.15), wid = (cat ? 0.11 : 0.19) * s;
      Q.setFromAxisAngle(UPV, a.head);
      M.compose(P.set(a.x, y + 0.04, a.z), Q, S.set(wid, 1, len));
      blobs.setMatrixAt(i, M);
    });
    blobs.instanceMatrix.needsUpdate = true;
  }
  return { step, animals, shelters: shelters.length };
}
