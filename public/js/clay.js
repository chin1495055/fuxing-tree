/* 主角樹的「黏土公仔」：圖鑑裡已認識的主角樹用 3D 黏土風呈現（10 棵主角樹的樹種各一隻）。
   - 圖鑑格子用的小圖是預先算好的 img/clay/*.webp（產生方式見下方 downloadClayThumbs）。
   - createClayViewer(canvas, sp)：點進樹種視窗後的公仔，手指左右拖曳可以轉著看。
   這個檔只在需要 3D 公仔時才由 app.js 動態載入，不影響開遊戲的速度。
   黏土感來自：微微不平整的圓滾造型、霧面但帶一點絨光（sheen）的材質、柔和的攝影棚燈光與軟陰影。
   每棵的小配件取自 data/featured.js 的說明（例如山櫻花的綠繡眼、龍眼的蜜蜂、鳳凰木的畢業帽）。
   要加新的樹：在 MODELS 加一個 build 函式即可（鍵＝清冊樹種名稱）。 */
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/* ---------- 共用：黏土材質與造型 ---------- */
function clay(color, o = {}) {
  const c = new THREE.Color(color);
  const m = new THREE.MeshPhysicalMaterial({
    color: c, roughness: o.rough ?? 0.68, metalness: 0,
    sheen: 0.7, sheenRoughness: 0.75, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.45),
    envMapIntensity: 0.35,
  });
  if (o.side) m.side = o.side;
  return m;
}
// 手捏的不完美：沿法線用低頻波推一推表面（共用頂點，避免接縫裂開）
function lumpy(geo, amp = 0.04, freq = 2.2, seed = 1) {
  geo.deleteAttribute("uv");
  geo.deleteAttribute("normal");
  geo = mergeVertices(geo);
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = amp * (Math.sin(x * freq + seed) * Math.sin(y * freq * 1.3 + seed * 2.1) + 0.6 * Math.sin(z * freq * 1.7 + seed * 0.7) * Math.cos(x * freq * 0.9 - y));
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}
const blob = (r, amp, seed, seg = 40) => lumpy(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), amp, 2.4 / r, seed);
function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent?.add(m);
  return m;
}
// 把小零件「貼」在球面上：c 為球心、r 為半徑、dir 為方向（物件的 +z 會朝外）
function stick(obj, c, r, dir, inset = 0.02) {
  const n = dir.clone().normalize();
  obj.position.copy(c).addScaledVector(n, r - inset);
  obj.lookAt(obj.position.clone().add(n));
  return obj;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
const BLACK = () => clay(0x2a1f1d, { rough: 0.35 });

/* ---------- 表情：黏土小圓眼＋亮點＋腮紅＋微笑 ---------- */
function clayFace(parent, c, r, dir, s = 1) {
  const n = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(V(0, 1, 0), n).normalize();
  const realUp = new THREE.Vector3().crossVectors(n, side).normalize();
  const at = (dx, dy) => n.clone().multiplyScalar(r).addScaledVector(side, dx * s).addScaledVector(realUp, dy * s).normalize();
  const black = BLACK(), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blush = clay(0xff8fae, { rough: 0.8 });
  [-1, 1].forEach((k) => {
    const e = mesh(new THREE.SphereGeometry(0.075 * s, 20, 14), black);
    e.scale.set(1, 1.15, 0.55);
    parent.add(stick(e, c, r, at(0.2 * k, 0.06), 0.01));
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.024 * s, 10, 8), white);
    parent.add(stick(sh, c, r + 0.035 * s, at(0.2 * k - 0.025, 0.1), 0));
    const b = mesh(new THREE.SphereGeometry(0.1 * s, 20, 12), blush);
    b.scale.set(1, 0.7, 0.28);
    parent.add(stick(b, c, r, at(0.36 * k, -0.08), 0.01));
  });
  const smile = mesh(new THREE.TorusGeometry(0.07 * s, 0.018 * s, 8, 20, Math.PI), black);
  stick(smile, c, r + 0.005, at(0, -0.06), 0);
  smile.rotateZ(Math.PI);
  parent.add(smile);
}

/* ---------- 共用零件 ---------- */
const TOP = 0.45; // 底座草地表面高度
// 底座：奶油色圓台＋邊緣不規則的草地
function base(g, grass = 0x86c65f) {
  mesh(lumpy(new THREE.CylinderGeometry(1.45, 1.55, 0.36, 48, 2), 0.025, 2.5, 3), clay(0xf2e2c8), 0, 0.18, 0, g);
  const gg = new THREE.CylinderGeometry(1.32, 1.36, 0.1, 48, 1);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), a = Math.atan2(z, x), k = 1 + 0.035 * Math.sin(a * 7) + 0.02 * Math.sin(a * 13 + 1);
    gp.setX(i, x * k); gp.setZ(i, z * k);
  }
  mesh(lumpy(gg, 0.012, 3, 5), clay(grass), 0, 0.4, 0, g);
}
function tufts(g, spots, c1 = 0x5fa944, c2 = 0x6fb552) {
  const m1 = clay(c1), m2 = clay(c2);
  spots.forEach(([x, z], i) => {
    mesh(blob(0.13, 0.01, i), m1, x, TOP + 0.07, z, g);
    mesh(blob(0.09, 0.01, i + 3), m2, x + 0.13, TOP + 0.05, z + 0.04, g);
  });
}
// 樹幹：上細下粗、微微彎曲
function trunk(g, { h = 1.5, r0 = 0.3, r1 = 0.17, bend = 0.08, color = 0x9a6646, x = 0, z = 0 } = {}) {
  const tg = new THREE.CylinderGeometry(r1, r0, h, 24, 12);
  const tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + bend * Math.sin((y + h / 2) * 2.2)); }
  const mat = clay(color);
  mesh(lumpy(tg, 0.018, 4, 7), mat, x, TOP - 0.05 + h / 2, z, g);
  return mat;
}
// 小枝：從 (x,y,z) 往外伸，rz 控制往上翹多少、ry 控制朝哪個方向
function twig(g, mat, x, y, z, len, rz, ry = 0, r = 0.075) {
  const piv = new THREE.Group();
  piv.position.set(x, y, z);
  piv.rotation.set(0, ry, rz);
  const b = mesh(lumpy(new THREE.CapsuleGeometry(r, len, 6, 14), 0.01, 5, 9), mat, 0, len / 2, 0, piv);
  b.castShadow = true;
  g.add(piv);
  return piv;
}
// 樹冠：一團團黏土球。list: [x, y, z, r, 顏色索引]
function crown(g, list, colors, amp = 0.05) {
  const mats = colors.map((c) => clay(c));
  return list.map(([x, y, z, r, ci], i) => {
    mesh(blob(r, r * amp, i * 1.7 + 2), mats[ci % mats.length], x, y, z, g);
    return { c: V(x, y, z), r };
  });
}
// 在樹冠表面撒小東西（花、果）：避開主球正面的臉
function sprinkle(g, blobs, n, rnd, make, { minY = -0.3, maxY = 1, face = true } = {}) {
  blobs.forEach(({ c, r }, bi) => {
    for (let k = 0; k < n; k++) {
      const d = V(rnd() * 2 - 1, minY + rnd() * (maxY - minY), rnd() * 2 - 1).normalize();
      if (face && bi === 0 && d.z > 0.35 && Math.abs(d.x) < 0.75 && d.y < 0.55) continue;
      const o = make(rnd);
      g.add(stick(o, c, r, d, 0.01));
    }
  });
}
// 從樹冠下緣垂下來的東西（鐘形花、果串、豆莢）
function hangUnder(g, blobs, n, rnd, make, { face = true } = {}) {
  blobs.forEach(({ c, r }, bi) => {
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      if (face && bi === 0 && Math.sin(a) > 0.5) continue;
      const rr = r * (0.7 + rnd() * 0.2);
      const o = make(rnd);
      o.position.set(c.x + Math.cos(a) * rr, c.y - r * 0.55, c.z + Math.sin(a) * rr);
      o.rotation.set((rnd() - 0.5) * 0.35, rnd() * 6.28, (rnd() - 0.5) * 0.35);
      g.add(o);
    }
  });
}
// 五瓣花（木棉、鳳凰木、美人樹）；cup 越大花瓣越往上翹
function flower5(petal, center, s = 1, cup = 0.5) {
  const f = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const piv = new THREE.Group();
    piv.rotation.z = (i / 5) * Math.PI * 2;
    const p = mesh(new THREE.SphereGeometry(0.08 * s, 14, 10), petal, 0, 0.075 * s, 0, piv);
    p.scale.set(0.75, 1.15, 0.3);
    p.rotation.x = -cup;
    f.add(piv);
  }
  mesh(new THREE.SphereGeometry(0.035 * s, 10, 8), center, 0, 0, 0.02 * s, f);
  return f;
}
function stalked(child, len, mat) {
  const o = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 6), mat, 0, -len / 2, 0, o);
  child.position.y -= len;
  o.add(child);
  return o;
}
// 掉在草地上的小東西
function scatter(g, spots, make) {
  spots.forEach(([x, z], i) => { const o = make(i); o.position.set(x, TOP + 0.02, z); o.rotation.y = i * 1.3; g.add(o); });
}

/* ---------- 1. 山櫻花：桃紅樹冠、朝下開的鐘形花、綠繡眼 ---------- */
function buildSakura() {
  const g = new THREE.Group();
  base(g);
  const petalMat = clay(0xf07ba0);
  scatter(g, [[0.65, 0.45], [-0.55, 0.7], [0.88, -0.28], [-0.83, -0.37], [0.23, 0.88], [-0.18, -0.78], [0.46, -0.74]], () => {
    const p = mesh(new THREE.SphereGeometry(0.075, 14, 10), petalMat); p.scale.set(1, 0.3, 0.75); return p;
  });
  tufts(g, [[-1.0, 0.25], [1.05, 0.2], [-0.35, 1.05]]);
  const tm = trunk(g);
  twig(g, tm, -0.15, 1.5, 0.05, 0.6, 0.95);
  twig(g, tm, 0.15, 1.45, 0.05, 0.55, -0.95, 0.4);
  const blobs = crown(g, [[0, 2.55, 0.15, 0.82, 0], [-0.75, 2.3, -0.1, 0.6, 1], [0.78, 2.32, -0.05, 0.62, 2],
    [-0.35, 3.05, -0.25, 0.58, 3], [0.42, 3.0, -0.3, 0.55, 1], [0, 2.35, -0.6, 0.66, 2]], [0xec6f98, 0xf386a9, 0xe05e8a, 0xf59bb7]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.12, 1), 1.25);
  const bellGeo = new THREE.LatheGeometry([[0, 0], [0.05, -0.005], [0.075, -0.05], [0.085, -0.13], [0.115, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const bellMat = clay(0xd6336c, { side: THREE.DoubleSide }), stalkMat = clay(0x7a3b2a), stamen = clay(0xffe08a);
  hangUnder(g, blobs, 6, rng(11), () => {
    const b = new THREE.Group();
    mesh(bellGeo, bellMat, 0, 0, 0, b);
    mesh(new THREE.SphereGeometry(0.03, 8, 6), stamen, 0, -0.21, 0, b);
    return stalked(b, 0.12, stalkMat);
  });
  // 綠繡眼
  const bird = new THREE.Group();
  const olive = clay(0x9cbc2e), cream = clay(0xf4ecc6), dark = BLACK();
  mesh(blob(0.15, 0.004, 4, 24), olive, 0, 0, 0, bird).scale.set(0.95, 0.85, 1.2);
  mesh(blob(0.12, 0.003, 6, 20), cream, 0, -0.035, 0.035, bird).scale.set(0.85, 0.75, 1.05);
  mesh(blob(0.11, 0.003, 8, 24), olive, 0, 0.13, 0.11, bird);
  [-1, 1].forEach((k) => {
    mesh(new THREE.TorusGeometry(0.032, 0.012, 8, 16), clay(0xffffff), k * 0.075, 0.15, 0.15, bird).rotation.y = k * 0.9;
    mesh(new THREE.SphereGeometry(0.022, 10, 8), dark, k * 0.08, 0.15, 0.155, bird);
  });
  mesh(new THREE.ConeGeometry(0.025, 0.08, 10), dark, 0, 0.12, 0.24, bird).rotation.x = Math.PI / 2;
  mesh(blob(0.07, 0.002, 2, 16), olive, 0, 0.02, -0.2, bird).scale.set(0.8, 0.35, 1.5);
  bird.position.set(0.66, 1.92, 0.42);
  bird.rotation.y = -0.5;
  bird.scale.setScalar(1.3);
  g.add(bird);
  return g;
}

/* ---------- 2. 水柳：垂下來的細枝、毛茸茸的花序、溪邊的小水窪 ---------- */
function buildWillow() {
  const g = new THREE.Group();
  base(g, 0x8fca6a);
  // 溪水：一灘亮亮的藍色黏土＋小石頭
  const water = mesh(lumpy(new THREE.CylinderGeometry(0.55, 0.6, 0.06, 40, 1), 0.01, 3, 2), clay(0x7cc8ea, { rough: 0.25 }), -0.72, TOP + 0.005, 0.55, g);
  water.scale.set(1.25, 1, 0.75);
  const stone = clay(0xc9c3b8);
  [[-0.1, 0.85], [-1.2, 0.2], [-0.3, 0.3]].forEach(([x, z], i) => mesh(blob(0.08 + i * 0.02, 0.005, i), stone, x, TOP + 0.04, z, g).scale.y = 0.6);
  tufts(g, [[1.0, 0.35], [0.8, -0.75]]);
  const tm = trunk(g, { h: 1.35, r0: 0.3, r1: 0.18, bend: 0.12, color: 0x8b6a4c });
  twig(g, tm, 0.1, 1.45, 0, 0.55, -0.9, 0.2);
  const blobs = crown(g, [[0, 2.35, 0.1, 0.78, 0], [-0.72, 2.2, -0.15, 0.55, 1], [0.72, 2.22, -0.1, 0.56, 2],
    [0, 2.85, -0.3, 0.6, 1], [0, 2.2, -0.55, 0.6, 2]], [0x9cc46a, 0xa9cf74, 0x8cb85c]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.1, 1), 1.2);
  // 垂枝：細長的黏土條，從樹冠邊緣垂下來
  const strand = clay(0x8fbd5e), catkin = clay(0xeee6b0, { rough: 0.9 });
  hangUnder(g, blobs, 9, rng(5), (rnd) => {
    const o = new THREE.Group();
    const len = 0.45 + rnd() * 0.5;
    mesh(new THREE.CapsuleGeometry(0.028, len, 4, 8), strand, 0, -len / 2, 0, o);
    if (rnd() < 0.45) mesh(new THREE.CapsuleGeometry(0.05, 0.12, 6, 10), catkin, 0.03, -len * 0.55, 0.02, o);
    return o;
  });
  // 毛茸茸的花序也長在樹冠上
  sprinkle(g, blobs, 4, rng(9), () => { const c = mesh(new THREE.CapsuleGeometry(0.05, 0.12, 6, 10), catkin); c.rotation.x = Math.PI / 2; return c; });
  return g;
}

/* ---------- 3. 龍眼：深綠樹冠、一串串果實、採蜜的蜜蜂 ---------- */
function buildLongan() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[-1.0, 0.3], [1.0, 0.35], [0.3, -1.0]]);
  const tm = trunk(g, { h: 1.3, r0: 0.32, r1: 0.2, color: 0x8a6448 });
  twig(g, tm, -0.15, 1.4, 0, 0.55, 0.95);
  twig(g, tm, 0.15, 1.4, 0, 0.55, -0.95);
  const blobs = crown(g, [[0, 2.4, 0.15, 0.85, 0], [-0.82, 2.2, -0.1, 0.62, 1], [0.82, 2.22, -0.1, 0.62, 2],
    [-0.3, 3.0, -0.25, 0.62, 1], [0.4, 2.95, -0.3, 0.58, 0], [0, 2.3, -0.6, 0.68, 2]], [0x4f8a48, 0x5a9852, 0x447d3f]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.1, 1), 1.25);
  const fruit = clay(0xc9a05a), stalkMat = clay(0x6e5236);
  hangUnder(g, blobs, 4, rng(3), (rnd) => {
    const bunch = new THREE.Group();
    [[0, 0, 0], [0.09, -0.05, 0.03], [-0.08, -0.06, 0.02], [0.02, -0.13, -0.04], [-0.03, -0.05, -0.08], [0.06, -0.15, 0.06]].forEach(([x, y, z]) =>
      mesh(new THREE.SphereGeometry(0.065, 14, 10), fruit, x, y - 0.06, z, bunch));
    return stalked(bunch, 0.1 + rnd() * 0.08, stalkMat);
  });
  // 小白花點點（春天開花）
  const bloom = clay(0xf6f0d4);
  sprinkle(g, blobs, 3, rng(17), () => mesh(new THREE.SphereGeometry(0.045, 10, 8), bloom), { minY: 0 });
  // 蜜蜂
  const bee = new THREE.Group();
  const yellow = clay(0xffcf3a), dark = BLACK(), wing = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 0.3 });
  const body = mesh(new THREE.CapsuleGeometry(0.1, 0.12, 8, 16), yellow, 0, 0, 0, bee);
  body.rotation.z = Math.PI / 2;
  [-0.05, 0.05].forEach((x) => { const s = mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20), dark, x, 0, 0, bee); s.rotation.y = Math.PI / 2; });
  mesh(new THREE.SphereGeometry(0.075, 14, 10), dark, 0.16, 0.01, 0, bee);
  [-1, 1].forEach((k) => { const w = mesh(new THREE.SphereGeometry(0.09, 14, 10), wing, -0.02, 0.11, k * 0.06, bee); w.scale.set(0.6, 0.25, 1); w.rotation.x = k * 0.5; });
  bee.position.set(-1.05, 2.9, 0.45);
  bee.rotation.set(0, -0.4, 0.15);
  bee.scale.setScalar(1.3);
  g.add(bee);
  return g;
}

/* ---------- 4. 鳳凰木：寬寬的傘形樹冠、紅花、長豆莢、畢業帽 ---------- */
function buildFlame() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[-1.05, 0.2], [1.0, -0.5]]);
  // 掉在地上的長豆莢
  const pod = clay(0x5b3a26);
  scatter(g, [[0.55, 0.7]], () => { const p = mesh(new THREE.CapsuleGeometry(0.06, 0.55, 6, 12), pod); p.rotation.z = Math.PI / 2; p.scale.set(1, 1, 0.45); return p; });
  const tm = trunk(g, { h: 1.6, r0: 0.3, r1: 0.18, bend: 0.06, color: 0x9b7a5c });
  twig(g, tm, -0.12, 1.75, 0, 0.75, 1.15);
  twig(g, tm, 0.12, 1.75, 0, 0.75, -1.15);
  // 扁扁的傘形樹冠
  const list = [[0, 2.35, 0.2, 0.62, 0], [-0.75, 2.3, 0, 0.55, 1], [0.75, 2.3, 0, 0.55, 2], [-0.4, 2.4, -0.45, 0.55, 1], [0.4, 2.4, -0.45, 0.55, 0], [-1.15, 2.2, -0.2, 0.4, 2], [1.15, 2.2, -0.2, 0.4, 1]];
  const mats = [0x6fa04a, 0x7aad52, 0x639443].map((c) => clay(c));
  const blobs = list.map(([x, y, z, r, ci], i) => {
    const m = mesh(blob(r, r * 0.05, i * 1.3 + 4), mats[ci], x, y, z, g);
    m.scale.y = 0.75;
    return { c: V(x, y, z), r, flat: 0.75 };
  });
  clayFace(g, V(0, 2.33, 0.2), 0.62, V(0, -0.1, 1), 1.1);
  // 樹冠上面一叢叢紅花
  const red = clay(0xe0402a), redD = clay(0xc72f1f), cen = clay(0xffd15a);
  const rnd = rng(21);
  blobs.forEach(({ c, r, flat }, bi) => {
    for (let k = 0; k < 8; k++) {
      const a = rnd() * Math.PI * 2, rr = r * Math.sqrt(rnd()) * 0.8;
      const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      if (bi === 0 && Math.sin(a) > 0.3 && rr > r * 0.4) continue;
      const y = c.y + Math.sqrt(Math.max(0, r * r - rr * rr)) * flat - 0.03;
      const f = flower5(k % 2 ? red : redD, cen, 1.35, 0.6);
      f.position.set(x, y, z);
      f.rotation.x = -Math.PI / 2 + (rnd() - 0.5) * 0.5;
      f.rotation.z = rnd() * 6;
      g.add(f);
    }
  });
  // 垂下的豆莢
  hangUnder(g, blobs.slice(1), 1, rng(8), () => { const o = new THREE.Group(); const p = mesh(new THREE.CapsuleGeometry(0.05, 0.5, 6, 12), pod, 0, -0.3, 0, o); p.scale.set(1, 1, 0.45); return o; }, { face: false });
  // 畢業帽（花開的時候剛好遇上畢業季）
  const cap = new THREE.Group();
  const capM = clay(0x2b2b33);
  mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 20), capM, 0, 0, 0, cap);
  const board = mesh(new THREE.BoxGeometry(0.46, 0.04, 0.46), capM, 0, 0.08, 0, cap);
  board.rotation.y = Math.PI / 4;
  const tassel = clay(0xffc93c);
  mesh(new THREE.SphereGeometry(0.03, 8, 6), tassel, 0, 0.11, 0, cap);
  mesh(new THREE.CapsuleGeometry(0.018, 0.14, 4, 8), tassel, 0.2, 0.0, 0.05, cap);
  cap.position.set(0.15, 2.88, 0.05);
  cap.rotation.z = -0.15;
  g.add(cap);
  return g;
}

/* ---------- 5. 茄冬：大大的圓樹冠、三出複葉、土地公樹的紅布條 ---------- */
function buildBishop() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[1.0, 0.4], [-0.9, -0.6]]);
  // 立在草地上的一組三片小葉
  const leafM = clay(0x5c9e4a);
  const tri = new THREE.Group();
  [[-0.5, 0], [0, 0.12], [0.5, 0]].forEach(([rz, dy], i) => {
    const piv = new THREE.Group(); piv.rotation.z = rz;
    const l = mesh(new THREE.SphereGeometry(0.15, 16, 12), leafM, 0, 0.2 + dy * 0.3, 0, piv); l.scale.set(0.55, 1, 0.18);
    tri.add(piv);
  });
  mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6), leafM, 0, -0.05, 0, tri);
  tri.position.set(-0.85, TOP + 0.12, 0.55);
  tri.rotation.set(-0.25, 0.5, 0);
  g.add(tri);
  const tm = trunk(g, { h: 1.4, r0: 0.36, r1: 0.22, bend: 0.05, color: 0x8a5a44 });
  twig(g, tm, -0.15, 1.45, 0, 0.6, 1.0);
  twig(g, tm, 0.15, 1.45, 0, 0.6, -1.0);
  // 紅布條綁在樹幹上
  const ribbon = clay(0xd9302c);
  // （樹幹在這個高度約半徑 0.31、因為彎曲往 +x 偏 0.047）
  const rib = mesh(new THREE.TorusGeometry(0.33, 0.06, 10, 32), ribbon, 0.047, 0.95, 0, g);
  rib.rotation.x = Math.PI / 2;
  rib.scale.set(1, 1, 1.6);                     // 布條寬一點
  mesh(new THREE.SphereGeometry(0.07, 14, 10), ribbon, 0.047, 0.95, 0.36, g).scale.set(1.2, 1, 0.7);
  [[-0.07, -0.35], [0.07, 0.35]].forEach(([x, rz]) => { const t = mesh(new THREE.CapsuleGeometry(0.045, 0.24, 4, 10), ribbon, 0.047 + x, 0.8, 0.37, g); t.scale.set(1.2, 1, 0.35); t.rotation.z = rz; });
  const blobs = crown(g, [[0, 2.5, 0.15, 0.9, 0], [-0.88, 2.3, -0.1, 0.66, 1], [0.88, 2.32, -0.1, 0.66, 2],
    [-0.35, 3.15, -0.25, 0.65, 1], [0.42, 3.1, -0.3, 0.62, 0], [0, 2.4, -0.65, 0.72, 2]], [0x4c8f4a, 0x57a052, 0x438244]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.1, 1), 1.3);
  // 秋冬的小果實（褐色小球一串）
  const berry = clay(0x8a5a3a), stalkMat = clay(0x6e5236);
  hangUnder(g, blobs, 2, rng(4), () => {
    const b = new THREE.Group();
    [[0, 0, 0], [0.06, -0.04, 0], [-0.05, -0.05, 0.03], [0.01, -0.1, -0.02]].forEach(([x, y, z]) => mesh(new THREE.SphereGeometry(0.045, 10, 8), berry, x, y - 0.04, z, b));
    return stalked(b, 0.08, stalkMat);
  });
  return g;
}

/* ---------- 6. 美人樹：綠色瓶子樹幹（臉長在樹幹上）、瘤刺、粉紅花 ---------- */
function buildFloss() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[-1.0, 0.3], [1.0, 0.2]]);
  const petal = clay(0xef7fb0), cen = clay(0xfff1c8);
  scatter(g, [[0.7, 0.55], [-0.6, 0.75], [0.2, -0.9]], () => { const f = flower5(petal, cen, 0.8, 0.1); f.rotation.x = -Math.PI / 2; f.position.y += 0.02; return f; });
  // 中段膨大的瓶子樹幹
  const prof = [[0.0, 0], [0.34, 0], [0.42, 0.25], [0.5, 0.6], [0.48, 0.95], [0.36, 1.25], [0.22, 1.55], [0.16, 1.9], [0.13, 2.1], [0, 2.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const trunkM = clay(0x7fae5c);
  mesh(lumpy(new THREE.LatheGeometry(prof, 32), 0.015, 4, 3), trunkM, 0, TOP - 0.05, 0, g);
  // 瘤刺：樹幹表面一顆顆小圓錐
  const thorn = clay(0x6b8f4a);
  const rnd = rng(13);
  for (let i = 0; i < 26; i++) {
    const y = 0.15 + rnd() * 1.5, a = rnd() * Math.PI * 2;
    if (Math.sin(a) > 0.5 && y > 0.3 && y < 1.1) continue;         // 別擋到臉
    const t = (y / 2.1);
    const r = y < 0.6 ? 0.34 + (y / 0.6) * 0.16 : y < 0.95 ? 0.49 : Math.max(0.15, 0.49 - (y - 0.95) * 0.4);
    const c = mesh(new THREE.ConeGeometry(0.035, 0.1, 8), thorn);
    c.position.set(Math.cos(a) * r, TOP - 0.05 + y, Math.sin(a) * r);
    c.lookAt(c.position.clone().add(V(Math.cos(a), 0, Math.sin(a))));
    c.rotateX(Math.PI / 2);
    c.scale.setScalar(0.9 + t);
    g.add(c);
  }
  clayFace(g, V(0, TOP - 0.05 + 0.8, 0), 0.5, V(0, 0, 1), 1.1);
  const tm = clay(0x7fae5c);
  twig(g, tm, -0.08, 2.3, 0, 0.55, 1.0, 0, 0.06);
  twig(g, tm, 0.08, 2.3, 0, 0.55, -1.0, 0, 0.06);
  const blobs = crown(g, [[0, 2.95, -0.05, 0.6, 0], [-0.68, 2.8, -0.1, 0.46, 1], [0.68, 2.82, -0.1, 0.46, 2], [0, 3.35, -0.2, 0.44, 1]], [0x77a85a, 0x84b564, 0x6a9a50]);
  // 粉紅花開滿樹冠
  sprinkle(g, blobs, 6, rng(31), (r) => flower5(petal, cen, 1, 0.45), { face: false, minY: -0.1 });
  return g;
}

/* ---------- 7. 臺灣欒樹：綠、黃、紅、褐四色同時出現（黃花＋燈籠果） ---------- */
function buildGoldenrain() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[-1.0, -0.3], [1.0, 0.3]]);
  const lanternM = clay(0xc0573f), lanternB = clay(0x9a6a46), seed = BLACK();
  // 掉在地上的燈籠果，旁邊幾顆黑色種子
  scatter(g, [[0.6, 0.65], [-0.5, 0.85]], (i) => { const l = mesh(blob(0.12, 0.01, i, 20), i ? lanternB : lanternM); l.scale.set(0.9, 0.75, 0.9); l.position.y += 0.06; return l; });
  [[0.82, 0.6], [0.78, 0.74]].forEach(([x, z]) => mesh(new THREE.SphereGeometry(0.035, 10, 8), seed, x, TOP + 0.03, z, g));
  const tm = trunk(g, { h: 1.45, r0: 0.28, r1: 0.17, color: 0x7f6248 });
  twig(g, tm, -0.12, 1.5, 0, 0.55, 0.95);
  twig(g, tm, 0.12, 1.5, 0, 0.55, -0.95);
  const blobs = crown(g, [[0, 2.5, 0.15, 0.82, 0], [-0.8, 2.3, -0.1, 0.6, 1], [0.8, 2.32, -0.1, 0.6, 2],
    [-0.32, 3.05, -0.25, 0.6, 1], [0.4, 3.0, -0.3, 0.56, 0], [0, 2.35, -0.6, 0.66, 2]], [0x88a94e, 0x95b65a, 0x7b9b45]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.1, 1), 1.25);
  // 黃色小花叢（樹冠上半部）
  const yel = clay(0xf2c94c), yel2 = clay(0xf7d968);
  sprinkle(g, blobs, 9, rng(41), (r) => {
    const c = new THREE.Group();
    for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.055, 10, 8), i % 2 ? yel : yel2, (r() - 0.5) * 0.16, (r() - 0.5) * 0.16, 0.03, c);
    return c;
  }, { minY: 0.15 });
  // 紅褐色、像小燈籠的蒴果（三片膨起來的果皮）
  sprinkle(g, blobs, 4, rng(43), (r) => {
    const l = new THREE.Group();
    const m = r() < 0.6 ? lanternM : lanternB;
    for (let i = 0; i < 3; i++) {
      const piv = new THREE.Group(); piv.rotation.z = (i / 3) * Math.PI * 2;
      const p = mesh(new THREE.SphereGeometry(0.115, 14, 10), m, 0.055, 0, 0.08, piv); p.scale.set(0.6, 0.9, 0.9);
      l.add(piv);
    }
    return l;
  }, { minY: -0.4, maxY: 0.4 });
  return g;
}

/* ---------- 8. 木棉：筆直樹幹、一層層水平的枝、大朵橙紅花、飄出來的棉絮（臉在樹幹上） ---------- */
function buildKapok() {
  const g = new THREE.Group();
  base(g, 0x8fca6a);
  tufts(g, [[1.0, 0.35], [-1.0, -0.4]]);
  const orange = clay(0xe8642c), orangeD = clay(0xd44f22), cen = clay(0xffd36b);
  // 掉在地上的大朵落花
  scatter(g, [[0.6, 0.7], [-0.7, 0.5]], () => { const f = flower5(orange, cen, 1.5, 0.9); f.rotation.x = -Math.PI / 2; f.position.y += 0.05; return f; });
  const trunkM = clay(0x9a7a5c);
  const tg = new THREE.CylinderGeometry(0.15, 0.36, 3.0, 24, 12);
  mesh(lumpy(tg, 0.012, 4, 6), trunkM, 0, TOP - 0.05 + 1.5, 0, g);
  // 板根
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const b = mesh(new THREE.SphereGeometry(0.22, 16, 10), trunkM, Math.cos(a) * 0.3, TOP + 0.08, Math.sin(a) * 0.3, g);
    b.scale.set(1.2, 0.6, 0.4); b.rotation.y = -a;
  }
  clayFace(g, V(0, 1.1, 0), 0.31, V(0, 0, 1), 0.72);
  // 三層水平的枝，枝頭開花，再點綴少少的嫩葉
  const leafM = clay(0x8ab45e);
  const rnd = rng(51);
  [[1.75, 0.85, 0.2], [2.4, 0.7, 1.1], [3.0, 0.5, 0.5]].forEach(([y, len, off]) => {
    for (let i = 0; i < 4; i++) {
      const a = off + (i / 4) * Math.PI * 2;
      if (y < 2 && Math.sin(a) > 0.7) continue;
      const piv = twig(g, trunkM, 0, y, 0, len, -Math.PI / 2 + 0.2, -a, 0.055);
      const tip = V(Math.cos(a) * (len + 0.05), y + 0.15, Math.sin(a) * (len + 0.05));
      const f = flower5(i % 2 ? orange : orangeD, cen, 1.5, 0.9);
      f.position.copy(tip).add(V(0, 0.04, 0));
      f.rotation.x = -Math.PI / 2;
      g.add(f);
      if (rnd() < 0.7) mesh(blob(0.12, 0.01, i, 16), leafM, tip.x * 0.8, y + 0.02, tip.z * 0.8, g).scale.set(1, 0.5, 1);
      void piv;
    }
  });
  // 棉絮：白色蓬蓬球飄在旁邊
  const cotton = clay(0xffffff, { rough: 0.95 });
  [[0.95, 3.2, 0.35, 0.13], [-1.05, 2.75, 0.2, 0.1], [0.75, 2.05, 0.75, 0.08]].forEach(([x, y, z, r], i) => {
    const c = new THREE.Group();
    mesh(blob(r, r * 0.08, i), cotton, 0, 0, 0, c);
    mesh(blob(r * 0.7, r * 0.06, i + 2), cotton, r * 0.8, -r * 0.2, 0, c);
    mesh(blob(r * 0.65, r * 0.06, i + 4), cotton, -r * 0.7, -r * 0.25, 0.02, c);
    c.position.set(x, y, z);
    g.add(c);
  });
  return g;
}

/* ---------- 9. 樟樹：大大的圓樹冠、小黑果、揉一揉會香的葉子 ---------- */
function buildCamphor() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[1.0, -0.3], [-1.0, 0.5]]);
  // 一片落葉＋三條香味的波浪線
  const leaf = new THREE.Group();
  const leafM = clay(0x6aa64f);
  mesh(new THREE.SphereGeometry(0.2, 18, 12), leafM, 0, 0, 0, leaf).scale.set(0.55, 0.12, 1);
  mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), clay(0x4f8a3c), 0, 0.025, 0, leaf).rotation.x = Math.PI / 2;
  leaf.position.set(0.72, TOP + 0.04, 0.6);
  leaf.rotation.y = 0.7;
  g.add(leaf);
  const scent = clay(0xffffff, { rough: 0.5 });
  [-0.1, 0, 0.1].forEach((dx, i) => {
    const w = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const t = mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 14, Math.PI), scent, 0, k * 0.1, 0, w);
      t.rotation.z = k ? Math.PI / 2 : -Math.PI / 2;
    }
    w.position.set(0.72 + dx, TOP + 0.3 + (i === 1 ? 0.06 : 0), 0.6);
    g.add(w);
  });
  const tm = trunk(g, { h: 1.35, r0: 0.38, r1: 0.22, bend: 0.06, color: 0x7d5a44 });
  twig(g, tm, -0.15, 1.4, 0, 0.6, 1.0);
  twig(g, tm, 0.15, 1.4, 0, 0.6, -1.0);
  const blobs = crown(g, [[0, 2.45, 0.15, 0.88, 0], [-0.88, 2.25, -0.1, 0.66, 1], [0.88, 2.27, -0.1, 0.66, 2],
    [-0.38, 3.1, -0.25, 0.66, 2], [0.42, 3.05, -0.3, 0.62, 1], [0, 2.35, -0.65, 0.72, 0], [0, 3.35, -0.45, 0.45, 1]], [0x5f9a4c, 0x6aa756, 0x528a43]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.1, 1), 1.3);
  // 嫩葉的淡黃綠點點＋小黑果
  const fresh = clay(0xb8d66a), berry = BLACK();
  sprinkle(g, blobs, 4, rng(61), () => mesh(new THREE.SphereGeometry(0.055, 10, 8), fresh), { minY: 0.2 });
  sprinkle(g, blobs, 3, rng(63), () => { const b = new THREE.Group(); mesh(new THREE.SphereGeometry(0.04, 10, 8), berry, 0, 0, 0.02, b); mesh(new THREE.SphereGeometry(0.04, 10, 8), berry, 0.06, -0.03, 0.02, b); return b; });
  return g;
}

/* ---------- 10. 榕樹：寬大樹冠、垂到地上的氣生根、小小的榕果 ---------- */
function buildBanyan() {
  const g = new THREE.Group();
  base(g);
  tufts(g, [[1.1, 0.2], [-1.1, -0.2]]);
  const barkM = clay(0x8b7360);
  // 粗壯的主幹，底部像幾根合在一起
  const tg = new THREE.CylinderGeometry(0.26, 0.42, 1.5, 24, 12);
  mesh(lumpy(tg, 0.04, 5, 9), barkM, 0, TOP - 0.05 + 0.75, 0, g);
  twig(g, barkM, -0.15, 1.4, 0, 0.7, 1.15, 0, 0.08);
  twig(g, barkM, 0.15, 1.4, 0, 0.7, -1.15, 0, 0.08);
  const blobs = crown(g, [[0, 2.35, 0.2, 0.8, 0], [-0.9, 2.2, 0, 0.62, 1], [0.9, 2.22, 0, 0.62, 2],
    [-0.4, 2.9, -0.3, 0.62, 1], [0.45, 2.85, -0.35, 0.58, 0], [0, 2.25, -0.6, 0.68, 2], [-1.3, 2.05, -0.35, 0.42, 0], [1.3, 2.05, -0.35, 0.42, 1]], [0x4a8a46, 0x55974f, 0x3f7a3d]);
  clayFace(g, blobs[0].c, blobs[0].r, V(0, -0.12, 1), 1.2);
  // 氣生根：細細的從樹冠垂下；有幾根已經碰到地面長粗成支柱根
  const root = clay(0x9a8270);
  const rnd = rng(71);
  blobs.forEach(({ c, r }, bi) => {
    const n = bi === 0 ? 3 : 3;
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      if (bi === 0 && Math.sin(a) > 0.35) continue;
      const rr = r * (0.55 + rnd() * 0.3);
      const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr, top = c.y - r * 0.5;
      const pillar = Math.hypot(x, z) < 1.25 && rnd() < 0.35;
      const len = pillar ? top - TOP : 0.4 + rnd() * 0.6;
      const rad = pillar ? 0.05 : 0.018;
      mesh(new THREE.CapsuleGeometry(rad, len, 4, 8), root, x, top - len / 2, z, g);
    }
  });
  // 小小的榕果
  const fig = clay(0xb8506a), fig2 = clay(0xe29a4a);
  sprinkle(g, blobs, 3, rng(73), (r) => mesh(new THREE.SphereGeometry(0.05, 10, 8), r() < 0.5 ? fig : fig2));
  return g;
}

const MODELS = {
  "山櫻花": buildSakura,
  "水柳": buildWillow,
  "龍眼": buildLongan,
  "鳳凰木": buildFlame,
  "茄冬/重陽木": buildBishop,
  "美人樹": buildFloss,
  "臺灣欒樹": buildGoldenrain,
  "木棉": buildKapok,
  "樟樹": buildCamphor,
  "榕樹": buildBanyan,
};
export const hasClay = (sp) => !!MODELS[sp];
export const CLAY_SPECIES = Object.keys(MODELS);

/* ---------- 舞台：攝影棚燈光 ---------- */
function makeStage(renderer) {
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  scene.add(new THREE.HemisphereLight(0xfff4ec, 0xc7b3d6, 0.9));
  const key = new THREE.DirectionalLight(0xfff0de, 2.3);
  key.position.set(3, 6, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -2.5;
  key.shadow.camera.right = key.shadow.camera.top = 2.5;
  key.shadow.camera.near = 1; key.shadow.camera.far = 15;
  key.shadow.radius = 5;
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
  fill.position.set(-4, 2, 2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.3);
  rim.position.set(-2, 4, -5);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 2.6, 9.2);
  camera.lookAt(0, 1.82, 0);
  return { scene, camera };
}
function makeRenderer(canvas, keep = false) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: keep });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.setClearColor(0x000000, 0);
  return r;
}
function disposeTree(root) {
  root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
}

/* ---------- 圖鑑小圖：預先算好的圖片檔 img/clay/<檔名>.webp ----------
   遊戲執行時不再即時算小圖（手機省時間），圖鑑直接讀圖片檔；檔名對照在 app.js 的 CLAY_THUMB。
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
  r.setPixelRatio(1);
  r.setSize(size, size, false);
  const stage = makeStage(r);
  const out = [];
  for (const sp of Object.keys(MODELS)) {
    const model = MODELS[sp]();
    model.rotation.y = -0.35;                  // 斜 3/4 角度比較有立體感
    stage.scene.add(model);
    r.render(stage.scene, stage.camera);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/webp", quality));
    out.push({ sp, name: `${CLAY_FILES[sp]}.webp`, blob });
    stage.scene.remove(model);
    disposeTree(model);
  }
  stage.scene.environment?.dispose();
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
export function createClayViewer(canvas, sp, { reduced = false } = {}) {
  const r = makeRenderer(canvas);
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const { scene, camera } = makeStage(r);
  const model = MODELS[sp]();
  scene.add(model);
  let yaw = -0.35, vel = 0, dragging = false, lastX = 0, idle = 0, raf = 0, t = 0, last = performance.now();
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
      // 一陣子沒碰：慢慢轉回正面，輕輕左右擺
      if (idle > 2.5 && !reduced) {
        const home = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2 - 0.35 + Math.sin(t * 0.7) * 0.35;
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
      disposeTree(scene);
      scene.environment?.dispose();
      r.dispose();
      r.forceContextLoss();
    },
  };
}
