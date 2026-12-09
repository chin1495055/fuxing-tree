/* 主角樹的「棉線擬人公仔」：圖鑑裡已認識的主角樹用 3D 鉤針娃娃呈現（10 棵主角樹的樹種各一隻）。
   （檔名沿用 clay.js，app.js 不用改；造型原稿在 美術/棉線擬人公仔試作.html。）
   - 圖鑑格子用的小圖是預先算好的 img/clay/*.webp（產生方式見下方 downloadClayThumbs）。
   - createClayViewer(canvas, sp)：點進樹種視窗後的公仔，手指左右拖曳可以轉著看。
   這個檔只在需要 3D 公仔時才由 app.js 動態載入，不影響開遊戲的速度。
   棉線感來自：程式畫的鉤針短針凹凸貼圖、一排排針目的起伏、絨光材質（sheen）和外罩的半透明細毛。 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const WHITE = new THREE.Color(0xffffff);
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/* ================= 程式產生的貼圖 ================= */
// 鉤針短針：每針是兩個短短胖胖的線圈排成小 V，下面橫一條「後半針」的橫槓；
// 玩偶是一圈一圈螺旋鉤上去的，所以每往上一排就往旁邊偏 1/4 針（4 排剛好偏 1 針，貼圖才接得起來）。
const S = 256, N = 4;
function makeStitchTextures() {
  const c = S / N, h = new Float32Array(S * S), r = rng(7);
  const jit = Array.from({ length: N * N }, () => [(r() - 0.5) * 0.06, (r() - 0.5) * 0.06, (r() - 0.5) * 0.18]);
  const blob = (x, y, ru, rv, ang) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const u = (x * ca + y * sa) / ru, v = (-x * sa + y * ca) / rv, d = u * u + v * v;
    // 一條線是好幾股纖維扭在一起：沿著線圈方向加細紋
    return d < 1 ? Math.sqrt(1 - d) * (0.82 + 0.18 * Math.cos(u * 6.5 + v * 3)) : 0;
  };
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    let best = 0;
    const cy0 = Math.floor(py / c);
    for (let dy = -1; dy <= 1; dy++) {
      const cy = cy0 + dy, shift = ((cy % N + N) % N) * 0.25;
      const cx0 = Math.floor(px / c - shift);
      for (let dx = -1; dx <= 1; dx++) {
        const cx = cx0 + dx, j = jit[((cy % N + N) % N) * N + ((cx % N + N) % N)];
        const bx = (cx + 0.5 + shift + j[0]) * c;
        for (const side of [-1, 1]) {
          const hh = blob(px - (bx + side * 0.2 * c), py - (cy + 0.4 + j[1]) * c, c * 0.23, c * 0.36, side * 0.62 + j[2]);
          if (hh > best) best = hh;
        }
        const bar = 0.62 * blob(px - bx, py - (cy + 0.9) * c, c * 0.47, c * 0.11, j[2] * 0.3);
        if (bar > best) best = bar;
      }
    }
    h[py * S + px] = best;
  }
  return heightToTextures(h, S, S, 3.2, (hv, i) => 0.32 + 0.68 * Math.pow(hv, 0.65) * (0.93 + 0.07 * ((i * 2654435761) % 997) / 997));
}
// 棉線一股一股斜斜扭著（氣生根、吊環、刺繡）
function makePlyTextures() {
  const W = 128, H = 32, h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = ((x / W) * 4 + (y / H) * 2) % 1;           // 斜紋，左右上下都能接起來
    h[y * W + x] = Math.pow(Math.sin(t * Math.PI), 0.7) * (0.85 + 0.15 * Math.sin((x / W) * Math.PI * 64));
  }
  return heightToTextures(h, W, H, 2.2, (hv) => 0.45 + 0.55 * hv);
}
// 高度圖 → 顏色貼圖（凹處暗）＋凹凸（法線）貼圖
function heightToTextures(h, W, H, k, shade) {
  const col = document.createElement("canvas"), nor = document.createElement("canvas");
  col.width = nor.width = W; col.height = nor.height = H;
  const ci = col.getContext("2d").createImageData(W, H), ni = nor.getContext("2d").createImageData(W, H);
  const at = (x, y) => h[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 4;
    const g = Math.round(255 * Math.min(1, shade(h[i], i)));
    ci.data[o] = ci.data[o + 1] = ci.data[o + 2] = g; ci.data[o + 3] = 255;
    let nx = -(at(x + 1, y) - at(x - 1, y)) * k, ny = (at(x, y + 1) - at(x, y - 1)) * k, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    ni.data[o] = (nx * 0.5 + 0.5) * 255; ni.data[o + 1] = (ny * 0.5 + 0.5) * 255; ni.data[o + 2] = (nz * 0.5 + 0.5) * 255; ni.data[o + 3] = 255;
  }
  col.getContext("2d").putImageData(ci, 0, 0);
  nor.getContext("2d").putImageData(ni, 0, 0);
  const tc = new THREE.CanvasTexture(col), tn = new THREE.CanvasTexture(nor);
  tc.colorSpace = THREE.SRGBColorSpace;
  for (const t of [tc, tn]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { color: tc, normal: tn };
}
// 毛絨層：零星的亮點，當透明度用
function makeFuzzTexture() {
  const W = 256, cv = document.createElement("canvas");
  cv.width = cv.height = W;
  const g = cv.getContext("2d"), r = rng(3);
  g.fillStyle = "#000"; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 2600; i++) {
    const x = r() * W, y = r() * W, a = r() * Math.PI, l = 2 + r() * 5;
    g.strokeStyle = `rgba(255,255,255,${0.35 + r() * 0.65})`;
    g.lineWidth = 0.6 + r() * 0.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const TEX = { stitch: makeStitchTextures(), ply: makePlyTextures(), fuzz: makeFuzzTexture() };

/* ================= 材質 ================= */
let ST = 0.1, FUZZ = true;            // 一針多寬（世界單位）、要不要毛絨層
function rep(t, u, v) { const c = t.clone(); c.repeat.set(u, v); c.needsUpdate = true; return c; }
function yarnMat(color, ru, rv, o = {}) {
  const c = new THREE.Color(color), tex = o.ply ? TEX.ply : TEX.stitch;
  return new THREE.MeshPhysicalMaterial({
    color: c, map: rep(tex.color, ru, rv), normalMap: rep(tex.normal, ru, rv),
    normalScale: new THREE.Vector2(1, 1).multiplyScalar(o.bump ?? 1.3),
    roughness: 0.93, metalness: 0, sheen: 1, sheenRoughness: 0.5, sheenColor: c.clone().lerp(WHITE, 0.55),
    envMapIntensity: 0.3, side: o.side ?? THREE.FrontSide,
  });
}
const feltMat = (color) => { const c = new THREE.Color(color); return new THREE.MeshPhysicalMaterial({ color: c, roughness: 1, sheen: 1, sheenRoughness: 0.8, sheenColor: c.clone().lerp(WHITE, 0.6), envMapIntensity: 0.25 }); };
const eyeMat = () => new THREE.MeshPhysicalMaterial({ color: 0x15110f, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 });

/* ================= 造型 ================= */
function shadowy(m) { m.castShadow = m.receiveShadow = true; return m; }
// 一排一排針目的起伏：照 uv 的 v 方向，每排中間鼓起、排與排之間凹下
function rowRidges(geo, rows, amp) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const f = (uv.getY(i) * rows) % 1, off = amp * (0.5 - 0.5 * Math.cos(f * Math.PI * 2)) - amp * 0.5;
    p.setXYZ(i, p.getX(i) + n.getX(i) * off, p.getY(i) + n.getY(i) * off, p.getZ(i) + n.getZ(i) * off);
  }
}
// 毛絨：同一個形狀往外罩三層半透明細毛
function addFuzz(mesh, color, r) {
  if (!FUZZ) return mesh;
  const c = new THREE.Color(color).lerp(WHITE, 0.35);
  for (let k = 1; k <= 3; k++) {
    const m = new THREE.Mesh(mesh.geometry, new THREE.MeshStandardMaterial({
      color: c, roughness: 1, transparent: true, depthWrite: false,
      alphaMap: rep(TEX.fuzz, Math.max(2, Math.round(r * 9)), Math.max(2, Math.round(r * 6))), opacity: 0.55 / k,
    }));
    m.scale.setScalar(1 + (0.0055 * k) / Math.max(0.12, r));
    mesh.add(m);
  }
  return mesh;
}
const cols4 = (circ, st = ST) => 4 * Math.max(2, Math.round(circ / st / 4));   // 一圈幾針（4 的倍數才接得起來）
function ball(r, color, x, y, z, parent, sc) {
  const st = r < 0.22 ? ST * 0.5 : ST;   // 小零件（小鳥、花蕊）用細一點的線，才不會一顆針就佔一大塊
  const cols = cols4(2 * Math.PI * r, st), rows = Math.max(4, Math.round((Math.PI * r) / (st * 0.85)));
  const geo = new THREE.SphereGeometry(r, cols * 2, rows * 3);
  rowRidges(geo, rows, st * 0.16);
  const m = shadowy(new THREE.Mesh(geo, yarnMat(color, cols / N, rows / N)));
  m.position.set(x, y, z);
  if (sc) m.scale.set(...sc);
  addFuzz(m, color, r);
  parent?.add(m);
  return m;
}
function tubeYarn(r0, r1, h, color, parent, bend = 0) {
  const cols = cols4(Math.PI * (r0 + r1)), rows = Math.max(3, Math.round(h / (ST * 0.85)));
  const geo = new THREE.CylinderGeometry(r1, r0, h, cols * 2, rows * 3, true);
  rowRidges(geo, rows, ST * 0.14);
  if (bend) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bend * Math.sin((p.getY(i) + h / 2) * 2.2)); }
  const m = shadowy(new THREE.Mesh(geo, yarnMat(color, cols / N, rows / N)));
  addFuzz(m, color, (r0 + r1) / 2);
  parent?.add(m);
  return m;
}
// 繞著 y 軸轉出來的鉤針圓片（底座、鐘形花）：一圈一圈同心排
function latheYarn(profile, color, parent, o = {}) {
  const pts = [];
  let L = 0;
  for (let i = 1; i < profile.length; i++) L += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
  const rows = Math.max(2, Math.round(L / (ST * 0.85))), steps = rows * 3;
  // 照長度平均取點，排的寬度才會一致
  for (let s = 0; s <= steps; s++) {
    let want = (s / steps) * L, i = 1;
    for (; i < profile.length; i++) { const d = Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]); if (want <= d || i === profile.length - 1) { const t = Math.min(1, want / d); pts.push(new THREE.Vector2(profile[i - 1][0] + (profile[i][0] - profile[i - 1][0]) * t, profile[i - 1][1] + (profile[i][1] - profile[i - 1][1]) * t)); break; } want -= d; }
  }
  const maxR = Math.max(...profile.map((p) => p[0]));
  const cols = cols4(2 * Math.PI * maxR);
  const geo = new THREE.LatheGeometry(pts, cols * 2);
  geo.computeVertexNormals();
  rowRidges(geo, rows, ST * 0.14);
  if (o.scallop) {   // 貝殼針花邊
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z);
      if (rr < maxR * 0.86) continue;
      const a = Math.atan2(z, x), k = 1 + o.scallop * Math.pow(Math.abs(Math.sin(a * o.lobes)), 0.6) * ((rr - maxR * 0.86) / (maxR * 0.14));
      p.setX(i, x * k); p.setZ(i, z * k);
    }
  }
  const m = shadowy(new THREE.Mesh(geo, yarnMat(color, cols / N, rows / N, { side: o.side })));
  if (o.fuzz !== false) addFuzz(m, color, maxR * 0.5);
  parent?.add(m);
  return m;
}
// 一股棉線（氣生根、刺繡、吊環）
function strand(points, radius, color, parent, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const len = curve.getLength();
  const geo = new THREE.TubeGeometry(curve, Math.max(8, Math.round(len * 60)), radius, 8, closed);
  const m = shadowy(new THREE.Mesh(geo, yarnMat(color, Math.max(1, Math.round(len / (radius * 5))), 1, { ply: true, bump: 1.6 })));
  parent?.add(m);
  return m;
}
function stick(obj, c, r, dir, inset = 0.02) {
  const n = dir.clone().normalize();
  obj.position.copy(c).addScaledVector(n, r - inset);
  obj.lookAt(obj.position.clone().add(n));
  return obj;
}
/* ================= 表情：依樹種的年紀和個性 =================
   年紀：青＝大眼睛、亮晶晶、腮紅大、沒有眉毛；中＝一般眼睛、深色眉毛；老＝白眉毛、瞇瞇眼或半闔眼、鬍子、眼鏡。
   個性靠眼睛形狀、眉毛角度和嘴巴來分。造型取自樹的特徵（茄冬是老土地公樹、樟樹早年做樟腦很有學問……）。 */
const FACES = {
  sakura:     { name: "山櫻花", age: "青", trait: "活潑、有點害羞", color: 0xec6f98, eyes: "round", eyeS: 1.15, sparkle: true, mouth: "open", blush: 1.3 },
  willow:     { name: "水柳", age: "青", trait: "溫柔、隨和", color: 0x9cc46a, eyes: "happy", mouth: "smile", blush: 1.1 },
  longan:     { name: "龍眼", age: "中", trait: "勤勞、熱心", color: 0x6a9a48, eyes: "round", brows: { c: 0x3a2a20, tilt: 0.25 }, mouth: "grin", blush: 0.9 },
  flame:      { name: "鳳凰木", age: "青", trait: "熱情、愛熱鬧", color: 0xe0402a, eyes: "wink", sparkle: true, mouth: "open", blush: 1.1, blushC: 0xffb38f },
  bishop:     { name: "茄冬", age: "老", trait: "慈祥、愛照顧人", color: 0x4c8f4a, eyes: "happy", brows: { c: 0xf4f1e8, tilt: -0.6, th: 0.028 }, beard: 0xf4f1e8, mouth: "smile", blush: 0.85 },
  floss:      { name: "美人樹", age: "青", trait: "自信、愛漂亮", color: 0xf29cc4, eyes: "lash", mouth: "smirk", blush: 1.15, blushC: 0xff6f9c },
  goldenrain: { name: "臺灣欒樹", age: "中", trait: "好奇、愛變化", color: 0xe8c840, eyes: "curious", brows: { c: 0x5a3a20, tilt: 0.2, only: -1, lift: 0.05 }, mouth: "o", blush: 0.9 },
  kapok:      { name: "木棉", age: "中", trait: "勇敢、急性子", color: 0xec7a3a, eyes: "round", eyeS: 0.95, brows: { c: 0x3a2a20, tilt: 0.7, th: 0.024 }, mouth: "grin", blush: 0.8, blushC: 0xffb38f },
  camphor:    { name: "樟樹", age: "中老", trait: "冷靜、博學", color: 0x5f9a4c, eyes: "round", eyeS: 0.8, glasses: true, brows: { c: 0xb9b2a6, tilt: 0, th: 0.016 }, mouth: "flat", blush: 0.6 },
  banyan:     { name: "榕樹", age: "老", trait: "可靠、慢條斯理", color: 0x3f7a3f, eyes: "sleepy", brows: { c: 0xf4f1e8, tilt: -0.5, th: 0.032 }, mustache: 0xf4f1e8, mouth: "smile", blush: 0.8 },
};
const INK = 0x2a1f1d;
function yarnFace(g, c, r, dir, s, F) {
  const n = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(V(0, 1, 0), n).normalize();
  const up = new THREE.Vector3().crossVectors(n, side).normalize();
  const at = (dx, dy) => n.clone().multiplyScalar(r).addScaledVector(side, dx * s).addScaledVector(up, dy * s).normalize();
  const P = (dx, dy, lift = 0.012) => c.clone().addScaledVector(at(dx, dy), r + lift);
  // 刺繡線：fn(t) 給臉上的 [x, y]
  const embroider = (fn, rad, col = INK, lift) => { const pts = []; for (let i = 0; i <= 12; i++) { const [x, y] = fn(i / 12); pts.push(P(x, y, lift)); } strand(pts, rad * s, col, g); };
  const em = eyeMat(), EX = 0.21, EY = 0.07, MY = -0.07;
  const lidMat = feltMat(new THREE.Color(F.color).multiplyScalar(0.82));
  const roundEye = (k, size = 1) => {
    const e = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.07 * s * size, 24, 16), em));
    e.scale.set(1, 1, 0.6);
    g.add(stick(e, c, r, at(EX * k, EY), 0));
    if (F.sparkle) {   // 年輕的眼睛：多一顆白色亮點
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.019 * s * size, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      sp.position.copy(P(EX * k - 0.024 * size, EY + 0.028 * size, 0.038 * s * size));
      g.add(sp);
    }
    if (F.eyes === "sleepy") {   // 半闔的眼皮：上半顆蓋一片不織布
      const lid = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.078 * s * size, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidMat));
      lid.scale.set(1, 1, 0.66);
      g.add(stick(lid, c, r, at(EX * k, EY), -0.004));
      lid.rotateX(0.35);   // 往前蓋下來一點，看起來像瞇著
      embroider((t) => [EX * k + (t - 0.5) * 0.16 * size, EY - 0.012 - 0.008 * Math.sin(Math.PI * t)], 0.011, INK, 0.048 * s);
    }
  };
  // 彎彎的眼睛：up＝∩（笑瞇瞇）
  const arcEye = (k, w = 0.065) => embroider((t) => { const x = (t - 0.5) * 2 * w; return [EX * k + x, EY - 0.01 + 0.035 * (1 - (x / w) ** 2)]; }, 0.015);
  ({
    round: () => [-1, 1].forEach((k) => roundEye(k, F.eyeS ?? 1)),
    happy: () => [-1, 1].forEach((k) => arcEye(k)),
    wink: () => { roundEye(-1, 1.1); arcEye(1, 0.06); },
    sleepy: () => [-1, 1].forEach((k) => roundEye(k, 0.95)),
    curious: () => { roundEye(-1, 1.25); roundEye(1, 0.82); },
    lash: () => [-1, 1].forEach((k) => {
      roundEye(k, 1.05);
      for (let i = 0; i < 3; i++) {   // 睫毛：眼睛外上方三根
        const a = 0.5 + i * 0.42, x0 = EX * k + k * Math.cos(a) * 0.075, y0 = EY + Math.sin(a) * 0.07;
        embroider((t) => [x0 + k * Math.cos(a) * 0.05 * t, y0 + Math.sin(a) * 0.05 * t], 0.009);
      }
    }),
  })[F.eyes]();
  // 眉毛：tilt＞0 外側往上（有精神、衝勁）、＜0 外側往下（慈祥）
  if (F.brows) [-1, 1].forEach((k) => {
    if (F.brows.only && F.brows.only !== k) return;
    const B = F.brows, w = 0.07, lift = (B.lift || 0) + (F.glasses ? 0.03 : 0);
    embroider((t) => { const x = (t - 0.5) * 2 * w; return [EX * k + x, EY + 0.15 + lift + 0.018 * (1 - (x / w) ** 2) + B.tilt * (x * k / w) * 0.035]; }, B.th ?? 0.018, B.c);
  });
  // 嘴巴
  const feltDisc = (rad, color, dx, dy, lift, sx = 1, sy = 1, half = true) => {
    const geo = half ? new THREE.CircleGeometry(rad * s, 24, Math.PI, Math.PI) : new THREE.CircleGeometry(rad * s, 24);
    const m = new THREE.Mesh(geo, feltMat(color));
    m.scale.set(sx, sy, 1);
    g.add(stick(m, c, r + lift, at(dx, dy), 0));
    return m;
  };
  ({
    smile: () => embroider((t) => { const x = (t - 0.5) * 0.15; return [x, MY + 0.02 - 0.04 * (1 - (x / 0.075) ** 2)]; }, 0.013),
    open: () => { feltDisc(0.085, 0x4a1018, 0, MY + 0.025, 0.02); feltDisc(0.042, 0xff7f9a, 0, MY - 0.03, 0.024); },
    grin: () => { feltDisc(0.08, 0x4a1018, 0, MY + 0.025, 0.02, 1.45, 0.85); feltDisc(0.05, 0xffffff, 0, MY + 0.025, 0.024, 1.6, 0.28); },
    flat: () => embroider((t) => { const x = (t - 0.5) * 0.1; return [x, MY - 0.01 + 0.006 * (1 - (x / 0.05) ** 2)]; }, 0.013),
    o: () => { feltDisc(0.034, 0x5a1a24, 0, MY - 0.015, 0.009, 1, 1.15, false); const ring = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ring.push(P(Math.cos(a) * 0.04, MY - 0.015 + Math.sin(a) * 0.046)); } strand(ring, 0.011 * s, INK, g, true); },
    smirk: () => embroider((t) => { const x = -0.04 + t * 0.12; return [x, MY + 0.005 - 0.025 * (1 - ((x - 0.02) / 0.06) ** 2) + 0.2 * (x - 0.02)]; }, 0.013),
  })[F.mouth]();
  // 腮紅
  const blush = feltMat(F.blushC ?? 0xff8fae);
  [-1, 1].forEach((k) => {
    const rr = 0.085 * (F.blush ?? 1), bg = new THREE.CylinderGeometry(rr * s, rr * s, 0.014, 28);
    bg.rotateX(Math.PI / 2);
    const b = shadowy(new THREE.Mesh(bg, blush));
    b.scale.set(1, 0.72, 1);
    g.add(stick(b, c, r + 0.012, at(0.37 * k, -0.07), 0));
  });
  // 老樹：白鬍子（一顆顆法式結）／兩撇捲捲的八字鬍；眼鏡
  if (F.beard) {
    [[7, -0.2, 0.24], [5, -0.29, 0.16], [3, -0.37, 0.08]].forEach(([cnt, dy, w]) => {
      for (let i = 0; i < cnt; i++) { const dx = -w + (i / (cnt - 1)) * 2 * w, p = P(dx, dy - 0.04 * (1 - (dx / (w + 0.02)) ** 2), -0.01); ball(0.055 * s, F.beard, p.x, p.y, p.z, g); }
    });
  }
  if (F.mustache) [-1, 1].forEach((k) => embroider((t) => [k * (0.012 + 0.13 * t), MY + 0.045 - 0.04 * Math.sin(Math.PI * t) + 0.05 * t * t], 0.024, F.mustache, 0.02));
  if (F.glasses) {
    const frame = new THREE.MeshPhysicalMaterial({ color: 0x5a3a22, roughness: 0.3, clearcoat: 0.8 });
    [-1, 1].forEach((k) => g.add(stick(shadowy(new THREE.Mesh(new THREE.TorusGeometry(0.088 * s, 0.012 * s, 10, 28), frame)), c, r + 0.045 * s, at(EX * k, EY), 0)));
    embroider((t) => [(t - 0.5) * 0.245, EY + 0.012 * Math.sin(Math.PI * t)], 0.01, 0x5a3a22, 0.045 * s);
  }
}
// 頂端的吊環（鉤針玩偶常見）
function hangLoop(g, top, color) {
  const pts = [];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; pts.push(V(top.x + Math.sin(a) * 0.13, top.y + 0.13 + Math.cos(a) * 0.15, top.z)); }
  strand(pts, 0.018, color, g, true);
}
const TOP = 0.45;
function base(g, grass) {
  // 奶油色鉤針杯墊（底座）＋草地圓片（貝殼針花邊）
  // 輪廓要從下往上、最後收到中心，面才會朝外
  latheYarn([[0.001, 0], [1.3, 0], [1.44, 0.04], [1.5, 0.2], [1.44, 0.33], [1.3, 0.36], [0.001, 0.36]], 0xf2e2c8, g, { fuzz: false });
  latheYarn([[1.34, TOP - 0.08], [1.3, TOP - 0.03], [1.2, TOP], [0.001, TOP]], grass, g, { scallop: 0.05, lobes: 9, fuzz: false });
}
function crown(g, list, colors) {
  return list.map(([x, y, z, r, ci, sy = 1]) => { ball(r, colors[ci % colors.length], x, y, z, g, [1, sy, 1]); return { c: V(x, y, z), r, sy }; });
}


function makeRenderer(canvas, keep = false) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: keep });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}
function disposeModel(model) {
  model.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.normalMap?.dispose(); o.material.alphaMap?.dispose(); o.material.dispose(); } });
}
function makeStage(r) {
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  scene.add(new THREE.HemisphereLight(0xfff4ec, 0xc7b3d6, 0.9));
  const key = new THREE.DirectionalLight(0xfff0de, 2.4);
  key.position.set(3.5, 5.5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.5, bottom: -2.5, right: 2.5, top: 2.5, near: 1, far: 15 });
  key.shadow.radius = 4; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6); fill.position.set(-4, 2, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(-2, 4, -5); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 2.6, 9.2);
  camera.lookAt(0, 1.82, 0);
  return { scene, camera };
}


const SKIN = 0xffcfae;
/* ---------- 身體比例（2026-12-08 使用者要「更擬人、不要底座」） ----------
   原稿的身體很短（頭和身體一樣高）。這裡把脖子以下往上拉長 KY 倍、加寬 KW 倍，頭大小不變，
   看起來就是頭小一點、手腳長一點的娃娃。原稿寫的高度（0.45～1.72）一律經過 Y() 換算。 */
const KY = 1.38, KW = 1.1;
const Y = (y) => TOP + (y - TOP) * KY;
const sc = (P) => P.map(([r, y]) => [r * KW, Y(y)]);
/* ---------- 身體輪廓（從下往上、最後收到中心，面才會朝外） ---------- */
const TUNIC = sc([[0.001, 0.84], [0.33, 0.84], [0.36, 0.98], [0.33, 1.28], [0.27, 1.52], [0.16, 1.7], [0.001, 1.72]]);
const DRESS = sc([[0.001, 0.66], [0.56, 0.66], [0.5, 0.82], [0.38, 1.08], [0.3, 1.38], [0.26, 1.56], [0.15, 1.7], [0.001, 1.72]]);
const ROBE = sc([[0.001, 0.47], [0.44, 0.47], [0.42, 0.62], [0.36, 1.0], [0.31, 1.35], [0.26, 1.56], [0.15, 1.7], [0.001, 1.72]]);
const BOTTLE = sc([[0.001, 0.66], [0.4, 0.66], [0.48, 0.9], [0.49, 1.1], [0.38, 1.36], [0.24, 1.58], [0.14, 1.7], [0.001, 1.72]]);
// 沒有底座：地上只留一片淡淡的影子
function groundShadow(g) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), new THREE.ShadowMaterial({ opacity: 0.22 }));
  m.rotation.x = -Math.PI / 2; m.position.y = TOP; m.receiveShadow = true;
  g.add(m);
}
function profR(prof, y) {
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
    if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y1 !== y0) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return 0.3;
}

/* ---------- 共用身體 ---------- */
function arm(g, k, spread, fwd, sleeve, skin) {
  const piv = new THREE.Group();
  piv.position.set(k * 0.3, Y(1.6), 0);
  piv.rotation.set(-fwd, 0, k * spread);
  g.add(piv);
  tubeYarn(0.075, 0.1, 0.6, sleeve, piv).position.y = -0.3;
  ball(0.115, skin, 0, -0.66, 0, piv, [1, 1.1, 0.85]);          // 手掌
  ball(0.05, skin, -k * 0.075, -0.62, 0.06, piv);               // 大拇指
  const a = new THREE.Object3D(); a.position.set(0, -0.72, 0); piv.add(a);
  return a;
}
function figure(o) {
  const g = new THREE.Group(), skin = o.skin ?? SKIN;
  groundShadow(g);
  const legTop = Y(0.93), legH = legTop - (TOP + 0.08);
  [-1, 1].forEach((k) => {
    tubeYarn(0.105, 0.12, legH, o.legs, g).position.set(k * 0.16, TOP + 0.08 + legH / 2, 0);
    ball(0.16, o.shoes, k * 0.17, TOP + 0.09, (o.feetZ ?? 0.04) + 0.05, g, [1, 0.6, 1.45]);
  });
  for (const [prof, col, scal] of o.bodies) latheYarn(prof, col, g, scal ? { scallop: 0.06, lobes: 11 } : {});
  const R = 0.68, head = V(0, Y(1.72) + R * 0.84, 0);
  ball(R, skin, head.x, head.y, head.z, g);
  yarnFace(g, head, R, V(0, -0.1, 1), 1.3, { ...o.F, color: skin });
  // 耳朵、鼻子：比較像人
  const skinD = new THREE.Color(skin).multiplyScalar(0.9).getHex();
  [-1, 1].forEach((k) => ball(0.13, skin, head.x + k * R * 0.96, head.y - 0.08, head.z + 0.03, g, [0.5, 1, 0.8]));
  const nose = head.clone().addScaledVector(V(0, -0.13, 1).normalize(), R + 0.01);
  ball(0.055, skinD, nose.x, nose.y, nose.z, g, [1.1, 0.9, 0.8]);
  const hands = [-1, 1].map((k, i) => arm(g, k, ...(o.arms?.[i] ?? [0.3, 0.1]), o.sleeve, skin));
  g.updateMatrixWorld(true);
  const hp = hands.map((a) => a.getWorldPosition(V(0, 0, 0)));
  return { g, head, R, hp };
}
// 頭髮：在頭的外圍排一圈圈鉤針球，避開臉
function hairCap(g, c, R, cols, o = {}) {
  const n = o.n ?? 84, size = o.size ?? 0.36, dist = o.dist ?? 0.8, out = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2, rad = Math.sqrt(1 - y * y), th = i * 2.39996;
    const d = V(Math.cos(th) * rad, y, Math.sin(th) * rad);
    if (d.y < (o.minY ?? -0.1) || d.y > (o.maxY ?? 2)) continue;
    if (d.z > (o.faceZ ?? 0.15) && d.y < (o.bangY ?? 0.55)) continue;
    const p = c.clone().addScaledVector(d, R * dist);
    ball(R * size * (0.9 + 0.02 * ((i * 37) % 10)), cols[i % cols.length], p.x, p.y, p.z, g);
    out.push({ p, d });
  }
  return out;
}

/* ---------- 小零件 ---------- */
const leafGeo = new THREE.SphereGeometry(1, 18, 10);
function leaf(parent, at, dir, len, wid, color) {
  const m = shadowy(new THREE.Mesh(leafGeo, feltMat(color)));
  const d = dir.clone().normalize();
  m.scale.set(wid, len, 0.028);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d);
  m.position.copy(at).addScaledVector(d, len * 0.95);
  parent.add(m);
  return m;
}
function flower5(parent, pos, normal, rad, petal, center) {
  const fg = new THREE.Group(), pm = feltMat(petal);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, p = shadowy(new THREE.Mesh(leafGeo, pm));
    p.scale.set(rad * 0.5, rad * 0.6, rad * 0.14);
    p.position.set(Math.cos(a) * rad * 0.58, Math.sin(a) * rad * 0.58, 0);
    p.rotation.z = a - Math.PI / 2;
    fg.add(p);
  }
  ball(rad * 0.3, center, 0, 0, rad * 0.08, fg);
  for (let i = 0; i < 6; i++) {   // 花蕊
    const a = (i / 6) * Math.PI * 2;
    strand([V(0, 0, rad * 0.05), V(Math.cos(a) * rad * 0.22, Math.sin(a) * rad * 0.22, rad * 0.3)], rad * 0.025, center, fg);
  }
  fg.position.copy(pos);
  fg.lookAt(pos.clone().add(normal));
  parent.add(fg);
  return fg;
}
function bell(parent, pos, s = 1) {
  const o = new THREE.Group();
  strand([V(0, 0, 0), V(0.01, -0.06, 0), V(0, -0.12, 0)], 0.012, 0x7a3b2a, o);
  const b = new THREE.Group();
  latheYarn([[0.001, 0], [0.05, -0.005], [0.075, -0.05], [0.085, -0.13], [0.115, -0.2]], 0xd6336c, b, { side: THREE.DoubleSide, fuzz: false });
  ball(0.03, 0xffe08a, 0, -0.2, 0, b);
  b.position.y = -0.12; o.add(b);
  o.position.copy(pos); o.scale.setScalar(s);
  parent.add(o);
  return o;
}
function spike(parent, at, dir, len, rad, col) {
  const d = dir.clone().normalize(), m = ball(rad, col, 0, 0, 0, parent, [1, len / rad, 1]);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d);
  m.position.copy(at).addScaledVector(d, len * 0.55);
  return m;
}
function thorns(g, prof, n, col, y0, y1, seed) {
  const r = rng(seed), mat = feltMat(col), geo = new THREE.ConeGeometry(0.035, 0.1, 8);
  for (let i = 0; i < n; i++) {
    const y = Y(y0 + r() * (y1 - y0)), a = r() * Math.PI * 2, rr = profR(prof, y);   // y0、y1 是原稿高度
    const d = V(Math.sin(a), 0.15, Math.cos(a)).normalize();
    const t = shadowy(new THREE.Mesh(geo, mat));
    t.quaternion.setFromUnitVectors(V(0, 1, 0), d);
    t.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr).addScaledVector(d, 0.04);
    g.add(t);
  }
}
function ringOf(g, y, rad, n, r, col, dip = 0) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ball(r, col, Math.sin(a) * rad, y - dip * Math.max(0, Math.cos(a)), Math.cos(a) * rad, g);
  }
}
function scarf(g, y, rad, col) {
  const pts = [];
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; pts.push(V(Math.sin(a) * rad, y - 0.03 * Math.cos(a), Math.cos(a) * rad)); }
  strand(pts, 0.06, col, g, true);
}
function makeBird() {
  const bird = new THREE.Group(), olive = 0x93b82a, wing = 0x5e7d1e;
  ball(0.15, olive, 0, 0, 0, bird, [0.95, 0.85, 1.2]);
  ball(0.12, 0xf6eed0, 0, -0.045, 0.05, bird, [0.8, 0.7, 1.0]);
  ball(0.065, 0xf2cf2e, 0, 0.065, 0.15, bird, [1.15, 0.85, 0.6]);
  ball(0.115, olive, 0, 0.14, 0.11, bird);
  [-1, 1].forEach((k) => { const w = ball(0.09, wing, k * 0.125, 0.01, -0.03, bird, [0.38, 0.75, 1.25]); w.rotation.y = k * 0.25; });
  ball(0.07, wing, 0, 0.04, -0.22, bird, [0.75, 0.3, 1.6]).rotation.x = -0.35;
  const ringM = feltMat(0xffffff), em = eyeMat();
  [-1, 1].forEach((k) => {
    const t = shadowy(new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.016, 10, 20), ringM)); t.position.set(k * 0.075, 0.155, 0.15); t.rotation.y = k * 0.9; bird.add(t);
    const e = shadowy(new THREE.Mesh(new THREE.SphereGeometry(0.023, 14, 10), em)); e.position.set(k * 0.081, 0.155, 0.156); bird.add(e);
  });
  const beak = shadowy(new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 10), feltMat(0x3a2d28))); beak.position.set(0, 0.125, 0.24); beak.rotation.x = Math.PI / 2; bird.add(beak);
  return bird;
}
// 臺灣欒樹的蒴果：三片紙質果皮像小燈籠
function lantern(parent, pos, col, s = 1) {
  const o = new THREE.Group();
  strand([V(0, 0, 0), V(0, -0.06, 0)], 0.01, 0x7a5a3a, o);
  const c = new THREE.Group();
  latheYarn([[0.001, -0.26], [0.06, -0.22], [0.105, -0.13], [0.09, -0.05], [0.04, -0.01], [0.001, 0]], col, c, { scallop: 0.22, lobes: 3, fuzz: false });
  c.position.y = -0.05; o.add(c);
  o.position.copy(pos); o.scale.setScalar(s);
  parent.add(o);
  return o;
}

/* ================= 10 棵主角樹 ================= */
const FIGS = [
  {
    key: "sakura", name: "山櫻花", age: "青", trait: "活潑、有點害羞",
    feats: [["頭髮", "四種桃紅的鉤針球，像開滿花的樹冠，頭上別著五瓣小櫻花"], ["耳環", "朝下垂的鐘形花＋黃色花蕊（山櫻花的花是往下開的）"], ["衣服", "桃紅貝殼針花邊裙，褲襪是樹皮的紅褐色"], ["手上", "綠繡眼停在手上：春天會來吸花蜜"], ["地上", "掉了一地的花瓣"]],
    build() {
      const f = figure({ F: FACES.sakura, legs: 0x9a6646, shoes: 0x7a3b2a, bodies: [[DRESS, 0xf386a9, true]], sleeve: 0xf59bb7, arms: [[0.75, 0.9], [0.3, 0.05]] });
      const { g, head, R, hp } = f;
      const hair = hairCap(g, head, R, [0xec6f98, 0xf386a9, 0xe05e8a, 0xf59bb7], { minY: -0.3 });
      hair.filter((h, i) => h.d.y > 0.2 && h.d.z > -0.3 && i % 2 === 0).forEach(({ p, d }) => flower5(g, p.clone().addScaledVector(d, 0.2), d, 0.11, 0xfbc6d8, 0xffe08a));
      [-1, 1].forEach((k) => bell(g, head.clone().add(V(k * 0.66, -0.22, 0.06)), 1.2));
      const bird = makeBird();
      bird.position.copy(hp[0]).add(V(0, 0.2, 0)); bird.rotation.y = 0.5; bird.scale.setScalar(0.9);
      g.add(bird);
      return g;
    },
  },
  {
    key: "willow", name: "水柳", age: "青", trait: "溫柔、隨和",
    feats: [["頭髮", "又長又軟、一條條垂下來的淡綠棉線，像水邊的柳枝"], ["衣服", "水藍色長裙"], ["手上", "捧著一顆小水滴：水柳喜歡長在水邊"], ["地上", "旁邊一小片水池"]],
    build() {
      const f = figure({ F: FACES.willow, legs: 0x8f7d63, shoes: 0x5f8f9a, bodies: [[DRESS, 0x9fd4d8, true]], sleeve: 0x9fd4d8, arms: [[0.2, 1.0], [0.2, 1.0]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0x9cc46a, 0x86b45a, 0xb2d27a], { minY: 0.05 });
      const r = rng(4);
      for (let i = 0; i < 22; i++) {
        const phi = Math.PI * 0.32 + (i / 21) * Math.PI * 1.36, d = V(Math.sin(phi), 0.55, Math.cos(phi)).normalize();
        const s = head.clone().addScaledVector(d, R * 0.98), endY = 1.05 + r() * 0.45, out = 0.18 + r() * 0.1;
        const pts = [];
        for (let t = 0; t <= 6; t++) {
          const u = t / 6;
          pts.push(V(s.x + Math.sin(phi) * out * Math.sin(u * 2.2) + Math.sin(u * 6 + i) * 0.03, s.y + (endY - s.y) * u, s.z + Math.cos(phi) * out * Math.sin(u * 2.2)));
        }
        strand(pts, 0.026, i % 2 ? 0x9cc46a : 0x86b45a, g);
        leaf(g, pts[6], V(0, -1, 0), 0.07, 0.025, 0xb2d27a);
      }
      const mid = hp[0].clone().add(hp[1]).multiplyScalar(0.5).add(V(0, 0.2, 0.12));
      const drop = latheYarn([[0.001, -0.13], [0.09, -0.11], [0.13, -0.03], [0.11, 0.06], [0.06, 0.15], [0.001, 0.24]], 0x2f8fd8, g);
      drop.position.copy(mid); drop.scale.setScalar(1.3);
      return g;
    },
  },
  {
    key: "longan", name: "龍眼", age: "中", trait: "勤勞、熱心",
    feats: [["頭髮", "深綠色、短短一層，像龍眼茂密的樹冠"], ["衣服", "綠上衣＋農夫圍裙（龍眼是果樹，夏天要採收）"], ["手上", "雙手捧著一大串褐色的龍眼"]],
    build() {
      const f = figure({ F: FACES.longan, skin: 0xf5bf94, legs: 0x6d5038, shoes: 0x4a3424, bodies: [[TUNIC, 0x6a9a48]], sleeve: 0x6a9a48, arms: [[0.12, 0.95], [0.12, 0.95]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0x3f6e32, 0x4d7d3a, 0x5a8a40], { minY: 0.0 });
      const apron = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.355 * KW, 0.385 * KW, 0.55 * KY, 24, 1, true, -0.85, 1.7), feltMat(0xd9b27c)));
      apron.material.side = THREE.DoubleSide; apron.position.y = Y(1.1); g.add(apron);
      const mid = hp[0].clone().add(hp[1]).multiplyScalar(0.5).add(V(0, 0.18, 0.06));
      strand([mid.clone().add(V(0, 0.18, 0)), mid.clone().add(V(0.03, 0.08, 0)), mid], 0.016, 0x5a4a2a, g);
      leaf(g, mid.clone().add(V(0, 0.16, 0)), V(0.8, 0.5, 0.2), 0.14, 0.06, 0x4d7d3a);
      leaf(g, mid.clone().add(V(0, 0.16, 0)), V(-0.7, 0.6, 0.1), 0.12, 0.05, 0x5a8a40);
      const r = rng(8);
      for (let i = 0; i < 16; i++) {
        const lay = Math.floor(i / 5), a = r() * Math.PI * 2, rr = 0.13 - lay * 0.035;
        ball(0.068, i % 3 ? 0xb8894e : 0xa77a42, mid.x + Math.cos(a) * rr, mid.y - lay * 0.08, mid.z + Math.sin(a) * rr, g);
      }
      return g;
    },
  },
  {
    key: "flame", name: "鳳凰木", age: "青", trait: "熱情、愛熱鬧",
    feats: [["頭髮", "紅橘色像火燒的尖尖頭髮，旁邊翹出兩片羽毛狀的複葉"], ["帽子", "畢業帽：鳳凰花開正好是畢業季"], ["衣服", "綠上衣＋紅圍巾"], ["手上", "高高舉著一根又長又扁的褐色豆莢"]],
    build() {
      const f = figure({ F: FACES.flame, legs: 0x6b4a32, shoes: 0x3a2a20, bodies: [[TUNIC, 0x5aa24a]], sleeve: 0x5aa24a, arms: [[0.35, 0.1], [1.9, 0.35]] });
      const { g, head, R, hp } = f;
      const reds = [0xe0402a, 0xf0662f, 0xd93a24, 0xffa23a];
      hairCap(g, head, R, reds, { minY: -0.05 });
      [[-0.9, 0.35, -0.2], [0.9, 0.35, -0.2], [-0.75, 0.2, 0.35], [0.75, 0.2, 0.35], [-0.5, 0.1, -0.85], [0.5, 0.1, -0.85], [0, 0.1, -1]].forEach(([x, y, z], i) => {
        const d = V(x, y, z).normalize();
        spike(g, head.clone().addScaledVector(d, R * 0.85), d.clone().add(V(0, 1.1, 0)), 0.3, 0.1, reds[i % 4]);
      });
      const top = head.clone().add(V(0, R * 0.92, -0.02)), navy = feltMat(0x26305a);
      const cap = shadowy(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.2, 28), navy)); cap.position.copy(top); g.add(cap);
      const board = shadowy(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 1.0), navy)); board.position.copy(top).add(V(0, 0.12, 0)); board.rotation.set(0.12, 0.785, 0); g.add(board);
      const tc = top.clone().add(V(0, 0.16, 0));
      ball(0.04, 0xffd23f, tc.x, tc.y, tc.z, g);
      strand([tc, tc.clone().add(V(0.3, -0.02, 0.32)), tc.clone().add(V(0.42, -0.18, 0.42)), tc.clone().add(V(0.43, -0.36, 0.43))], 0.016, 0xffd23f, g);
      spike(g, tc.clone().add(V(0.43, -0.36, 0.43)), V(0, -1, 0), 0.12, 0.045, 0xffd23f);
      [-1, 1].forEach((k) => {
        const s = head.clone().add(V(k * 0.6, 0.15, -0.25)), d = V(k * 0.9, 0.35, -0.3).normalize(), e = s.clone().addScaledVector(d, 0.55);
        strand([s, s.clone().lerp(e, 0.5).add(V(0, 0.04, 0)), e], 0.012, 0x5a7a2a, g);
        const side = new THREE.Vector3().crossVectors(d, V(0, 0, 1)).normalize();
        for (let i = 1; i <= 9; i++) {
          const t = i / 10, p = s.clone().lerp(e, t);
          [-1, 1].forEach((j) => leaf(g, p, side.clone().multiplyScalar(j).addScaledVector(d, 0.6), 0.05 * (1.1 - t * 0.5), 0.02, 0x6fb552));
        }
      });
      scarf(g, Y(1.68), 0.24, 0xe0402a);
      const pod = tubeYarn(0.06, 0.05, 1.0, 0x5a3a24, g);
      pod.scale.set(1.4, 1, 0.45); pod.position.copy(hp[1]).add(V(0.05, 0.38, 0)); pod.rotation.z = -0.15;
      return g;
    },
  },
  {
    key: "bishop", name: "茄冬", age: "老", trait: "慈祥、愛照顧人",
    feats: [["帽子", "三片大葉子的葉冠：茄冬是一個葉柄長三片小葉（三出複葉）"], ["頭髮", "白頭髮、白眉毛、白鬍子，頭頂禿禿的"], ["衣服", "紅褐色長袍，是茄冬樹皮的顏色；綠腰帶"], ["配件", "褐色小果實串成的項鍊"], ["手上", "捧著一盆小樹苗：老茄冬常是村子裡的土地公樹，照顧大家"]],
    build() {
      const f = figure({ F: FACES.bishop, skin: 0xffd3b4, legs: 0x6b4a32, shoes: 0x3a2a20, feetZ: 0.3, bodies: [[ROBE, 0x8e4b35]], sleeve: 0x8e4b35, arms: [[0.12, 1.0], [0.12, 1.0]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0xf4f1e8, 0xe8e4da], { minY: -0.15, maxY: 0.55, size: 0.3 });
      const top = head.clone().add(V(0, R * 0.96, 0));
      strand([top.clone().add(V(0, -0.05, 0)), top.clone().add(V(0.02, 0.08, 0)), top.clone().add(V(-0.02, 0.16, 0))], 0.025, 0x5a7a2a, g);
      [0, 2.09, 4.19].forEach((a) => leaf(g, top.clone().add(V(0, 0.12, 0)), V(Math.sin(a + 0.5), 0.75, Math.cos(a + 0.5)), 0.34, 0.17, 0x4c8f4a));
      const sash = Y(1.12), sr = profR(ROBE, sash);
      scarf(g, sash, sr + 0.01, 0x5c9a4a);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        ball(0.04, 0x7a4a2e, Math.sin(a) * 0.25, Y(1.66) - 0.14 * Math.max(0, Math.cos(a)) ** 2, Math.cos(a) * 0.25 + 0.04 * Math.max(0, Math.cos(a)), g);
      }
      const mid = hp[0].clone().add(hp[1]).multiplyScalar(0.5).add(V(0, -0.02, 0.06));
      const pot = latheYarn([[0.001, 0], [0.09, 0], [0.12, 0.15], [0.14, 0.17], [0.13, 0.2], [0.001, 0.19]], 0xc0703f, g, { fuzz: false });
      pot.position.copy(mid);
      ball(0.11, 0x5a3e2a, mid.x, mid.y + 0.18, mid.z, g, [1, 0.25, 1]);
      const sp = mid.clone().add(V(0, 0.19, 0));
      strand([sp, sp.clone().add(V(0.01, 0.1, 0)), sp.clone().add(V(-0.01, 0.2, 0))], 0.014, 0x5a8a3a, g);
      [-1, 1].forEach((k) => leaf(g, sp.clone().add(V(0, 0.19, 0)), V(k, 0.6, 0.2), 0.08, 0.04, 0x6fb552));
      return g;
    },
  },
  {
    key: "floss", name: "美人樹", age: "青", trait: "自信、愛漂亮",
    feats: [["身體", "肚子圓鼓鼓的綠色瓶子裙：美人樹的樹幹中間會膨大，像酒瓶"], ["衣服", "裙子上一顆顆深綠色的刺（樹幹上的瘤刺）"], ["頭髮", "粉紅長髮＋包包頭，側邊一朵大大的粉紅花、淺色花心"], ["手上", "舉著小鏡子照：愛漂亮"]],
    build() {
      const f = figure({ F: FACES.floss, legs: 0x7a9e5e, shoes: 0xe05e8a, bodies: [[BOTTLE, 0x7fb069]], sleeve: 0xf7b3d2, arms: [[0.55, 1.25], [0.5, -0.1]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0xf29cc4, 0xf7b3d2, 0xe882b2], { minY: -0.45 });
      ball(0.25, 0xf29cc4, head.x, head.y + R * 0.98, head.z - 0.12, g);
      const fp = head.clone().add(V(0.52, 0.36, 0.3));
      flower5(g, fp, V(0.75, 0.35, 0.55), 0.26, 0xf06aa8, 0xfff0c0);
      thorns(g, BOTTLE, 16, 0x4e7a3c, 0.75, 1.4, 6);
      const m = new THREE.Group(), hpL = hp[0];
      strand([V(0, -0.2, 0), V(0, -0.02, 0)], 0.025, 0xe05e8a, m);
      const fr = shadowy(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 10, 28), feltMat(0xf06aa8))); fr.position.y = 0.11; m.add(fr);
      const back = shadowy(new THREE.Mesh(new THREE.CircleGeometry(0.12, 28), feltMat(0xf7b3d2))); back.position.set(0, 0.11, -0.005); back.rotation.y = Math.PI; m.add(back);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 28), new THREE.MeshPhysicalMaterial({ color: 0xdfe8ef, metalness: 1, roughness: 0.08, envMapIntensity: 1.6 }));
      glass.position.set(0, 0.11, 0.003); m.add(glass);
      m.position.copy(hpL).add(V(0, 0.06, 0));
      m.scale.setScalar(1.3);
      m.lookAt(m.position.clone().add(V(0.55, 0.1, 1)));
      g.add(m);
      return g;
    },
  },
  {
    key: "goldenrain", name: "臺灣欒樹", age: "中", trait: "好奇、愛變化",
    feats: [["頭髮", "黃色頭髮上一簇簇小黃花（秋天開花）"], ["髮飾", "垂著粉紅、紅色、褐色的三瓣小燈籠：蒴果會從紅轉褐"], ["衣服", "三層蛋糕裙：黃、粉紅、褐，一棵樹有好幾種顏色，又叫「四色樹」"], ["手上", "提著一個蒴果燈籠，一邊眉毛挑高、好奇地看"]],
    build() {
      const T1 = sc([[0.001, 1.3], [0.36, 1.3], [0.33, 1.42], [0.28, 1.55], [0.16, 1.7], [0.001, 1.72]]);
      const T2 = sc([[0.001, 1.0], [0.47, 1.0], [0.42, 1.12], [0.36, 1.32], [0.001, 1.33]]);
      const T3 = sc([[0.001, 0.66], [0.57, 0.66], [0.52, 0.78], [0.45, 1.02], [0.001, 1.03]]);
      const f = figure({ F: FACES.goldenrain, legs: 0x6b4a32, shoes: 0xb8603a, bodies: [[T1, 0xe8c840], [T2, 0xe8806a, true], [T3, 0xb08458, true]], sleeve: 0xe8c840, arms: [[0.55, 0.75], [0.35, 0.1]] });
      const { g, head, R, hp } = f;
      const hair = hairCap(g, head, R, [0xf5d63a, 0xf0c92a, 0xffe25a], { minY: -0.12 });
      const r = rng(12);
      hair.filter(({ d }) => d.y > 0.35).forEach(({ p, d }) => {
        for (let i = 0; i < 4; i++) { const q = p.clone().addScaledVector(d, 0.22).add(V((r() - 0.5) * 0.14, (r() - 0.5) * 0.06, (r() - 0.5) * 0.14)); ball(0.045, 0xffe14a, q.x, q.y, q.z, g); }
      });
      const cols = [0xe2606a, 0xd94f5c, 0xb08458, 0xf08a8a, 0xe2606a];
      [[-0.62, -0.05, 0.05], [0.62, -0.05, 0.05], [-0.45, 0.0, -0.45], [0.45, 0.0, -0.45], [0, 0.05, -0.62]].forEach(([x, y, z], i) => lantern(g, head.clone().add(V(x, y, z)), cols[i], 1.1));
      const s0 = hp[0].clone(), s1 = s0.clone().add(V(-0.18, 0.4, 0.1));
      strand([s0, s0.clone().lerp(s1, 0.5).add(V(-0.04, 0, 0)), s1], 0.018, 0x7a5a3a, g);
      strand([s1, s1.clone().add(V(-0.08, -0.03, 0))], 0.012, 0x7a5a3a, g);
      lantern(g, s1.clone().add(V(-0.08, -0.03, 0)), 0xe2606a, 1.7);
      return g;
    },
  },
  {
    key: "kapok", name: "木棉", age: "中", trait: "勇敢、急性子",
    feats: [["頭髮", "光禿禿的褐色樹枝頭（木棉先開花、後長葉），頭頂一朵大大的橘紅五瓣花"], ["衣服", "灰褐樹皮背心，上面有一顆顆刺（木棉樹幹有瘤刺），袖子是花的橘紅色"], ["手上", "一手握拳往上舉（英雄樹），一手抓著一團白棉絮：果實裂開會飄出棉花"]],
    build() {
      const f = figure({ F: FACES.kapok, skin: 0xf5bf94, legs: 0x6b5a48, shoes: 0x3a2a20, bodies: [[TUNIC, 0x9b8b7a]], sleeve: 0xec7a3a, arms: [[0.4, 0.85], [2.3, 0.2]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0x7a5a40, 0x6a4c34, 0x86664a], { minY: 0.0, size: 0.3 });
      [[-0.35, 0.6, -0.3], [0.4, 0.55, -0.35], [-0.6, 0.35, 0.1], [0.62, 0.3, 0.05]].forEach(([x, y, z]) => {
        const s = head.clone().add(V(x, y, z)), e = s.clone().add(V(x * 0.4, 0.3, z * 0.3));
        strand([s, s.clone().lerp(e, 0.5).add(V(0.03, 0, 0)), e], 0.03, 0x6a4c34, g);
        strand([s.clone().lerp(e, 0.6), s.clone().lerp(e, 0.6).add(V(x > 0 ? 0.1 : -0.1, 0.1, 0))], 0.018, 0x6a4c34, g);
      });
      flower5(g, head.clone().add(V(0.12, R * 0.92, 0.25)), V(0.2, 1, 1.1), 0.4, 0xe8502a, 0xffc94a);
      thorns(g, TUNIC, 12, 0xd8cbb5, 0.95, 1.45, 3);
      const c = hp[0].clone().add(V(0, 0.1, 0.05));
      [[0, 0, 0, 0.13], [0.1, 0.05, 0.03, 0.1], [-0.09, 0.06, 0.02, 0.1], [0.02, 0.13, -0.02, 0.09]].forEach(([x, y, z, rr]) => ball(rr, 0xfdfbf5, c.x + x, c.y + y, c.z + z, g));
      return g;
    },
  },
  {
    key: "camphor", name: "樟樹", age: "中老", trait: "冷靜、博學",
    feats: [["頭髮", "亮綠色的頭髮（樟樹葉子油亮），兩鬢灰白"], ["臉", "戴眼鏡、表情平靜"], ["衣服", "綠色長袍、米白領子，像老學者"], ["手上", "捧著一本打開的書：早年臺灣的樟腦很有名，樟樹是很有學問的老師"]],
    build() {
      const f = figure({ F: FACES.camphor, skin: 0xffd0ae, legs: 0x4a3a2a, shoes: 0x2f2620, feetZ: 0.3, bodies: [[ROBE, 0x4f8a42]], sleeve: 0x4f8a42, arms: [[0.14, 1.05], [0.14, 1.05]] });
      const { g, head, R, hp } = f;
      hairCap(g, head, R, [0x5f9a4c, 0x6fae58, 0x4e8a3e], { minY: 0.05 });
      [-1, 1].forEach((k) => { ball(0.17, 0xc9c2b6, head.x + k * 0.6, head.y + 0.02, head.z - 0.05, g); ball(0.14, 0xb9b2a6, head.x + k * 0.52, head.y - 0.15, head.z - 0.2, g); });
      scarf(g, Y(1.66), 0.22, 0xf2e8d2);
      const book = new THREE.Group(), cover = feltMat(0x8a3a2a), page = feltMat(0xf8f0dc);
      [-1, 1].forEach((k) => {
        const half = new THREE.Group();
        const cv = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.02), cover)); cv.position.x = k * 0.13; half.add(cv);
        const pg = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.31, 0.03), page)); pg.position.set(k * 0.125, 0, 0.022); half.add(pg);
        half.rotation.y = -k * 0.32;
        book.add(half);
      });
      book.position.copy(hp[0].clone().add(hp[1]).multiplyScalar(0.5)).add(V(0, 0.1, 0.1));
      book.rotation.x = -0.75;
      g.add(book);
      return g;
    },
  },
  {
    key: "banyan", name: "榕樹", age: "老", trait: "可靠、慢條斯理",
    feats: [["頭髮", "大大一頂蓬蓬的深綠樹冠帽，上面有橘色的小榕果"], ["鬍子", "白色八字鬍、半闔的眼睛"], ["髮尾", "帽沿垂下一條條氣生根（榕樹的鬍鬚）"], ["手上", "拄著一根氣生根長成的支柱根當拐杖"], ["衣服", "樹幹色長袍"]],
    build() {
      const f = figure({ F: FACES.banyan, skin: 0xf9c9a2, legs: 0x6b4a32, shoes: 0x3a2a20, feetZ: 0.3, bodies: [[ROBE, 0x8a6a4a]], sleeve: 0x8a6a4a, arms: [[0.3, 0.1], [0.42, 0.25]] });
      const { g, head, R, hp } = f;
      const greens = [0x4a8a46, 0x5a9a4e, 0x3f7a3f, 0x66a356];
      const cap = hairCap(g, head, R, greens, { minY: 0.12, size: 0.42, dist: 0.86 });
      const brim = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, front = Math.max(0, Math.cos(a));
        const p = head.clone().add(V(Math.sin(a) * 0.8, 0.3 + 0.24 * front, Math.cos(a) * 0.8));
        ball(0.22, greens[i % 4], p.x, p.y, p.z, g, [1, 0.75, 1]);
        brim.push({ p, a, front });
      }
      const r = rng(9);
      cap.concat(brim.map(({ p }) => ({ p, d: p.clone().sub(head).normalize() }))).forEach(({ p, d }, i) => {
        if (i % 2) return;
        const q = p.clone().addScaledVector(d, 0.2).add(V((r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.1));
        ball(0.04, 0xe8743a, q.x, q.y, q.z, g);
      });
      brim.forEach(({ p, a, front }, i) => {
        if (front > 0.55) return;
        const s = p.clone().add(V(0, -0.12, 0)), endY = 1.15 + r() * 0.5, sway = 0.04 + r() * 0.04, pts = [];
        for (let t = 0; t <= 6; t++) { const u = t / 6; pts.push(V(s.x + Math.sin(u * 5 + i) * sway * u + Math.sin(a) * 0.06 * u, s.y + (endY - s.y) * u, s.z + Math.cos(u * 4 + i) * sway * u + Math.cos(a) * 0.06 * u)); }
        strand(pts, 0.018, 0xa5835c, g);
      });
      const h = hp[1], top = h.clone().add(V(0, 0.2, 0)), bot = V(h.x + 0.08, TOP, h.z + 0.12), pts = [];
      for (let t = 0; t <= 8; t++) { const u = t / 8; pts.push(top.clone().lerp(bot, u).add(V(Math.sin(u * 9) * 0.025, 0, Math.cos(u * 7) * 0.02))); }
      strand(pts, 0.045, 0xa5835c, g);
      [-1, 0, 1].forEach((k) => strand([bot.clone().add(V(0, 0.1, 0)), bot.clone().add(V(k * 0.1, 0.02, 0.06 - Math.abs(k) * 0.05)), bot.clone().add(V(k * 0.16, -0.01, 0.1 - Math.abs(k) * 0.08))], 0.02, 0xa5835c, g));
      return g;
    },
  },
];

/* ================= 給遊戲用的介面（跟舊的黏土版一樣，app.js 不用改呼叫方式） ================= */
const NAME_TO_SP = { "茄冬": "茄冬/重陽木" };
const MODELS = Object.fromEntries(FIGS.map((f) => [NAME_TO_SP[f.name] ?? f.name, f.build]));
export const hasClay = (sp) => !!MODELS[sp];
export const CLAY_SPECIES = Object.keys(MODELS);
// 擬人公仔比樹樣高（身體拉長、有帽子、樹冠帽），鏡頭往後退一點、看高一點
function stage(r) {
  const s = makeStage(r);
  s.camera.position.set(0, 2.55, 8.3);
  s.camera.lookAt(0, 2.2, 0);
  return s;
}

/* ---------- 圖鑑小圖：預先算好的圖片檔 img/clay/<檔名>.webp ----------
   遊戲執行時不即時算小圖（手機省時間），圖鑑直接讀圖片檔；檔名對照在 app.js 的 CLAY_THUMB。
   改了公仔造型後要重新產生：在本機預覽的開發者主控台執行
     (await import("/js/clay.js")).downloadClayThumbs()
   瀏覽器會下載 10 個 .webp，放進 public/img/clay/ 覆蓋舊檔即可。 */
export const CLAY_FILES = {
  "山櫻花": "sakura", "水柳": "willow", "龍眼": "longan", "鳳凰木": "flame", "茄冬/重陽木": "bishopwood",
  "美人樹": "floss", "臺灣欒樹": "goldenrain", "木棉": "kapok", "樟樹": "camphor", "榕樹": "banyan",
};
// 依序把每棵算成 WebP（透明背景），回傳 [{ sp, name, blob }]
export async function renderClayThumbs(size = 288, quality = 0.86) {
  const canvas = document.createElement("canvas");
  const r = makeRenderer(canvas, true);
  r.setClearColor(0x000000, 0);
  r.setPixelRatio(1);
  r.setSize(size, size, false);
  const st = stage(r);
  const out = [];
  for (const sp of Object.keys(MODELS)) {
    const model = MODELS[sp]();
    model.rotation.y = -0.3;                  // 斜一點比較有立體感
    st.scene.add(model);
    r.render(st.scene, st.camera);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/webp", quality));
    out.push({ sp, name: `${CLAY_FILES[sp]}.webp`, blob });
    st.scene.remove(model);
    disposeModel(model);
  }
  st.scene.environment?.dispose();
  r.dispose();
  r.forceContextLoss();
  return out;
}
export async function downloadClayThumbs() {
  for (const { name, blob } of await renderClayThumbs()) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    await new Promise((res) => setTimeout(res, 300));
  }
}

/* ---------- 樹種視窗：可以轉的公仔 ---------- */
// spin＞0：一直慢慢自己轉（每秒幾弧度，載入畫面用）；0＝樹種視窗的「轉回正面、左右擺」
export function createClayViewer(canvas, sp, { reduced = false, spin = 0 } = {}) {
  const r = makeRenderer(canvas);
  r.setClearColor(0x000000, 0);
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const { scene, camera } = stage(r);
  const model = MODELS[sp]();
  scene.add(model);
  let yaw = -0.3, vel = 0, dragging = false, lastX = 0, idle = 0, raf = 0, t = 0, last = performance.now();
  const resize = () => {
    const w = canvas.clientWidth || 260, h = canvas.clientHeight || 260;
    r.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const down = (e) => { dragging = true; lastX = e.clientX; vel = 0; canvas.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    yaw += dx * 0.012; vel = dx * 0.012; idle = 0;
  };
  const up = () => { dragging = false; };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.style.touchAction = "pan-y";
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    if (!dragging) {
      idle += dt;
      yaw += vel; vel *= Math.pow(0.04, dt);                  // 放手後慣性慢慢停
      if (spin && !reduced) yaw += spin * dt;                  // 一直慢慢轉
      // 一陣子沒碰：慢慢轉回正面，輕輕左右擺
      else if (idle > 2.5 && !reduced) {
        const home = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2 - 0.3 + Math.sin(t * 0.7) * 0.35;
        yaw += (home - yaw) * (1 - Math.exp(-dt * 1.5));
      }
    }
    model.rotation.y = yaw;
    if (!reduced) model.position.y = Math.sin(t * 1.6) * 0.03;  // 輕輕上下彈
    r.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  resize();
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  return {
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      disposeModel(scene);
      scene.environment?.dispose();
      r.dispose();
      r.forceContextLoss();
    },
  };
}
