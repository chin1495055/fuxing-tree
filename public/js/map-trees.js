// 樹：依樹種分成 13 種樹形。每種合成一個幾何，用 InstancedMesh 一次畫完。
// 手機順暢的關鍵在 createForest：每種樹形準備近看（葉片多）和遠看（葉片少）兩份，鏡頭動的時候只把畫面裡看得到的樹放進去。
// 葉團＝深色內核＋一圈向外的小葉片；法線沿用葉團的球面，光影才會柔和、蓬鬆。
import * as THREE from "three";
import { Buf, M4, rng, rgb } from "./map-kit.js";

const ICO = new THREE.IcosahedronGeometry(1, 1), ICO0 = new THREE.IcosahedronGeometry(1, 0); // 近看／遠看的葉團內核
ICO0.setAttribute("normal", ICO0.attributes.position.clone()); // 面數少的那顆改用球面法線，才不會一塊一塊的
const TRUNK = 0x8d6b4c;

function maker(seed, dens, coarse = false) {
  const B = new Buf(), r = rng(seed);
  const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // 一團葉子：中心、三軸半徑、亮色、葉片數與大小
  function puff(x, y, z, rx, ry, rz, hex, n, size, { dark = 0.64, floor = 0.06 } = {}) {
    const light = rgb(hex), deep = light.map((v, i) => v * [dark * 0.8, dark, dark * 1.02][i]);
    B.geo(coarse ? ICO0 : ICO, deep, M4(x, y, z, 0, 0, 0, rx * 0.86, ry * 0.86, rz * 0.86), (a, b) => 0.75 + 0.45 * Math.min(1, Math.max(0, (b - y + ry) / (2 * ry))));
    const N = Math.max(coarse ? 5 : 8, Math.round(n * dens * 1.3)), sz = (size * 0.84) / Math.sqrt(dens);
    for (let i = 0; i < N; i++) {
      const ny = 1 - (2 * (i + 0.5)) / N;
      if (ny < -0.75) continue;
      const a = i * 2.39996 + r() * 0.5, h = Math.sqrt(1 - ny * ny), nx = Math.cos(a) * h, nz = Math.sin(a) * h;
      const k = 0.92 + r() * 0.16, c = [x + nx * rx * k, y + ny * ry * k, z + nz * rz * k];
      // 葉片：以法線為軸，隨機轉向、略微翹起
      const nn = new THREE.Vector3(nx / rx, ny / ry, nz / rz).normalize();
      const t = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(nn).normalize(), w = nn.clone().cross(t);
      const lift = 0.06 + r() * 0.26, L = sz * (0.75 + r() * 0.5), W = L * 0.62;
      const p = (u, v, d) => [c[0] + t.x * u + w.x * v + nn.x * d, c[1] + t.y * u + w.y * v + nn.y * d, c[2] + t.z * u + w.z * v + nn.z * d];
      const tone = Math.min(1, Math.max(0, 0.46 + ny * 0.42 + (r() - 0.5) * 0.3 + floor));
      const col = mixc(deep, light.map((v) => Math.min(1, v * 1.12)), tone);
      const m = [nn.x, nn.y * 0.8 + 0.25, nn.z];
      const A = p(-L * 0.5, 0, 0), Bq = p(0, -W * 0.5, L * 0.05), C = p(L * 0.6, 0, L * lift), D = p(0, W * 0.5, L * 0.05);
      B.tri(A, Bq, C, [nn.x, nn.y, nn.z], col, [0.86, 1, 1.06], [m, m, m]);
      B.tri(A, C, D, [nn.x, nn.y, nn.z], col, [0.86, 1.06, 1], [m, m, m]);
    }
  }
  function limb(x0, y0, z0, x1, y1, z1, r0, r1, hex = TRUNK, seg = 6) {
    const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    B.geo(g, hex, new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1)), (a, y) => Math.min(1, 0.72 + y * 0.12));
  }
  // 椰子類的羽狀葉：一條往外彎下的折板
  function frond(x, y, z, a, len, drop, w, hex) {
    const c = rgb(hex), S = 5, pts = [];
    for (let i = 0; i <= S; i++) { const t = i / S; pts.push([x + Math.cos(a) * len * t, y + Math.sin(t * 2.2) * len * 0.22 - drop * t * t, z + Math.sin(a) * len * t, w * Math.sin(0.35 + t * 2.6)]); }
    const sx = -Math.sin(a), sz = Math.cos(a);
    for (let i = 0; i < S; i++) for (const sd of [-1, 1]) {
      const p = pts[i], q = pts[i + 1], n = [sx * sd * 0.35, 0.9, sz * sd * 0.35];
      const e = (o) => [o[0] + sx * sd * o[3], o[1] - o[3] * 0.35, o[2] + sz * sd * o[3]];
      B.quad(p.slice(0, 3), q.slice(0, 3), e(q), e(p), n, c, [0.82, 1, 1.1, 0.9]);
    }
  }
  return { B, puff, limb, frond, r };
}

const SHAPES = {
  // 一般闊葉樹：高低錯落的五團
  round(m) {
    m.limb(0, 0, 0, 0.1, 3, 0, 0.3, 0.2); m.limb(0, 2, 0, 1.1, 3.9, 0.4, 0.15, 0.09); m.limb(0, 2.2, 0, -1, 4, -0.5, 0.15, 0.09);
    m.puff(0.1, 5.5, 0, 1.75, 1.6, 1.75, 0xa3c96f, 74, 0.62);
    m.puff(1.45, 4.4, 0.5, 1.3, 1.1, 1.3, 0x98c067, 46, 0.58); m.puff(-1.3, 4.5, -0.6, 1.35, 1.15, 1.3, 0x9dc46b, 46, 0.58); m.puff(0.1, 4.2, -1.35, 1.2, 1, 1.15, 0x92bb62, 36, 0.58); m.puff(-0.3, 4.15, 1.35, 1.2, 1, 1.15, 0x98c067, 36, 0.58);
  },
  // 榕樹類：樹冠寬而低、葉色深，垂下氣生根
  banyan(m) {
    m.limb(0, 0, 0, 0, 2.5, 0, 0.5, 0.36, 0x94775a, 7); m.limb(0, 1.6, 0, 1.6, 3.4, 0.4, 0.24, 0.14, 0x94775a); m.limb(0, 1.6, 0, -1.5, 3.4, -0.6, 0.24, 0.14, 0x94775a);
    m.puff(0, 4.7, 0, 2.1, 1.35, 2.1, 0x8cbb75, 84, 0.52);
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3; m.puff(Math.cos(a) * 1.9, 3.85, Math.sin(a) * 1.9, 1.35, 0.95, 1.35, [0x7fb06a, 0x8ab974, 0x94c17c][i % 3], 40, 0.5); }
    for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.9 + (i % 3) * 0.35; m.limb(Math.cos(a) * r, 3.3, Math.sin(a) * r, Math.cos(a) * r, 1.2 + (i % 2) * 0.6, Math.sin(a) * r, 0.03, 0.04, 0xa98c6c, 3); }
  },
  // 龍柏、側柏：火焰狀的直立樹形
  column(m) {
    m.limb(0, 0, 0, 0, 1, 0, 0.18, 0.15);
    m.puff(0, 1.7, 0, 0.85, 1.15, 0.85, 0x7aae80, 40, 0.5); m.puff(0.1, 3.0, 0.05, 0.75, 1.2, 0.75, 0x82b585, 40, 0.46); m.puff(-0.05, 4.4, 0, 0.5, 1.15, 0.5, 0x8dbe8c, 30, 0.4); m.puff(0.3, 2.5, 0.35, 0.42, 1, 0.42, 0x86b888, 16, 0.4); m.puff(-0.35, 2.3, -0.25, 0.42, 0.95, 0.42, 0x7aae80, 16, 0.4);
  },
  // 小葉南洋杉：高大、一層一層的輪生枝
  tiered(m) {
    m.limb(0, 0, 0, 0, 15.5, 0, 0.36, 0.07, 0x7d6250);
    for (let k = 0; k < 9; k++) {
      const y = 2.6 + k * 1.5, R = 3.1 * (1 - k / 10.2), n = 6;
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + k * 0.5; m.puff(Math.cos(a) * R * 0.55, y + 0.12, Math.sin(a) * R * 0.55, R * 0.4, 0.34, R * 0.4, 0x74a987, 11, 0.6, { dark: 0.62 }); }
    }
    m.puff(0, 16, 0, 0.4, 0.9, 0.4, 0x86ba94, 10, 0.42);
  },
  // 松、羅漢松：修成一朵一朵的造型
  cloud(m) {
    m.limb(0, 0, 0, 0.3, 1.8, 0.1, 0.22, 0.17); m.limb(0.3, 1.8, 0.1, 0, 3.7, 0, 0.17, 0.1); m.limb(0.2, 1.7, 0, 1.4, 2.5, 0.2, 0.1, 0.06); m.limb(0.2, 2.1, 0, -1.2, 2.9, -0.3, 0.1, 0.06);
    m.puff(0, 4.2, 0, 1.35, 0.75, 1.35, 0x93bd77, 48, 0.42); m.puff(1.5, 2.8, 0.2, 0.95, 0.5, 0.95, 0x88b36e, 28, 0.4); m.puff(-1.35, 3.2, -0.3, 1, 0.52, 1, 0x8db872, 28, 0.4);
  },
  palm(m) {
    m.limb(0, 0, 0, 0.15, 5.6, 0, 0.24, 0.15, 0xb5a68c, 7); m.limb(0.15, 5.6, 0, 0.15, 6.5, 0, 0.17, 0.11, 0x8fb565, 7);
    for (let i = 0; i < 11; i++) m.frond(0.15, 6.4, 0, i * 0.571 + (i % 2) * 0.2, 2.5 + (i % 3) * 0.2, 1.4 + (i % 2) * 0.9, 0.36, i % 2 ? 0x86b556 : 0x75a64d);
  },
  blossom(m) {
    m.limb(0, 0, 0, 0.1, 2, 0, 0.2, 0.14, 0x7b5548); m.limb(0, 1.5, 0, 1, 3, 0.3, 0.11, 0.06, 0x7b5548); m.limb(0, 1.6, 0, -0.9, 3.1, -0.4, 0.11, 0.06, 0x7b5548); m.limb(0, 1.8, 0, 0.1, 3.2, 0.9, 0.09, 0.05, 0x7b5548);
    m.puff(0, 4, 0, 1.3, 1, 1.3, 0xf0a3b6, 56, 0.44, { dark: 0.66 }); m.puff(1.15, 3.3, 0.35, 0.9, 0.72, 0.9, 0xec93aa, 30, 0.42, { dark: 0.66 }); m.puff(-1.05, 3.4, -0.45, 0.95, 0.75, 0.95, 0xf3b0bf, 30, 0.42, { dark: 0.66 }); m.puff(0.1, 3.3, 1.05, 0.8, 0.66, 0.8, 0xee9bb0, 24, 0.42, { dark: 0.66 });
  },
  shrub(m) { m.puff(0, 0.7, 0, 0.85, 0.75, 0.85, 0xa0c973, 44, 0.36); m.puff(0.6, 0.5, 0.25, 0.55, 0.5, 0.55, 0xabd07c, 20, 0.34); },
  umbrella(m) {
    m.limb(0, 0, 0, 0, 3, 0, 0.36, 0.24); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; m.limb(0, 2.6, 0, Math.cos(a) * 2, 4.5, Math.sin(a) * 2, 0.17, 0.08); m.puff(Math.cos(a) * 2, 4.8, Math.sin(a) * 2, 1.6, 0.62, 1.6, 0xa8cc72, 44, 0.5); }
    m.puff(0, 5.25, 0, 1.9, 0.7, 1.9, 0xb0d278, 60, 0.5); for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.5 + i * 0.19; m.puff(Math.cos(a) * r, 5.55 - i * 0.02, Math.sin(a) * r, 0.24, 0.18, 0.24, 0xe8694a, 8, 0.2, { dark: 0.75 }); }
  },
  weeping(m) {
    m.limb(0, 0, 0, 0.2, 3, 0, 0.28, 0.18); m.puff(0.1, 4.6, 0, 1.5, 1.05, 1.5, 0xa6c76c, 56, 0.46);
    for (let i = 0; i < 10; i++) { const a = i * 0.628, r = 1.35 + (i % 2) * 0.35; m.puff(Math.cos(a) * r, 3.3, Math.sin(a) * r, 0.36, 1.4, 0.36, i % 2 ? 0x9cc064 : 0xafce76, 16, 0.4); }
  },
  bare(m) { // 木棉：層層平展的枝，枝頭橙紅大花
    m.limb(0, 0, 0, 0, 8, 0, 0.38, 0.14, 0xa08e7c, 7);
    [[3.6, 2.2], [5.4, 1.8], [7, 1.2]].forEach(([y, L], k) => { for (let i = 0; i < 4; i++) { const a = i * 1.57 + k * 0.6, x = Math.cos(a) * L, z = Math.sin(a) * L; m.limb(0, y, 0, x, y + 0.5, z, 0.11, 0.05, 0xa08e7c, 5); m.puff(x, y + 0.75, z, 0.6, 0.4, 0.6, 0x9ab95f, 14, 0.36); m.puff(x * 0.7, y + 0.65, z * 0.7, 0.26, 0.22, 0.26, 0xee7a3c, 7, 0.22, { dark: 0.75 }); } });
  },
  // 美人樹：中段膨大的綠色瓶幹，樹冠開粉紅花
  bottle(m) {
    const prof = [[0.42, 0], [0.62, 0.9], [0.66, 1.7], [0.48, 2.7], [0.26, 3.8]]; for (let i = 0; i < 4; i++) m.limb(0, prof[i][1], 0, 0, prof[i + 1][1], 0, prof[i][0], prof[i + 1][0], 0x8fae74, 9);
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; m.limb(0, 3.6, 0, Math.cos(a) * 1.3, 4.7, Math.sin(a) * 1.3, 0.14, 0.07, 0x8fae74); m.puff(Math.cos(a) * 1.35, 5, Math.sin(a) * 1.35, 1.15, 0.85, 1.15, 0xa5c877, 34, 0.5); }
    m.puff(0, 5.7, 0, 1.4, 0.95, 1.4, 0xb0d07f, 46, 0.5); for (let i = 0; i < 13; i++) { const a = i * 2.4, r = 0.4 + i * 0.16; m.puff(Math.cos(a) * r, 6.35 - i * 0.07, Math.sin(a) * r, 0.26, 0.2, 0.26, 0xf193b7, 8, 0.22, { dark: 0.78 }); }
  },
  // 臺灣欒樹：黃花與紅褐色蒴果同時在樹冠上
  golden(m) {
    SHAPES.round(m);
    for (let i = 0; i < 15; i++) { const a = i * 2.4, h = 0.35 + (i % 5) * 0.14, r = Math.sqrt(1 - h * h) * 2; m.puff(Math.cos(a) * r, 5 + h * 2.1, Math.sin(a) * r, 0.36, 0.3, 0.36, i % 3 === 2 ? 0xc8735c : 0xf0cf62, 8, 0.26, { dark: 0.78 }); }
  },
};
const shapeOf = (sp) =>
  /椰|海棗|旅人蕉/.test(sp) ? "palm" : /南洋杉/.test(sp) ? "tiered" : /龍柏|側柏/.test(sp) ? "column" : /松|麻黃/.test(sp) ? "cloud" :
  /山櫻|桃樹|風鈴木/.test(sp) ? "blossom" : /桂花|七里香|山茶|茶梅|金露|梔子|香龍|金桔|檸檬/.test(sp) ? "shrub" :
  /鳳凰木|欖仁/.test(sp) ? "umbrella" : /水柳/.test(sp) ? "weeping" : /木棉/.test(sp) ? "bare" : /美人樹/.test(sp) ? "bottle" : /欒樹/.test(sp) ? "golden" : /榕/.test(sp) ? "banyan" : "round";
export const CROWN = { palm: 2.5, tiered: 3, column: 0.95, cloud: 2.2, blossom: 1.9, shrub: 1.1, umbrella: 3.4, weeping: 1.8, bare: 2.5, banyan: 3.1, round: 2.6, golden: 2.6, bottle: 2.5 };

// 依畫質：葉片密度（近／遠）、多近才換成細緻的那一份（公尺）
const LOD = [{ hi: 1, lo: 0.32, near: 60 }, { hi: 0.72, lo: 0.24, near: 42 }, { hi: 0.5, lo: 0.2, near: 24 }];

/** 杜鵑花叢（造景，不在清冊、點不到）：list＝[x, y, z, 大小, 沿花台的方向] */
export function addAzaleas({ scene, list, material, shadow, quality, petals = [0xe8579c, 0xf28bbb, 0xd93f86, 0xf7c3da], leaf = [0x7fae58, 0x8dba62, 0x76a552] }) {
  const m = maker(1217, quality < 2 ? 0.8 : 0.45, quality > 1), r = rng(87), PK = petals.map(rgb), petal = new THREE.OctahedronGeometry(1);
  list.forEach(([x, y, z, s, u], i) => {
    const P = [[0, 0.72, 0, 0.82, 0.72], [0.62, 0.55, 0.12, 0.62, 0.56], [-0.6, 0.6, -0.1, 0.64, 0.6], [0.1, 0.5, 0.34, 0.6, 0.5]].map(([a, h, d, R, H]) => [x + (u[0] * a - u[1] * d) * s, y + h * s, z + (u[1] * a + u[0] * d) * s, R * s, H * s]);
    P.forEach(([a, b, c, R, H], k) => {
      m.puff(a, b, c, R, H, R, leaf[(i + k) % 3], 26, 0.3);
      for (let j = 0; j < 9; j++) { const t = r() * 6.28, v = 0.1 + r() * 0.85, w = Math.sqrt(1 - v * v), q = 0.09 + r() * 0.05; m.B.geo(petal, PK[(i + j) % 4], M4(a + Math.cos(t) * w * R * 1.02, b + v * H * 1.02, c + Math.sin(t) * w * R * 1.02, r() * 2, t, 0, q * 1.25, q * 0.8, q * 1.25)); } // 花
    });
  });
  const o = new THREE.Mesh(m.B.build(), material); o.castShadow = shadow; o.receiveShadow = shadow; scene.add(o);
}
/** trees：校園的樹（有 id，點得到）；shrubs：灌木 [x, z, 大小, 顏色, 高度]；fit：離牆太近時縮小的比例 */
export function createForest({ scene, trees, shrubs, gh, fit, quality, material, shadow }) {
  const Q = LOD[quality] || LOD[1], groups = {}, spots = [], items = [], byId = new Map(), r = rng(23);
  const add = (k, o) => { (groups[k] ||= []).push(o); items.push(o); };
  trees.forEach((t) => {
    const k = shapeOf(t.sp);
    let s = (t.big ? 1.35 : 1) * (0.88 + r() * 0.3);
    s = t.s || s * fit(t.x, t.z, CROWN[k] * s, k); // t.s＝指定大小（花台上的樹緊靠牆，不自動縮小）
    const tint = 0.92 + r() * 0.16, ry = r() * 6.28, warm = r();
    const o = { id: t.id, x: t.x, y: gh(t.x, t.z) - 0.05, z: t.z, s, ry, col: new THREE.Color(tint * (0.96 + warm * 0.1), tint, tint * (1.02 - warm * 0.1)), boost: 0 };
    add(k, o); byId.set(t.id, o);
    spots.push({ x: t.x, z: t.z, r: CROWN[k] * s, h: s });
  });
  shrubs.forEach(([x, z, s, hex, y], i) => add("shrub", { x, y: (y ?? gh(x, z)) - 0.1, z, s, ry: i * 1.9, col: new THREE.Color(hex ?? 0xffffff).multiplyScalar(0.9 + ((i * 7) % 5) * 0.05), boost: 0 }));

  const o3 = new THREE.Object3D(), sets = [];
  const place = (o, s = o.s * (1 + o.boost)) => { o3.position.set(o.x, o.y, o.z); o3.rotation.set(0, o.ry, 0); o3.scale.setScalar(s); o3.updateMatrix(); return o3.matrix; };
  Object.entries(groups).forEach(([k, list], i) => {
    const make = (dens, coarse) => {
      const m = maker(101 + i * 37, dens, coarse); SHAPES[k](m);
      const mesh = new THREE.InstancedMesh(m.B.build(), material, list.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, list[0].col); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = shadow && coarse; mesh.receiveShadow = shadow && quality === 0; scene.add(mesh); return mesh;
    };
    const hi = make(Q.hi, false), lo = make(Q.lo, true);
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
  let near = Q.near;
  /** 鏡頭動了就重排：畫面外的不畫、近的用細緻版、遠的用簡化版；hide＝擋住小人的 */
  function update(camera, hide = null) {
    camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); eye.setFromMatrixPosition(camera.matrixWorld);
    let ns = 0;
    sets.forEach(({ list, hi, lo }) => {
      let a = 0, b = 0;
      for (const o of list) {
        sp.center.set(o.x, o.y + o.b.cy * o.s, o.z); sp.radius = o.rad;
        if (!fr.intersectsSphere(sp)) continue;
        o.hid = !!(hide && o.id && hide(o));
        if (o.hid) { if (ns < 64) stump.setMatrixAt(ns++, place(o)); continue; }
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
      if (o.hid) return; // 樹冠收起來了就不擋點擊，才點得到底下的路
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