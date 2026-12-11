// 樹：圓滾滾的黏土樹。依樹種分樹形和顏色，每種樹形合成一個幾何，用 InstancedMesh 一次畫完。
// 手機順暢的關鍵在 createForest：每種樹形準備近看（球比較圓）和遠看（面數少）兩份，鏡頭動的時候只把畫面裡看得到的樹放進去。
import * as THREE from "three";
import { Buf, M4, rng } from "./map-kit.js";
import { MONTH } from "./map-look.js";

const BALL = new THREE.IcosahedronGeometry(1, 2), BALL1 = new THREE.IcosahedronGeometry(1, 1); // 近看／遠看的葉團
const TRUNK = 0x8a6242;
const step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function maker(coarse = false) {
  const B = new Buf();
  // 一顆葉球：下面暗、上面亮。hex 不給＝染成樹種的顏色
  function puff(x, y, z, rx, ry = rx, rz = rx, hex = null, lo = 0.55) {
    B.leaf = hex === null ? 1 : 0;
    B.geo(coarse ? BALL1 : BALL, hex ?? 0xffffff, M4(x, y, z, 0, 0, 0, rx, ry, rz), (a, b) => lo + (1.04 - lo) * step(y - ry, y + ry * 0.75, b));
    B.leaf = 0;
  }
  // 一層圓錐（龍柏、南洋杉）
  function cone(y, h, r, lo = 0.58) {
    B.leaf = 1; B.geo(new THREE.ConeGeometry(r, h, coarse ? 8 : 14), 0xffffff, M4(0, y + h / 2, 0), (a, b) => lo + (1.05 - lo) * step(y - h * 0.1, y + h * 0.8, b)); B.leaf = 0;
  }
  function limb(x0, y0, z0, x1, y1, z1, r0, r1, hex = TRUNK, seg = coarse ? 5 : 8) {
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    B.geo(g, hex, new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1)), (a, y) => Math.min(1, 0.72 + y * 0.12));
  }
  // 椰子類的葉子：一片厚厚的扁橢圓，往外垂
  function leaf(y, a, len, drop, w) {
    B.leaf = 1;
    const g = new THREE.SphereGeometry(1, coarse ? 6 : 10, coarse ? 4 : 6).scale(len / 2, 0.08, w).translate(len / 2, 0, 0), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const t = P.getX(i) / len; P.setY(i, P.getY(i) + Math.sin(t * 2.4) * len * 0.2 - drop * t * t); }
    g.computeVertexNormals();
    B.geo(g, 0xffffff, M4(0, y, 0, 0, a, 0), (px, py) => 0.62 + 0.42 * step(y - drop, y + 0.4, py)); B.leaf = 0;
  }
  return { B, puff, cone, limb, leaf };
}

const SHAPES = {
  // 一般闊葉樹：高低錯落的五顆球
  round(m) {
    m.limb(0, 0, 0, 0, 3.6, 0, 0.32, 0.22);
    m.puff(0, 4.7, 0, 1.95); m.puff(1.25, 4.2, 0.55, 1.4); m.puff(-1.1, 4.3, -0.7, 1.35); m.puff(0.1, 5.8, -0.5, 1.2); m.puff(-0.4, 3.9, 1.25, 1.2);
  },
  // 榕樹類：樹冠寬而低，垂下氣生根
  banyan(m) {
    m.limb(0, 0, 0, 0, 2.8, 0, 0.52, 0.38);
    m.puff(0, 4.4, 0, 2.2, 1.75, 2.2); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.5, r = i % 2 ? 1.35 : 1.6; m.puff(Math.cos(a) * 1.7, 3.75 + (i % 2) * 0.35, Math.sin(a) * 1.7, r, r * 0.86, r); }
    for (let i = 0; i < 5; i++) { const a = i * 1.257, r = 1 + (i % 3) * 0.3; m.limb(Math.cos(a) * r, 3.2, Math.sin(a) * r, Math.cos(a) * r, 1.2 + (i % 2) * 0.6, Math.sin(a) * r, 0.04, 0.05, 0xa98c6c, 4); }
  },
  // 龍柏、側柏：三層疊起來的尖塔
  column(m) { m.limb(0, 0, 0, 0, 1, 0, 0.16, 0.14); m.cone(0.65, 2.3, 1.02); m.cone(2.0, 1.9, 0.8); m.cone(3.2, 1.8, 0.56); },
  // 小葉南洋杉：高大、一層一層
  tiered(m) { m.limb(0, 0, 0, 0, 4, 0, 0.36, 0.28); for (let k = 0; k < 7; k++) m.cone(2.2 + k * 1.85, 2.7 - k * 0.08, 2.95 * (1 - k / 8.6)); },
  // 濕地松、木麻黃：瘦高的三層錐
  pine(m) { m.limb(0, 0, 0, 0, 3, 0, 0.26, 0.2); m.cone(2.1, 3.6, 2.0); m.cone(4.1, 3.1, 1.55); m.cone(6.0, 2.8, 1.05); },
  // 羅漢松：修成一朵一朵
  cloud(m) { m.limb(0, 0, 0, 0.3, 1.8, 0.1, 0.22, 0.17); m.limb(0.3, 1.8, 0.1, 0, 3.6, 0, 0.17, 0.1); m.limb(0.2, 1.7, 0, 1.4, 2.5, 0.2, 0.1, 0.06); m.limb(0.2, 2.1, 0, -1.2, 2.9, -0.3, 0.1, 0.06); m.puff(0, 4.1, 0, 1.3, 0.85, 1.3); m.puff(1.45, 2.8, 0.2, 0.95, 0.6, 0.95); m.puff(-1.3, 3.1, -0.3, 1, 0.62, 1); },
  palm(m) {
    m.limb(0, 0, 0, 0, 6.2, 0, 0.26, 0.17, 0xa98a68); m.puff(0, 6.3, 0, 0.34);
    for (let i = 0; i < 9; i++) m.leaf(6.35, i * 0.698 + (i % 2) * 0.2, 2.6 + (i % 3) * 0.15, 1.3 + (i % 2) * 0.9, 0.36);
  },
  // 山櫻花、桃樹、風鈴木：樹幹細、球小
  blossom(m) { m.limb(0, 0, 0, 0, 2.7, 0, 0.2, 0.14, 0x7b5548); m.puff(0, 3.5, 0, 1.35); m.puff(0.9, 3.15, 0.35, 0.95); m.puff(-0.8, 3.2, -0.45, 0.92); m.puff(0.05, 4.3, -0.3, 0.8); m.puff(-0.2, 2.95, 0.8, 0.8); },
  shrub(m) { m.puff(0, 0.62, 0, 0.82, 0.74, 0.82); m.puff(0.55, 0.45, 0.25, 0.52, 0.48, 0.52); },
  // 鳳凰木、欖仁：平展的傘
  umbrella(m) { m.limb(0, 0, 0, 0, 4.4, 0, 0.36, 0.22); m.puff(0, 5, 0, 2.6, 1.05, 2.6); m.puff(1.7, 5.15, 0.5, 1.55, 0.8, 1.55); m.puff(-1.5, 5.1, -1, 1.5, 0.78, 1.5); m.puff(-0.3, 4.75, 1.7, 1.35, 0.7, 1.35); },
  weeping(m) { m.limb(0, 0, 0, 0.1, 3, 0, 0.28, 0.18); m.puff(0.1, 4.5, 0, 1.6, 1.15, 1.6); for (let i = 0; i < 8; i++) { const a = i * 0.785, r = 1.3 + (i % 2) * 0.3; m.puff(Math.cos(a) * r, 3.3, Math.sin(a) * r, 0.5, 1.35, 0.5); } },
  // 木棉：層層平展的枝，枝頭一團一團
  bare(m) { m.limb(0, 0, 0, 0, 8, 0, 0.38, 0.14, 0x9c8672); [[3.6, 2.2], [5.4, 1.8], [7, 1.1]].forEach(([y, L], k) => { for (let i = 0; i < 4; i++) { const a = i * 1.571 + k * 0.6, x = Math.cos(a) * L, z = Math.sin(a) * L; m.limb(0, y, 0, x, y + 0.5, z, 0.11, 0.05, 0x9c8672, 5); m.puff(x, y + 0.75, z, 0.8, 0.6, 0.8); } }); m.puff(0, 8.2, 0, 0.8, 0.6, 0.8); },
  // 美人樹：中段膨大的綠色瓶幹
  bottle(m) { const q = [[0.42, 0], [0.62, 0.9], [0.66, 1.7], [0.48, 2.7], [0.26, 4]]; for (let i = 0; i < 4; i++) m.limb(0, q[i][1], 0, 0, q[i + 1][1], 0, q[i][0], q[i + 1][0], 0x8fae74, 10); m.puff(0, 5.3, 0, 1.75); m.puff(1.15, 4.8, 0.5, 1.2); m.puff(-1.05, 4.9, -0.5, 1.2); m.puff(0, 6.1, -0.4, 1.0); },
};
// 樹種 → 樹形與顏色（會變色的樹跟著月份）
const inMon = (...m) => m.includes(MONTH);
const KIND = [
  [/大王椰子|亞歷山大/, "palm", 0x6aa84f], [/孔雀椰子/, "palm", 0x5f9e4a], [/椰|海棗|旅人蕉/, "palm", 0x79b257],
  [/南洋杉/, "tiered", 0x4a8254], [/龍柏/, "column", 0x46884e], [/側柏/, "column", 0x5a8e4c], [/羅漢松/, "cloud", 0x5a8e4c], [/松|麻黃/, "pine", 0x5d8a4c],
  [/山櫻|桃樹/, "blossom", 0xf2a9bf], [/風鈴木/, "blossom", inMon(3, 4) ? 0xf2cf4a : 0xb7b55a],
  [/山茶|茶梅/, "shrub", 0xe7889f], [/桂花|七里香|金露|梔子|香龍|金桔|檸檬|女貞/, "shrub", 0x69a352],
  [/鳳凰木/, "umbrella", inMon(5, 6, 7) ? 0xe8633c : 0x93b552], [/欖仁/, "umbrella", inMon(11, 12, 1, 2) ? 0xcf6b3c : 0x5f9e48],
  [/水柳/, "weeping", 0x86b457], [/木棉/, "bare", inMon(3, 4) ? 0xee7a3c : 0xb5ad62], [/美人樹/, "bottle", inMon(9, 10, 11, 12) ? 0xeb93b3 : 0x74ab50],
  [/欒樹/, "round", inMon(9, 10) ? 0xe6bd48 : inMon(11, 12) ? 0xd0936c : 0x5f9e48], [/楓香/, "round", inMon(12, 1) ? 0xd98040 : 0x5f9e48],
  [/垂榕/, "round", 0x5c9c4a, 0.62], [/榕|樟樹|大葉桉/, "banyan", 0x4f8f45], [/./, "round", 0x5a9a48],
];
const kindOf = (sp) => KIND.find(([re]) => re.test(sp));
export const CROWN = { palm: 2.5, tiered: 3, column: 1.0, pine: 2, cloud: 2.2, blossom: 1.8, shrub: 1.0, umbrella: 3.2, weeping: 1.8, bare: 2.7, banyan: 3.2, round: 2.6, bottle: 2.4 };
// 依畫質：多近才換成比較圓的那一份（公尺）
const NEAR = [90, 60, 36];

/** trees：校園的樹（有 id，點得到）；shrubs：灌木 [x, z, 大小, 顏色, 高度]；fit：離牆太近時縮小的比例 */
export function createForest({ scene, trees, shrubs, gh, fit, quality, material, shadow }) {
  const groups = {}, spots = [], items = [], byId = new Map(), r = rng(23);
  const add = (k, o) => { (groups[k] ||= []).push(o); items.push(o); };
  trees.forEach((t) => {
    const [, k, hex, size = 1] = kindOf(t.sp);
    let s = size * (t.big ? 1.35 : 1) * (0.88 + r() * 0.3);
    s *= fit(t.x, t.z, CROWN[k] * s, k);
    const ry = r() * 6.28, col = new THREE.Color(hex).offsetHSL((r() - 0.5) * 0.025, (r() - 0.5) * 0.08, (r() - 0.5) * 0.06);
    const o = { id: t.id, x: t.x, y: gh(t.x, t.z) - 0.05, z: t.z, s, ry, col, boost: 0 };
    add(k, o); byId.set(t.id, o);
    spots.push({ x: t.x, z: t.z, r: CROWN[k] * s, h: s });
  });
  shrubs.forEach(([x, z, s, hex, y], i) => add("shrub", { x, y: (y ?? gh(x, z)) - 0.1, z, s, ry: i * 1.9, col: new THREE.Color(hex).offsetHSL(0, 0, (((i * 7) % 5) - 2) * 0.012), boost: 0 }));

  const o3 = new THREE.Object3D(), sets = [];
  const place = (o, s = o.s * (1 + o.boost)) => { o3.position.set(o.x, o.y, o.z); o3.rotation.set(0, o.ry, 0); o3.scale.setScalar(s); o3.updateMatrix(); return o3.matrix; };
  Object.entries(groups).forEach(([k, list]) => {
    const make = (coarse) => {
      const m = maker(coarse); SHAPES[k](m);
      const mesh = new THREE.InstancedMesh(m.B.build(), material, list.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, list[0].col); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = shadow && coarse; mesh.receiveShadow = shadow && quality === 0; scene.add(mesh); return mesh;
    };
    const hi = make(false), lo = make(true);
    const bb = new THREE.Box3().setFromBufferAttribute(hi.geometry.attributes.position);
    const b = { cy: (bb.min.y + bb.max.y) / 2, ry: (bb.max.y - bb.min.y) / 2, rx: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 };
    list.forEach((o) => { o.b = b; o.rad = Math.hypot(b.rx, b.ry) * o.s * 1.1; });
    sets.push({ list, hi, lo });
  });
  // 擋住小人的樹只剩樹幹
  const stump = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 2.6, 6).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: TRUNK }), 64);
  stump.frustumCulled = false; stump.count = 0; scene.add(stump);

  const write = (mesh, n, o, m) => { mesh.setMatrixAt(n, m); mesh.setColorAt(n, o.col); };
  const done = (mesh, n) => { mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; } };
  /** 全部擺上去（算影子用） */
  function all() { sets.forEach(({ list, hi, lo }) => { list.forEach((o, i) => write(lo, i, o, place(o))); done(lo, list.length); done(hi, 0); }); }
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere(), eye = new THREE.Vector3();
  let near = NEAR[quality] ?? 60;
  /** 鏡頭動了就重排：畫面外的不畫、近的用細緻版、遠的用簡化版；hide＝擋住小人的 */
  function update(camera, hide = null) {
    camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); eye.setFromMatrixPosition(camera.matrixWorld);
    let ns = 0;
    sets.forEach(({ list, hi, lo }) => {
      let a = 0, b = 0;
      for (const o of list) {
        sp.center.set(o.x, o.y + o.b.cy * o.s, o.z); sp.radius = o.rad;
        if (!fr.intersectsSphere(sp)) continue;
        if (hide && o.id && hide(o)) { if (ns < 64) stump.setMatrixAt(ns++, place(o)); continue; }
        if (sp.center.distanceToSquared(eye) < near * near) write(hi, a++, o, place(o)); else write(lo, b++, o, place(o));
      }
      done(hi, a); done(lo, b);
    });
    stump.count = ns; stump.visible = ns > 0; if (ns) stump.instanceMatrix.needsUpdate = true;
  }
  /** 點樹：把樹冠當成橢圓球跟視線算交點（比逐片葉子判斷快很多，也比較好點） */
  function pick(ray) {
    let best = null, bt = Infinity;
    byId.forEach((o) => {
      const rx = Math.max(0.9, o.b.rx * o.s * 0.92), ky = rx / (o.b.ry * o.s), cy = o.y + o.b.cy * o.s;
      const px = ray.origin.x - o.x, py = (ray.origin.y - cy) * ky, pz = ray.origin.z - o.z, dx = ray.direction.x, dy = ray.direction.y * ky, dz = ray.direction.z;
      const A = dx * dx + dy * dy + dz * dz, B = px * dx + py * dy + pz * dz, D = B * B - A * (px * px + py * py + pz * pz - rx * rx);
      if (D < 0) return;
      const t = (-B - Math.sqrt(D)) / A; if (t > 0 && t < bt) { bt = t; best = o.id; }
    });
    return best;
  }
  return { spots, all, update, pick, get: (id) => byId.get(id), top: (id) => { const o = byId.get(id); return o.y + (o.b.cy + o.b.ry) * o.s; }, simplify: () => (near = 0) };
}