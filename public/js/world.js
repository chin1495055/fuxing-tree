// 3D 校園：地形、建築、321 棵樹、小人、鏡頭操作（一指平移、兩指縮放、點擊）
// 2026-12-11 起地圖改成「校園微縮模型」風格：地面、建築、樹在 map-*.js，這裡負責光線、天空、天氣、小人、鏡頭與操作。
// 畫質分級做法參考 Abyssal Garden (c) 2026 Maksymilian Dendura, MIT License
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "./map-kit.js";
import { createBirds } from "./map-birds.js";
import { createAnimals } from "./map-animals.js";
import { createForest, addAzaleas } from "./map-trees.js";
import { makeGround, SUN_DIR } from "./map-ground.js";
import { makeBuildings, makeProps } from "./map-buildings.js";
import { pkAt, stT, AZALEA, suAt, qxBedAt, libAt, laneAt, nxAt, NX_BED, QX_BED, PLANTERS, planterOf, QX_BED_TREES, QX_BED_LINE, SCULPTURE, rsAt, SLOPE_PTS, PLANTER_OFF, FX_END, FX_PLANTER_D, fxAt, zqAt, dxAt } from "./terrain.js";

const V3 = THREE.Vector3;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ================= 小人：積木公仔（2026-12-12 起，模型在 brick-avatar.js）=================
   全身和配件都是積木拼出來的；每個部位已經合成一塊網格（顏色寫在頂點），整隻 6 次繪製，不用再合併。
   介面跟以前一樣：buildAvatar() 回傳 { root, body, legL, legR, armL, armR, set(cfg) }，正面朝 +z、腳底 y=0、頭頂約 3.0。 */
import { buildAvatar, normAvatar, AVATAR_DEFAULT } from "./brick-avatar.js";
export { buildAvatar, normAvatar, AVATAR_DEFAULT };

export function createWorld(stage, { C, trees, featured, quality = 1, reduced = false, terrain, nav = null, onTapTree, onTapGround, onView }) {
  const T = terrain; // 地形（terrain.js）
  const gh = (x, z) => T.h(x, z);
  /* ---------- 畫質 ---------- */
  // ratio：解析度上限；min：跑不動時最低降到多少（低於 1.25 倍 iPhone 會糊到看不出窗戶）；shadow：影子貼圖大小，0＝影子直接畫在地上
  const Q = [
    { aa: true, ratio: 2, min: 1, shadow: 4096 },
    { aa: true, ratio: 1.75, min: 1.25, shadow: 2048 },
    { aa: false, ratio: 1.5, min: 1.25, shadow: 0 },
  ][quality] || { aa: true, ratio: 1.5, min: 1.25, shadow: 2048 };

  const renderer = new THREE.WebGLRenderer({ antialias: Q.aa, powerPreference: "high-performance" });
  let ratio = Math.min(devicePixelRatio, Q.ratio);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = "world";
  stage.prepend(renderer.domElement);
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = "labels";
  stage.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const SKY_HORIZON = 0xe6eeee; // 地平線：很淡的藍白色，校外白色卡紙底座漸漸融進去
  scene.fog = new THREE.Fog(SKY_HORIZON, 480, 1200);
  // near 會跟著遠近調（近看 0.5 才不會切到樹幹；遠看調大，遠處才不會閃爍）；far 要涵蓋遠山與天空
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);

  /* ---------- 光線：午後暖陽＋藍天的反光。校園不會動，影子只在開始時算一次 ---------- */
  const hemi = new THREE.HemisphereLight(0xdcecff, 0xf2e8dc, 1.85);
  const sun = new THREE.DirectionalLight(0xffebcb, 2.05);
  sun.position.set(...SUN_DIR);
  scene.add(hemi, sun);
  const shadow = Q.shadow > 0;
  if (shadow) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(Math.min(Q.shadow, renderer.capabilities.maxTextureSize));
    Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 140, bottom: -140, near: 20, far: 560 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.12; sun.shadow.radius = 3;
    sun.shadow.autoUpdate = false;
  }

  /* ---------- 校園：地面、建築、樹（map-*.js） ---------- */
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mats = { solid, glass: quality < 2 ? new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x8a8a7a, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) };

  function insidePoly(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  function wallDistance(x, z) {
    let best = Infinity;
    for (const b of C.buildings) {
      const p = b.poly;
      if (insidePoly(x, z, p)) return 0;
      for (let i = 0; i < p.length; i++) {
        const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length];
        const dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / L));
        best = Math.min(best, Math.hypot(x - x1 - dx * t, z - z1 - dz * t));
      }
    }
    return best;
  }
  // 樹冠不要穿進建築：離牆太近就把整棵縮小（灌木、柏樹本來就瘦，縮少一點）
  // 鐵樹旁邊的樹冠也縮小，雕塑上方留出空隙（12/12 使用者）
  const fit = (x, z, r, k) => Math.max(k === "shrub" || k === "column" ? 0.75 : 0.5, Math.min(1, (Math.min(wallDistance(x, z), Math.hypot(x - SCULPTURE[0], z - SCULPTURE[1]) - 1.7) + 0.6) / r));

  const featuredIds = new Set(featured.map((f) => f.id));
  // 清冊座標有幾公尺誤差：落在樓梯上的樹，畫的時候移到樓梯旁（不改樹的資料，定位解鎖照清冊座標）
  // 建築的實際輪廓（中正堂畫的是一個長方形大廳）
  const HALL = [[-26.75, -18.5], [-26.75, 18.5], [26.75, 18.5], [26.75, -18.5]].map(([L, s]) => [50.9 + 0.514 * L + 0.858 * s, -13.65 - 0.858 * L + 0.514 * s]);
  const footprints = [...C.buildings.map((b) => b.poly), HALL];
  const shown = trees.map((t) => {
    const o = { id: t.id, sp: t.sp, x: t.x, z: t.z, big: featuredIds.has(t.id) };
    const near = (pts, close) => { let best = null; for (let i = 0; i < pts.length - (close ? 0 : 1); i++) { const p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((o.x - p[0]) * dx + (o.z - p[1]) * dz) / L2)), cx = p[0] + dx * t, cz = p[1] + dz * t, d = Math.hypot(o.x - cx, o.z - cz); if (!best || d < best.d) best = { d, cx, cz }; } return best; };
    const inPoly = (P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > o.z) !== (P[j][1] > o.z) && o.x < ((P[j][0] - P[i][0]) * (o.z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    T.stairs.forEach((s) => {
      const a = (o.x - s.a[0]) * s.ux + (o.z - s.a[1]) * s.uz, w = -(o.x - s.a[0]) * s.uz + (o.z - s.a[1]) * s.ux, lim = s.w / 2 + 1.2;
      // 12/12 使用者：指定的幾棵平均排在樓梯右手邊（司令台旁長樓梯＝中正堂那一側）
      const ri = s.treesR ? s.treesR.indexOf(o.id) : -1;
      if (ri >= 0) { const aa = s.L - 1.5 - (ri * (s.L - 3)) / Math.max(1, s.treesR.length - 1); o.x = s.a[0] + s.ux * aa - s.uz * lim; o.z = s.a[1] + s.uz * aa + s.ux * lim; return; }
      // 其他落在樓梯上的：偏左推左、偏右推右，剛好離開樓梯
      if (a > -2 && a < s.L + 1.5 && Math.abs(w) < lim) { const m = (w < 0 ? -lim : lim) - w; o.x -= s.uz * m; o.z += s.ux * m; }
    });
    // 12/12 使用者：落在校內道路上的樹移到路邊
    (C.roads || []).forEach(([, l]) => { const r = near(l, false), lim = 3.3; if (r && r.d < lim) { const k = r.d > 0.01 ? lim / r.d : 0; o.x = r.cx + (o.x - r.cx) * k; o.z = r.cz + (o.z - r.cz) * k; } });
    // 12/14 使用者：復興大樓前那排榕樹種在牆前的花台裡（花台中線）
    { const s = (o.x - 42.9) * 0.9 + (o.z + 58.9) * 0.437, d = (o.x - 42.9) * -0.437 + (o.z + 58.9) * 0.9; if (s > 0 && s < FX_END && d > -1 && d < 9) { const dd = 2.45 - d; /* 12/19：牆邊有雨遮和走道，樹種在花台外側 */ o.x += -0.437 * dd; o.z += 0.9 * dd; } }
    // 12/14 影片 IMG_7078：復興坡靠操場那一側的樹種在跟路面同高的花台裡，不是從操場長出來：移到花台中線
    { let best = null; for (let i = 0; i < SLOPE_PTS.length - 1; i++) { const [px, pz] = SLOPE_PTS[i], [qx, qz] = SLOPE_PTS[i + 1], dx = qx - px, dz = qz - pz, L = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((o.x - px) * dx + (o.z - pz) * dz) / (L * L))), cx = px + dx * t, cz = pz + dz * t, side = ((o.x - cx) * dz - (o.z - cz) * dx) / L, d = Math.hypot(o.x - cx, o.z - cz); if (side > 0 && !(i === 0 && t === 0) && (!best || d < best.d)) best = { d, cx, cz, nx: dz / L, nz: -dx / L }; }
      if (best && best.d > 2 && best.d < 12) { o.x = best.cx + best.nx * (PLANTER_OFF + 0.6); o.z = best.cz + best.nz * (PLANTER_OFF + 0.6); } }
    // 12/15 使用者：紫線擋土牆旁那排樹種在跟行政大樓門口同高的花台上，平均排在花台中線
    { const i = QX_BED_TREES.indexOf(String(o.id)); if (i >= 0) { const L = QX_BED_LINE, ls = L.slice(1).map((p, k) => Math.hypot(p[0] - L[k][0], p[1] - L[k][1])); let d = (ls.reduce((a, b) => a + b, 0) * i) / (QX_BED_TREES.length - 1), k = 0; while (k < ls.length - 1 && d > ls[k]) d -= ls[k++]; const u = Math.min(1, d / ls[k]); o.x = L[k][0] + (L[k + 1][0] - L[k][0]) * u; o.z = L[k][1] + (L[k + 1][1] - L[k][1]) * u; } }
    // 12/12 使用者：樹一定在建築外面：落在建築裡的推到最近的牆外 1.2 m
    for (const P of footprints) if (inPoly(P)) { const e = near(P, true); if (e.d > 0.001) { const k = -1.2 / e.d; o.x = e.cx + (o.x - e.cx) * k; o.z = e.cz + (o.z - e.cz) * k; } }
    // 圍牆外的樹（南側一排山櫻花等）拉回圍牆內
    const inside = inPoly(C.boundary), e = near(C.boundary, true);
    if ((!inside || e.d < 1.6) && e.d > 0.01) { const s = (inside ? 1 : -1) / e.d; o.x = e.cx + (o.x - e.cx) * s * 1.6; o.z = e.cz + (o.z - e.cz) * s * 1.6; } // 往校內那一側離牆 1.6 m
    // 12/16 使用者：圖書館前平台的兩棵龍柏跟野餐桌椅對調，樹在矮牆邊
    // 12/18 影片：自強樓走廊外是一條水泥地，龍柏、山茶種在水泥地外的草地上
    { const O = zqAt(11, 0), dx = o.x - O[0], dz = o.z - O[1], s = dx * -0.4903 + dz * 0.8716, d = dx * 0.8716 + dz * 0.4903; if (s > -1.5 && s < 3 && d < -1 && d > -50) [o.x, o.z] = zqAt(14, d); }
    { const at = { 507811: dxAt(17.4, -2.9) /* 大榕樹：篤行樓平台轉角的樹穴 */, 507861: dxAt(17.7, -15.3) /* 第二塊平台外側的草地 */, 507849: zqAt(7, 1.35) /* 自強樓樓梯右邊那棵斜斜的龍柏 */, 507831: dxAt(21.3, -4.6), 508183: dxAt(24.8, -6.8) /* 兩棟之間的水泥平台上沒有樹，種在後面草地 */, 507688: [...fxAt(3.3, 3.2), 1.3] /* 12/19 照片：大榕樹就在大樓梯旁、方向指標後面 */, 508242: zqAt(19.8, -1.2), 508216: zqAt(23.7, 1.2), 508229: zqAt(19.8, 1.4), 508256: zqAt(23.4, -37.7), 508252: zqAt(23.4, -42.2) /* 自強樓旁高台草地：種在石牆裡面 */, 507744: fxAt(49.8, 2.45) /* 讓出側門旁的樓梯 */, 507749: fxAt(61, 3.5) /* 東側門牌子牆右前方的草地，在門外 */, /* 12/19 照片：機車棚底下沒有樹——黃椰子種到靠圍牆的花圃，濕地松、芒果在車棚盡頭 */ ...Object.fromEntries([507297, 507302, 507306, 507315, 507320, 507326, 507337, 507345, 507350, 507354].map((id, i) => [id, [...pkAt(4.6 + i * 1.75, 7.55 + i * 0.12), 0.8]])), 507370: pkAt(21.2, 1.6), 507364: pkAt(21.9, 6.6), 507255: [-39.6, -40.2, 0.55], 507258: [-40.5, -38.7, 0.7] /* 校門右邊兩棵榕樹縮小，不要蓋住門柱上的白色雲朵 */, /* 大紅樓梯靠復興坡那側的長花臺、樓梯腳左邊的花台 */ 507313: rsAt(11.6, -4.1), 507810: rsAt(8.6, -4.1), 507860: rsAt(5.4, -4), 507692: suAt(2.9, 4.5), /* 其他龍柏種在行政大樓側面花台（PLANTERS） */ 507910: [8.35, -9.9], 507921: [5.95, -8.16], 507932: [3.55, -6.7], 507373: libAt(3.5, 4), 507371: libAt(6.3, 4), 507595: libAt(33.9, 6.9) /* 濕地松：照片裡就站在彩繪機房後面 */, 507388: libAt(-3.2, 0) /* 芒果樹讓出警衛室的位置 */, /* 男宿門內不能有樹（12/16 照片）：移到左邊圍牆後面；圍牆後的龍眼放大到和宿舍差不多高；龍眼 507893、垂榕 507897 在石板路旁的花臺（PLANTERS） */ 507909: laneAt(-1.3, -6.2), 507918: [...laneAt(-2.4, -9), 1.6], 507925: [...laneAt(-2.4, -12), 1.5], 507926: [...laneAt(-2, -15), 1.4], 507929: laneAt(-4, -13.5) }[o.id]; if (at) { [o.x, o.z] = at; if (at[2]) o.s = at[2]; } }
    // 12/16 使用者：復興大樓和敬業樓之間，沒有 QR 的那排樹都種在北牆邊的低地花臺裡（清冊座標偏北幾公尺）；敬業樓牆邊有 QR 的 4 棵（離北牆 16 m 以上）留在草坪
    { const O = nxAt(0, 0), dx = o.x - O[0], dz = o.z - O[1], s = dx * 0.894 + dz * 0.448, d = dx * 0.448 - dz * 0.894; if (s > -4 && s < 26 && d > -1 && d < 9.5) [o.x, o.z] = nxAt(Math.min(NX_BED.west[1] - 0.9, s), NX_BED.w / 2 + 0.2); /* 西側：黃椰子 4 棵、血桐 1 棵 */ if (s > 34 && s < 80 && d > -1 && d < 13.5) [o.x, o.z] = nxAt(Math.max(NX_BED.s0 + 2, Math.min(NX_BED.s1 - 2, s)), NX_BED.w / 2 + 0.2); }
    // 12/16 使用者照片：中正堂側面、勤學樓門口兩個花台上的樹
    for (const p of PLANTERS) for (const [id, at, s] of p.trees) if (id === String(o.id)) { [o.x, o.z] = at; o.s = s; }
    return o;
  });
  const roofInfo = makeBuildings({ scene, C, T, mats, shadow });
  makeProps({ scene, C, T, mats, shadow });
  // 2026-12-12 使用者：地圖上只放清冊裡的 321 棵樹；灌木、造景植物先拿掉，草地用地面的綠色表示（要恢復灌木就把 [] 換回 hedgeSpots({ C, T })）
  // 紫線花台上的樹站在花台表面（地形格子 2 m，牆邊那幾格比花台低，直接用地形高度樹幹會埋進去）
  const inBed = (x, z) => { let c = false; for (let i = 0, j = QX_BED.length - 1; i < QX_BED.length; j = i++) if ((QX_BED[i][1] > z) !== (QX_BED[j][1] > z) && x < ((QX_BED[j][0] - QX_BED[i][0]) * (z - QX_BED[i][1])) / (QX_BED[j][1] - QX_BED[i][1]) + QX_BED[i][0]) c = !c; return c; };
  const forest = createForest({ scene, trees: shown, shrubs: [], gh: (x, z) => (inBed(x, z) ? qxBedAt(x, z) + 0.1 : ((p) => (p?.y ? p.y(x, z) : T.gridH(x, z)) + (p?.h || 0))(planterOf(x, z))), fit, quality, material: solid, shadow });
  addAzaleas({ scene, material: solid, shadow, quality, list: AZALEA.map(([x, z, s]) => { const p = planterOf(x, z); return [x, p.y(x, z) + p.h - 0.1, z, s, [-0.455, 0.89]]; }) }); // 12/17 使用者：行政大樓側面花台的大棵杜鵑
  { const ix = []; for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6, a = [-29.4, -35.5], b = [-24.8, -33], p = [a[0] + (b[0] - a[0]) * t - 0.45, a[1] + (b[1] - a[1]) * t + 0.75]; if (inBed(...p)) ix.push([p[0], qxBedAt(...p) + 0.05, p[1], 0.62, [0.866, 0.5]]); const q = libAt(0.9 + k * 1.05, 6.95), r = planterOf(...q); if (r) ix.push([q[0], r.y(...q) + r.h - 0.05, q[1], 0.62, [0.866, 0.5]]); }
    addAzaleas({ scene, material: solid, shadow, quality, list: ix, petals: [0xe8402e, 0xf2563a, 0xd63323, 0xff7a4d], leaf: [0x4f8a3c, 0x5a9444, 0x467d36] }); } // 12/18 使用者照片：彩虹樓梯兩旁每層花台上的仙丹（紅花，造景）
  const terrainMeshes = makeGround({ scene, C, T, spots: forest.spots, quality, shadow, maxTex: renderer.capabilities.maxTextureSize }).meshes;
  // 校園裡的東西都不會動：不用每幀重算位置
  scene.traverse((o) => { if (o !== scene) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  [hemi, sun].forEach((o) => (o.matrixAutoUpdate = true));

  /* ---------- 建築名稱 ---------- */
  const bldgLabels = [];
  C.buildings.forEach((b) => {
    if (b.name === "司令台") return;
    const el = document.createElement("div");
    el.className = "bldg";
    el.textContent = b.name;
    const lab = new CSS2DObject(el);
    lab.position.set(b.c[0], b.top + (b.name === "中正堂" ? 8 : 3), b.c[1]);
    scene.add(lab);
    bldgLabels.push(el);
  });

  /* ---------- 遠山：三層山稜剪影。北邊（-z）是陽明山方向，山最高；南邊是盆地，只留低矮丘陵。
     不吃場景的霧，越遠越淡、越偏藍，山腳融進地平線。 ---------- */
  let wxFog = 1; // 天氣的霧距倍數（1＝晴天；陰天、下雨變小＝遠處更早變淡），applyCam 會用到，所以放在前面
  const timeU = { value: 0 };
  const ridgeH = (a, layer) => {
    const north = Math.max(0, Math.cos(a));            // a = 0 是正北
    const ne = Math.max(0, Math.cos(a - 0.9));          // 東北再一個山頭
    const base = 70 + 160 * Math.pow(north, 1.6) + 80 * Math.pow(ne, 3);
    const wig = Math.sin(a * 7 + layer * 2.1) * 0.18 + Math.sin(a * 17 + layer) * 0.08 + Math.sin(a * 3.3 + layer * 5) * 0.14;
    return base * (0.75 + layer * 0.12) * (1 + wig);
  };
  const ridges = []; // 陰天、下雨時整片調暗
  [[2700, 0xb4cfdf, 2], [2250, 0xa3c6c3, 1], [1800, 0x9cc0a2, 0]].forEach(([R, hex, layer]) => {
    const p = [], c = [], N = 120, top = new THREE.Color(hex), foot = new THREE.Color(SKY_HORIZON);
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, h0 = ridgeH(a0, layer), h1 = ridgeH(a1, layer);
      const x0 = Math.sin(a0) * R, z0 = -Math.cos(a0) * R, x1 = Math.sin(a1) * R, z1 = -Math.cos(a1) * R;
      p.push(x0, -30, z0, x1, -30, z1, x1, h1, z1, x0, -30, z0, x1, h1, z1, x0, h0, z0);
      [foot, foot, top, foot, top, top].forEach((k) => c.push(k.r, k.g, k.b));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
    m.renderOrder = -1;
    scene.add(m);
    ridges.push(m);
  });

  /* ---------- 天空：上藍下淡的漸層＋慢慢飄的雲＋太陽光暈。
     雲的形狀先算成一張小圖，畫的時候只要查兩次（以前每個像素要即時算八層雜訊，手機很吃力）。 ---------- */
  const cloudTex = (() => {
    const N = 256, data = new Uint8Array(N * N * 4), r = rng(77), grids = [4, 8, 16, 32, 64].map((n) => ({ n, v: Float32Array.from({ length: n * n }, r) }));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, a = 0.5;
      for (const { n, v } of grids) {
        const fx = (x / N) * n, fy = (y / N) * n, i = Math.floor(fx), j = Math.floor(fy), u = (fx - i) ** 2 * (3 - 2 * (fx - i)), w = (fy - j) ** 2 * (3 - 2 * (fy - j));
        const g = (p, q) => v[(q % n) * n + (p % n)];
        s += a * ((g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w); a *= 0.5;
      }
      const k = (y * N + x) * 4; data[k] = data[k + 1] = data[k + 2] = Math.min(255, s * 262); data[k + 3] = 255;
    }
    const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  })();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: timeU, uCloud: { value: cloudTex },
      uTop: { value: new THREE.Color(0x6fb4e2) },
      uHorizon: { value: new THREE.Color(SKY_HORIZON) },
      uSun: { value: sun.position.clone().normalize() },
      uCover: { value: 0 },   // 天氣：0＝晴天的零散雲，1＝整片雲
      uGray: { value: 0 },    // 天氣：雲有多灰（下雨、雷雨比較暗）
    },
    vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir;
uniform sampler2D uCloud;
uniform float uTime, uCover, uGray; uniform vec3 uTop, uHorizon, uSun;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uTop, pow(max(d.y, 0.0), 0.45));
  float sd = max(dot(d, uSun), 0.0), sunVis = 1.0 - uCover * 0.85;   // 雲越多，太陽光暈越淡
  col += vec3(1.0, 0.9, 0.72) * (pow(sd, 6.0) * 0.14 + pow(sd, 160.0) * 0.4) * sunVis;
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.1) * 0.2, wind = vec2(uTime * 0.0012, uTime * 0.0005) * (1.0 + uGray);
    float c = texture2D(uCloud, uv + wind).r * 0.65 + texture2D(uCloud, uv * 2.3 - wind * 1.7).r * 0.35;
    float cover = smoothstep(0.5 - uCover * 0.42, 0.74 - uCover * 0.3, c), shade = smoothstep(0.5 - uCover * 0.2, 0.85, c);
    vec3 cloud = mix(vec3(1.0, 0.99, 0.97), vec3(0.83, 0.86, 0.9), shade * 0.7);
    cloud = mix(cloud, vec3(0.50, 0.55, 0.60) * (0.85 + shade * 0.15), uGray * (0.4 + shade * 0.6));   // 雨雲：灰、厚的地方更暗
    col = mix(col, cloud, cover * smoothstep(0.0, 0.2, d.y) * (0.85 + uCover * 0.12));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);

  /* ---------- 雲影（2026-12-12）：晴天、多雲時，大片柔和的影子慢慢飄過地面、屋頂和樹。
     不多畫任何東西：在校園原本的材質裡，把「太陽直射的那份光」乘上雲的濃淡（跟天上的雲用同一張雲圖、同一個風向）。
     uAmt 跟著陽光強弱走：陰天、下雨陽光本來就弱，影子自然看不出來。偏好減少動態時 uTime 停住，影子也不動。 ---------- */
  // uCSOff：每次打開從雲圖的不同位置開始，不然每次一進來雲影的位置都一樣
  const cloudShadow = { uCSTex: { value: cloudTex }, uCSTime: timeU, uCSAmt: { value: 1 }, uCSOff: { value: new THREE.Vector2(Math.random(), Math.random()) } };
  const patched = new Set();
  scene.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || !m || patched.has(m) || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
    patched.add(m);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, cloudShadow);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vCSW;")
        .replace("#include <project_vertex>", `#include <project_vertex>
  vec4 csw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  csw = instanceMatrix * csw;
  #endif
  vCSW = (modelMatrix * csw).xz;`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vCSW; uniform sampler2D uCSTex; uniform float uCSTime, uCSAmt; uniform vec2 uCSOff;")
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  {
    vec2 csUv = vCSW / 300.0 + vec2(0.92, 0.38) * uCSTime * 0.006 + uCSOff;   // 一塊雲影約幾十公尺，每秒飄將近 2 公尺
    float csC = texture2D(uCSTex, csUv).r * 0.7 + texture2D(uCSTex, csUv * 2.1 + 0.37).r * 0.3;
    float csK = uCSAmt * smoothstep(0.43, 0.58, csC), csShade = 1.0 - 0.8 * csK;
    reflectedLight.directDiffuse *= csShade;
    reflectedLight.directSpecular *= csShade;
    reflectedLight.indirectDiffuse *= 1.0 - 0.12 * csK;   // 天光也稍微暗一點，影子才看得出來
  }`);
    };
  });

  /* ---------- 校園上空的小白雲（2026-12-12）：幾朵棉花雲順著風慢慢飄過，飄出去就從上風處再進來。
     每朵是一塊網格（共 4 次繪製，看不到的不畫）。鏡頭拉近、低於雲的高度時淡掉，才不會擋住校園；陰天以後也淡掉（天空已經整片雲）。 ---------- */
  const WIND = new V3(0.92, 0, 0.38).normalize(), SIDE = new V3(-WIND.z, 0, WIND.x), PUFF_SPAN = 520;
  const puffMat = new THREE.MeshLambertMaterial({ color: 0xeef3f8, emissive: 0x3a4148, flatShading: true, transparent: true, opacity: 0, fog: false });
  const puffs = [];
  {
    const r = rng(4242);
    for (let n = 0; n < 4; n++) {
      const parts = [], len = 3 + Math.floor(r() * 3);
      for (let i = 0; i < len; i++) {
        const rad = 4.5 + r() * 3.5 + (i > 0 && i < len - 1 ? 2.5 : 0);   // 中間的大、兩頭小
        parts.push(new THREE.IcosahedronGeometry(rad, 1).scale(1, 0.7, 0.85).translate((i - (len - 1) / 2) * 6 + (r() - 0.5) * 2, (r() - 0.3) * 2.5, (r() - 0.5) * 4));
      }
      const m = new THREE.Mesh(mergeGeometries(parts), puffMat.clone());
      parts.forEach((p) => p.dispose());
      m.rotation.y = Math.atan2(-WIND.z, WIND.x) + (r() - 0.5) * 0.5;
      m.renderOrder = 6;
      // along＝順風方向上的位置（會一直增加），side＝橫向位置，y＝高度
      puffs.push({ m, along: (n / 4) * PUFF_SPAN + r() * 60, side: (r() - 0.5) * 260, y: 62 + r() * 18, speed: 1.1 + r() * 0.5 });
      scene.add(m);
    }
  }
  function stepPuffs(dt) {
    const fade = Math.min(1, Math.max(0, (cloudShadow.uCSAmt.value - 0.2) / 0.5));
    let any = false;
    for (const p of puffs) {
      if (!reduced) p.along += p.speed * dt;
      const a = (((p.along % PUFF_SPAN) + PUFF_SPAN) % PUFF_SPAN) - PUFF_SPAN / 2;
      p.m.position.set(WIND.x * a + SIDE.x * p.side, p.y, WIND.z * a + SIDE.z * p.side);
      // 飄進飄出的兩端慢慢出現／消失；鏡頭要高出雲 25 公尺以上才看得到
      const edge = Math.min(1, (PUFF_SPAN / 2 - Math.abs(a)) / 60), above = Math.min(1, Math.max(0, (camera.position.y - p.y - 25) / 40));
      p.m.material.opacity = edge * above * fade * 0.85;
      p.m.visible = p.m.material.opacity > 0.01;
      any ||= p.m.visible;
    }
    return any;
  }

  /* ---------- 校園的鳥（map-birds.js）：3 群停在屋頂、樹上，不定時飛到別的地方 ---------- */
  const birds = createBirds({ scene, trees: shown, forest, roofInfo, weather: () => wxKind, reduced });
  /* ---------- 校狗 3 隻、校貓 4 隻（map-animals.js）：各自在校園裡走走、休息，下雨躲到屋簷下 ---------- */
  const animals = nav ? createAnimals({ scene, C, T, nav, trees: shown, weather: () => wxKind, reduced }) : null;

  let labelsDirty = true, wakeT = 0;
  const wake = () => { wakeT = performance.now() + 600; }; // 有動靜：接下來 0.6 秒全速畫

  /* ---------- 鏡頭用：點 (x, y, z) 是否在某棟建築裡面（多留 0.6 公尺），或鑽進山坡裡 ---------- */
  function inBuilding(x, y, z) {
    if (y < T.gridH(x, z) + 0.6) return true;
    for (const b of C.buildings) {
      if (y > b.top + 1.4) continue;
      if (!insidePoly(x, z, b.poly)) continue;
      if (y > b.floor && y < b.floor + 3.3 && T.inPassage(x, z)) continue; // 穿堂裡面是空的
      return true;
    }
    return false;
  }

  /* ---------- 樹：鏡頭一動就重排；近看時擋在鏡頭和小人中間的，先藏起樹冠只留樹幹 ---------- */
  const tmp = new THREE.Object3D();
  let sightHide = null;
  function clearView(ax, az, bx, bz, near) {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    // 12/17：走進樹蔭底下（例如往水塔的石板路）時，蓋住小人的樹冠也收起來，不管鏡頭多高
    const c = camera.position, hx = me.x - c.x, hy = me.y + 1 - c.y, hz = me.z - c.z, over = (o) => {
      const rx = o.b.rx * o.s, k = rx / (o.b.ry * o.s), px = c.x - o.x, py = (c.y - o.y - o.b.cy * o.s) * k, pz = c.z - o.z, dy = hy * k;
      const A = hx * hx + dy * dy + hz * hz || 1, u = Math.max(0, Math.min(1, -(px * hx + py * dy + pz * hz) / A));
      return Math.hypot(px + hx * u, py + dy * u, pz + hz * u) < rx * 0.95;
    };
    if (!near) { sightHide = cam.d < 70 ? over : null; return; }
    sightHide = (o) => {
      if (over(o)) return true;
      if (featuredIds.has(o.id)) return false;
      const u = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L));
      return u < 0.95 && Math.hypot(o.x - ax - dx * u, o.z - az - dz * u) < 3.2; // u < 0.95：小人身後的樹不用藏
    };
  }

  // 已解鎖的一般樹頭上的葉子標記：2026-12-12 使用者要求先拿掉（解鎖狀態照樣記錄，只是地圖上不標）

  /* ---------- 主角樹（樹形跟著樹種，比一般樹大；光圈與名牌） ---------- */
  const featuredViews = new Map();
  // 主角樹暫時不在地圖上標出來（2026-12-05 使用者決定）：不顯示名牌與地上的光圈，樹模型照樣有、點了照樣能看資料。
  // 之後要恢復，把這裡改成 true 即可。
  const SHOW_FEATURED = false;
  const ringGeo = new THREE.RingGeometry(5.2, 6.4, 36).rotateX(-Math.PI / 2);
  featured.forEach((f) => {
    const t = forest.get(f.id);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.position.set(t.x, gh(t.x, t.z) + 0.5, t.z);
    ring.visible = SHOW_FEATURED;
    scene.add(ring);
    const el = document.createElement("button");
    el.type = "button";
    el.className = "pin";
    // 標記不放編號：圓形小圖示（未解鎖是葉子、解鎖後變勾勾）＋樹名；拉遠時只剩圖示
    el.innerHTML = `<span class="mk" aria-hidden="true"><svg class="leaf" viewBox="0 0 16 16"><path d="M13.5 2.5C7 2.5 3 5.5 3 10.2c0 1.2.4 2.2 1 3l-1.5 1.3.8.8L4.8 14c.8.6 1.9 1 3 1 4.7 0 7.2-4.4 5.7-12.5zM6 12.3c1.5-2.4 3.4-4.3 5.6-5.8-1.7 2-3.4 3.9-5 6.3z"/></svg><svg class="ok" viewBox="0 0 16 16"><path d="M6.4 11.6 3 8.2l1.2-1.2 2.2 2.2 5.4-5.4L13 5z"/></svg></span><span class="nm">${esc(f.sp.split("/")[0])}</span>`;
    el.setAttribute("aria-label", `主角樹 ${f.sp.split("/")[0]}`);
    el.addEventListener("click", (e) => { e.stopPropagation(); onTapTree?.(f.id); });
    const pin = new CSS2DObject(el);
    pin.position.set(t.x, forest.top(f.id) + 3, t.z);
    if (SHOW_FEATURED) scene.add(pin);
    featuredViews.set(f.id, { tree: t, ring, pin: el, pinObj: pin, name: f.sp.split("/")[0], k: 0 });
  });

  /* ---------- 小人（和角色頁共用 buildAvatar）---------- */
  const A = buildAvatar(false); // 校園的影子只算一次，會走動的小人改用腳下一圈柔和的暗影
  // 小人畫在光圈（renderOrder 10、11）上面；積木小人換造型會換新的網格，所以每次都要重設
  const mergeA = () => A.root.traverse((o) => { if (o.isMesh) o.renderOrder = 12; });
  const avatar = A.root, body = A.body;
  // 真人比例：模型含帽子約 3.1 單位高 → 縮成約 1.7 公尺。
  // 從高處看時人會很小，靠腳下光圈（隨遠近放大）和「你」標籤讓學生找得到自己。
  const AV_SCALE = 0.55;
  avatar.scale.setScalar(AV_SCALE);
  // 光圈用亮綠色＋深綠外框（比草地亮很多，外框讓它在操場上也分得出來）；關掉深度測試，走到哪都畫在地面、樹、操場之上。
  // 畫的順序：場景 → 光圈外框(10) → 黃圈(11) → 小人(12)，所以小人仍站在光圈上面。
  const marker = new THREE.Group();
  for (const [r0, r1, color, order] of [[1.22, 2.3, 0x10331d, 10], [1.4, 2.1, 0x4cff7a, 11]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, fog: false }));
    ring.renderOrder = order;
    ring.frustumCulled = false;
    marker.add(ring);
  }
  marker.position.y = 0.25;
  scene.add(marker);
  avatar.renderOrder = 12;
  scene.add(avatar);
  const blob = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, "rgba(40,36,60,.55)"); q.addColorStop(0.5, "rgba(40,36,60,.3)"); q.addColorStop(1, "rgba(40,36,60,0)");
    g.fillStyle = q; g.fillRect(0, 0, 64, 64);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    m.renderOrder = 9;
    scene.add(m);
    return m;
  })();
  const youEl = document.createElement("div");
  youEl.className = "you";
  youEl.textContent = "你";
  const youTag = new CSS2DObject(youEl);
  scene.add(youTag);

  const setAvatar = (cfg) => { A.set(cfg); mergeA(); wake(); };

  const me = { x: 0, z: 0, y: 0, heading: 0, path: null, onArrive: null, walkT: 0 };
  function placeAvatar() {
    const y = gh(me.x, me.z);
    me.y = y;
    avatar.position.set(me.x, y, me.z);
    blob.position.set(me.x, y + 0.06, me.z);
    marker.position.set(me.x, y + 0.12, me.z);
    // 「你」標籤：近看時在頭頂上方，遠看時抬高一點，避免被樹冠擋住
    youTag.position.set(me.x, y + 2.7 + Math.max(0, cam.d - 40) * 0.03, me.z);   // 積木小人的帽子比較寬高，標籤再抬高一點
  }

  /* ---------- 定位光圈、瞬移特效 ---------- */
  const accRing = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x3a86ff, transparent: true, opacity: 0, depthWrite: false }));
  accRing.position.y = 0.3;
  scene.add(accRing);
  const flash = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 30, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xbff7d0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(flash);
  let flashT = 0, accT = 0;

  /* ---------- 鏡頭 ---------- */
  // 俯角跟著遠近自動變（學生不能自己調）：遠看約 56° 俯視全校，拉近時慢慢放平到約 9°，像站在小人身後。
  // 視角上下各 19°，俯角要小於 19° 才看得到地平線、遠山和天空
  const PITCH_FAR = 0.98, PITCH_NEAR = 0.16;
  const TILT_NEAR = 8, TILT_FAR = 130;             // 這段距離之間漸變（用對數，縮放時變化比較均勻）
  const EYE_Y = 1.5;                               // 放平時鏡頭看向頭頂附近，小人落在畫面下半
  const tiltOf = (d) => {
    const u = THREE.MathUtils.clamp(Math.log(d / TILT_NEAR) / Math.log(TILT_FAR / TILT_NEAR), 0, 1);
    return u * u * (3 - 2 * u);                     // 0 = 最平，1 = 俯視
  };
  // 學生自己調角度（2026-12-08）：兩指一起上下滑（電腦 Shift／右鍵上下拖）。調過就固定在那個角度，
  // 縮放不會再自動變；按指北針、看全校、回到小人才回到自動。範圍：拉近 5°～89°，拉遠時至少 35°
  // （太平會跑到校園外貼地，看到地圖外的空白）。不做到 90°：正對下方時算不出畫面的「上」，會亂轉。
  const TILT_MAX = THREE.MathUtils.degToRad(89), TILT_MIN_NEAR = THREE.MathUtils.degToRad(5), TILT_MIN_FAR = THREE.MathUtils.degToRad(35);
  const tiltMin = (d) => TILT_MIN_NEAR + (TILT_MIN_FAR - TILT_MIN_NEAR) * tiltOf(d);
  // yaw：鏡頭繞目標點水平旋轉的角度（0 = 正北朝上）；tilt：學生自己調的俯角（null＝自動）
  const cam = { tx: 0, tz: 10, d: 300, yaw: 0, goal: null, follow: false, tilt: null, tilting: false };
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const bx = C.boundary.map((p) => p[0]), bz = C.boundary.map((p) => p[1]);
  const lim = { x0: Math.min(...bx) - 30, x1: Math.max(...bx) + 30, z0: Math.min(...bz) - 30, z1: Math.max(...bz) + 30 };
  const D_MIN = 7, D_MAX = 460;
  function homeDistance() {
    const aspect = stage.clientWidth / Math.max(stage.clientHeight, 1);
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    return Math.min(D_MAX, 150 / Math.sin(Math.min(vHalf, hHalf)));
  }
  function applyCam() {
    cam.tx = THREE.MathUtils.clamp(cam.tx, lim.x0, lim.x1);
    cam.tz = THREE.MathUtils.clamp(cam.tz, lim.z0, lim.z1);
    cam.d = THREE.MathUtils.clamp(cam.d, D_MIN, D_MAX);
    cam.yaw = wrapAngle(cam.yaw);
    const k = tiltOf(cam.d);
    let pitch = PITCH_NEAR + (PITCH_FAR - PITCH_NEAR) * k;
    if (cam.tilt !== null) pitch = cam.tilt = THREE.MathUtils.clamp(cam.tilt, tiltMin(cam.d), TILT_MAX);
    // 看的那一點的地面高度：慢慢跟上（走過擋土牆、樓梯時畫面不會一下跳上跳下）
    const gT = gh(cam.tx, cam.tz);
    camG = camG === null || Math.abs(gT - camG) < 0.02 ? gT : camG + (gT - camG) * 0.2;
    const lookY = camG + EYE_Y * (1 - k);
    // 視線被校舍擋住：鏡頭往上抬，越過屋頂看下來（已經比 1.35 高就不動）
    if (cam.d < 160) for (let n = 0; n < 10 && pitch < 1.35 && sightBlocked(pitch, lookY); n++) pitch = Math.min(1.35, pitch + 0.08);
    // 抬高／放低要慢慢來，不要一下跳過去（學生正在用手指調的時候直接跟手）
    const now = performance.now();
    const step = Math.min(0.05, (now - pitchT) / 1000);
    pitchT = now;
    pitchGoal = pitch;
    pitchNow = pitchNow === null || cam.tilting ? pitch : pitchNow + (pitch - pitchNow) * (1 - Math.exp(-step * 8));
    pitch = pitchNow;
    // 鏡頭放低時可能鑽進校舍：沿視線往小人方向拉近，直到不在建築裡（只影響畫面，不改 cam.d）
    let de = cam.d;
    const sx = Math.sin(cam.yaw) * Math.cos(pitch), sz = Math.cos(cam.yaw) * Math.cos(pitch), sy = Math.sin(pitch);
    if (cam.d < 80) while (de > 2.5 && inBuilding(cam.tx + sx * de, lookY + sy * de, cam.tz + sz * de)) de *= 0.88;
    camera.position.set(cam.tx + sx * de, lookY + sy * de, cam.tz + sz * de);
    // 鏡頭低於樹冠高度時才需要清視線
    clearView(camera.position.x, camera.position.z, cam.tx, cam.tz, camera.position.y - camG < 9);
    camera.lookAt(cam.tx, lookY, cam.tz);
    const near = THREE.MathUtils.clamp(cam.d * 0.04, 0.5, 20);
    camera.near = near; camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    forest.update(camera, sightHide); // 只放畫面裡看得到的樹
    labelsDirty = true; wake();
    // 霧跟著鏡頭遠近走：校園保持清楚，校外慢慢淡掉
    setFog(); // 陰天、下雨時霧拉近（wxFog）
    // 腳下光圈：近看約 1 公尺寬，遠看跟著放大，螢幕上大小差不多
    marker.scale.setScalar(THREE.MathUtils.clamp(cam.d * 0.014, 0.4, 6));
    youTag.position.y = me.y + 2.3 + Math.max(0, cam.d - 40) * 0.03;
    const far = cam.d > 230;
    if (far !== lastFar) { lastFar = far; bldgLabels.forEach((el) => el.classList.toggle("hide", far)); }
    stage.classList.toggle("far", cam.d > 330);
    const tilted = cam.tilt !== null;
    if (cam.yaw !== lastYaw || tilted !== lastTilted) { lastYaw = cam.yaw; lastTilted = tilted; onView?.({ yaw: cam.yaw, tilted }); }
  }
  let lastTilted = false;
  // 開始調角度：從畫面上現在的角度接著調，不會跳
  const tiltNow = () => pitchNow ?? (PITCH_NEAR + (PITCH_FAR - PITCH_NEAR) * tiltOf(cam.d));
  let lastFar = null, lastYaw = null, pitchNow = null, pitchGoal = 0, pitchT = 0, camG = null;
  // 從目標點往鏡頭方向取樣，看中間有沒有校舍（最靠近小人的 15% 不算，避免小人貼牆時一直判定被擋）
  function sightBlocked(pitch, lookY) {
    const cx = Math.sin(cam.yaw) * Math.cos(pitch), cz = Math.cos(cam.yaw) * Math.cos(pitch), cy = Math.sin(pitch);
    for (let i = 3; i <= 20; i++) {
      const s = (cam.d * i) / 20;
      if (inBuilding(cam.tx + cx * s, lookY + cy * s, cam.tz + cz * s)) return true;
    }
    return false;
  }
  function focus(x, z, d = null, instant = reduced, yaw = cam.yaw) {
    const goal = { tx: x, tz: z, d: d ?? cam.d, yaw };
    if (instant) { Object.assign(cam, goal); cam.goal = null; applyCam(); }
    else cam.goal = goal;
  }

  /* ---------- 觸控：一指平移、兩指縮放＋旋轉、點擊；電腦：右鍵或 Shift 拖曳旋轉 ---------- */
  const el = renderer.domElement;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new V3(0, 1, 0), 0);
  const pointers = new Map();
  let gesture = null; // { kind: 'pan'|'pinch'|'turn', ... }
  let tapCandidate = null;
  const ROT_START = 0.2; // 兩指要先扭超過約 11° 才開始旋轉，避免縮放時不小心轉到
  // 兩指上下滑調角度：兩指都要往同方向移動超過 TILT_START 像素、指距變化小於 TILT_SPREAD 才算（小學生容易誤觸，門檻放寬一點）
  const TILT_START = 18, TILT_SPREAD = 28, TILT_SPEED = 2.2; // 滑完整個畫面高度約轉 126°
  const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  // 把地面上的 anchor 點拉回到螢幕上的 (cx, cy)
  function pinAnchor(anchor, cx, cy) {
    const p = anchor && groundAt(cx, cy);
    if (p) { cam.tx += anchor.x - p.x; cam.tz += anchor.z - p.z; applyCam(); }
  }
  el.addEventListener("contextmenu", (e) => e.preventDefault());

  function groundAt(cx, cy) {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const p = new V3();
    ground.constant = -(camG ?? 0); // 拖曳、縮放用「看的那一點」的地面高度當平面，手感跟平地一樣
    return ray.ray.intersectPlane(ground, p) ? p : null;
  }
  function startGesture(turn = false) {
    const pts = [...pointers.values()];
    cam.goal = null;
    if (pts.length === 1 && turn) {
      // 電腦：右鍵／Shift 拖曳，左右拖動 = 繞畫面中心旋轉
      const r = el.getBoundingClientRect();
      gesture = { kind: "turn", x0: pts[0].x, y0: pts[0].y, yaw0: cam.yaw, tilt0: tiltNow(), tiltOn: false, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      gesture.anchor = groundAt(gesture.cx, gesture.cy);
    } else if (pts.length === 1) {
      gesture = { kind: "pan", anchor: groundAt(pts[0].x, pts[0].y) };
    } else if (pts.length >= 2) {
      const [a, b] = pts;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesture = {
        kind: "pinch", dist0: Math.hypot(a.x - b.x, a.y - b.y) || 1, d0: cam.d, anchor: groundAt(mid.x, mid.y),
        ang0: angleOf(a, b), yaw0: cam.yaw, rotating: false,
        a0: { ...a }, b0: { ...b }, tilt: false, noTilt: false, tx0: cam.tx, tz0: cam.tz,
      };
    }
  }
  el.addEventListener("pointerdown", (e) => {
    try { el.setPointerCapture(e.pointerId); } catch { /* 有些瀏覽器對合成事件會丟錯，不影響操作 */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const turn = e.pointerType === "mouse" && (e.button === 2 || e.shiftKey);
    tapCandidate = pointers.size === 1 && !turn ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    startGesture(turn);
  });
  el.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tapCandidate && Math.hypot(e.clientX - tapCandidate.x, e.clientY - tapCandidate.y) > 8) tapCandidate = null;
    if (!gesture) return;
    const pts = [...pointers.values()];
    if (gesture.kind === "pan" && pts.length === 1 && gesture.anchor) {
      const p = groundAt(pts[0].x, pts[0].y);
      if (p) {
        // 鏡頭放平時，手指在地平線附近一動，地面點會差很遠：每次最多移動鏡頭距離的一半
        let dx = gesture.anchor.x - p.x, dz = gesture.anchor.z - p.z;
        const m = Math.hypot(dx, dz), cap = cam.d * 0.5;
        if (m > cap) { dx *= cap / m; dz *= cap / m; }
        cam.tx += dx; cam.tz += dz; cam.follow = false; applyCam();
      }
    } else if (gesture.kind === "turn" && pts.length === 1) {
      cam.yaw = gesture.yaw0 - ((pts[0].x - gesture.x0) / Math.max(el.clientWidth, 1)) * Math.PI * 1.5;
      // 上下拖：調角度（往上拖＝放平、往下拖＝抬高）；先拖超過一點點才開始，左右轉的時候不會順便改到
      const dyT = pts[0].y - gesture.y0;
      if (!gesture.tiltOn && Math.abs(dyT) > 12) { gesture.tiltOn = true; gesture.y0 = pts[0].y; gesture.tilt0 = tiltNow(); }
      if (gesture.tiltOn) { cam.tilt = gesture.tilt0 + ((pts[0].y - gesture.y0) / Math.max(el.clientHeight, 1)) * TILT_SPEED; cam.tilting = true; }
      applyCam();
      // 調角度時繞著看的那一點轉（不用畫面中心的地面點去拉，放平時那一點會跑很遠）
      if (!gesture.tiltOn) pinAnchor(gesture.anchor, gesture.cx, gesture.cy);
    } else if (gesture.kind === "pinch" && pts.length >= 2 && gesture.tilt) {
      // 兩指一起上下滑：只改角度，不縮放、不旋轉
      const my = (pts[0].y + pts[1].y) / 2;
      cam.tilt = gesture.tilt0 + ((my - gesture.my0) / Math.max(el.clientHeight, 1)) * TILT_SPEED;
      cam.tilting = true;
      applyCam();   // 繞著看的那一點轉，位置不動
    } else if (gesture.kind === "pinch" && pts.length >= 2) {
      const [a, b] = pts;
      // 判斷是不是「兩指一起上下滑」：兩指往同一個方向上下移動、指距幾乎沒變、沒在扭
      if (!gesture.tilt && !gesture.noTilt && !gesture.rotating) {
        const da = a.y - gesture.a0.y, db = b.y - gesture.b0.y;
        const spread = Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - gesture.dist0);
        if (spread > TILT_SPREAD) gesture.noTilt = true;     // 已經在縮放了：這次就不調角度
        else if (Math.sign(da) === Math.sign(db) && Math.min(Math.abs(da), Math.abs(db)) > TILT_START) {
          Object.assign(gesture, { tilt: true, tilt0: tiltNow(), my0: (a.y + b.y) / 2 });
          // 判斷前那一點點縮放、平移還原
          cam.d = gesture.d0; cam.yaw = gesture.yaw0; cam.tx = gesture.tx0; cam.tz = gesture.tz0;
          applyCam();
          return;
        }
      }
      cam.d = gesture.d0 * (gesture.dist0 / (Math.hypot(a.x - b.x, a.y - b.y) || 1));
      const dAng = wrapAngle(angleOf(a, b) - gesture.ang0);
      if (!gesture.rotating && Math.abs(dAng) > ROT_START) {
        // 開始旋轉：從這一刻的角度接著轉，畫面不會突然跳
        gesture.rotating = true;
        gesture.ang0 = angleOf(a, b);
        gesture.yaw0 = cam.yaw;
      }
      // 手指順時針扭，地圖跟著順時針轉
      if (gesture.rotating) cam.yaw = gesture.yaw0 + wrapAngle(angleOf(a, b) - gesture.ang0);
      applyCam();
      pinAnchor(gesture.anchor, (a.x + b.x) / 2, (a.y + b.y) / 2);
      cam.follow = false;
    }
  });
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (e.type === "pointerup" && tapCandidate && pointers.size === 0 && performance.now() - tapCandidate.t < 500) handleTap(e.clientX, e.clientY);
    tapCandidate = null;
    gesture = null;
    if (cam.tilting) { cam.tilting = false; applyCam(); }
    if (pointers.size) startGesture();
  }
  el.addEventListener("pointerup", endPointer);
  el.addEventListener("pointercancel", endPointer);
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    const before = groundAt(e.clientX, e.clientY);
    cam.d *= Math.exp(e.deltaY * 0.0012);
    cam.goal = null;
    applyCam();
    const after = groundAt(e.clientX, e.clientY);
    if (before && after) { cam.tx += before.x - after.x; cam.tz += before.z - after.z; applyCam(); }
  }, { passive: false });

  function handleTap(cx, cy) {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = forest.pick(ray.ray);
    if (hit) return onTapTree?.(hit);
    // 點地面：打到真正的地形（山坡、平台）
    const g = terrainMeshes.length && ray.intersectObjects(terrainMeshes, false)[0];
    if (g) return onTapGround?.(g.point.x, g.point.z);
    const p = new V3();
    ground.constant = -(camG ?? 0);
    if (ray.ray.intersectPlane(ground, p)) onTapGround?.(p.x, p.z);
  }

  /* ---------- 移動 ---------- */
  const SPEED = 7; // 公尺／秒（小跑步；真人比例下 11 看起來像衝刺）
  function walk(path, onArrive) {
    me.path = path && path.length ? path.map((p) => [...p]) : null;
    me.onArrive = onArrive || null;
    cam.follow = true;
    if (!me.path) { const cb = me.onArrive; me.onArrive = null; cb?.(); }
  }
  function stop() { me.path = null; me.onArrive = null; }
  function teleport(x, z, acc = 0) {
    stop();
    me.x = x; me.z = z;
    placeAvatar();
    flashT = 1;
    if (acc > 0) { accRing.scale.setScalar(acc); accT = 4; }
    focus(x, z, Math.min(cam.d, 120));
  }

  /* ---------- 狀態標示 ---------- */
  function setUnlocked(unlocks) {
    featuredViews.forEach((v, id) => {
      const on = !!unlocks[id];
      v.ring.material.color.set(on ? 0x3fbf6a : 0xffc23d);
      v.pin.classList.toggle("done", on);
    });
    wake();
  }
  // 今日主角樹：就算主角樹平常不標（SHOW_FEATURED=false），今天輪到的那一棵也要顯示光圈和「今日主角樹」標記。
  // 標記不寫樹名，留給學生自己去認。
  let dailyId = null;
  function setDaily(id) {
    const old = featuredViews.get(dailyId);
    if (old) {
      old.ring.visible = SHOW_FEATURED;
      old.pin.classList.remove("daily");
      old.pin.querySelector(".nm").textContent = old.name;
      old.pin.setAttribute("aria-label", `主角樹 ${old.name}`);
      if (!SHOW_FEATURED) scene.remove(old.pinObj);
    }
    dailyId = id;
    const v = featuredViews.get(id);
    if (!v) return;
    v.ring.visible = true;
    v.pin.classList.add("daily");
    v.pin.querySelector(".nm").textContent = "今日主角樹";
    v.pin.setAttribute("aria-label", "今日主角樹");
    scene.add(v.pinObj);
    labelsDirty = true; wake();
  }
  function featuredPos(id) { const v = featuredViews.get(id); return v ? { x: v.tree.x, z: v.tree.z } : null; }
  let selectedId = null;
  function select(id) {
    selectedId = id;
    featuredViews.forEach((v, fid) => v.pin.classList.toggle("active", fid === id));
    wake();
  }

  /* ---------- 尺寸、迴圈 ---------- */
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    el.style.width = w + "px";
    el.style.height = h + "px";
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyCam();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  /* ---------- 天氣（2026-12-08）：晴、多雲、陰、雨、雷雨。天氣資料由 app.js 給（public/js/weather.js）。
     只動天空的雲量／灰度、陽光強弱、霧的顏色與遠近、遠山明暗，再加雨絲和偶爾的閃電；切換時幾秒內慢慢變過去。 ---------- */
  const WX = {
    //          天頂色     地平線／霧色 雲量 雲灰  陽光  環境光 環境光色   遠山色     霧距  雨量
    sunny:    [0x6fb4e2, 0xe6eeee, 0.00, 0.00, 2.05, 1.85, 0xdcecff, 0xffffff, 1.00, 0],
    cloudy:   [0x86b6d6, 0xe2e9ea, 0.45, 0.10, 1.00, 1.78, 0xd2e0f0, 0xf0f2f3, 0.92, 0],
    overcast: [0xa4b0b8, 0xd6dcdf, 1.00, 0.35, 0.45, 1.72, 0xd5dde6, 0xcfd5d9, 0.78, 0],
    rain:     [0x8996a0, 0xc2cacf, 1.00, 0.60, 0.28, 1.45, 0xc3cfdb, 0xb2babf, 0.62, 1],
    storm:    [0x66727d, 0xa7b0b7, 1.00, 0.85, 0.18, 1.12, 0xb2bfce, 0x929ca4, 0.52, 1.5],
  };
  const wxState = (k) => {
    const p = WX[k] || WX.sunny;
    return { top: new THREE.Color(p[0]), hor: new THREE.Color(p[1]), cover: p[2], gray: p[3], sun: p[4], hemi: p[5], hemiSky: new THREE.Color(p[6]), ridge: new THREE.Color(p[7]), fog: p[8], rain: p[9] };
  };
  const wxNow = wxState("sunny");
  let wxGoal = null, wxKind = "sunny";
  function setFog() {
    scene.fog.near = cam.d + 110 * wxFog;
    scene.fog.far = cam.d + 480 * wxFog;
  }
  function applyWx() {
    const s = wxNow, u = sky.material.uniforms;
    u.uTop.value.copy(s.top); u.uHorizon.value.copy(s.hor); u.uCover.value = s.cover; u.uGray.value = s.gray;
    scene.fog.color.copy(s.hor);
    sun.intensity = s.sun; hemi.intensity = s.hemi; hemi.color.copy(s.hemiSky);
    cloudShadow.uCSAmt.value = Math.min(1, Math.max(0, (s.sun - 0.5) / 1.5));   // 晴天 1、多雲約 0.3、陰天以後 0
    ridges.forEach((m) => m.material.color.copy(s.ridge));
    wake();
    wxFog = s.fog; setFog();
    rainMat.uniforms.uAlpha.value = Math.min(1, s.rain) * 0.5;
    rain.geometry.setDrawRange(0, Math.round(Math.min(1, s.rain / 1.5) * RAIN_N) * 2);
    rain.visible = s.rain > 0.02 && !reduced; // 偏好減少動態：不畫雨絲，只把天色變暗
  }
  function stepWx(dt) {
    if (!wxGoal) return;
    const k = 1 - Math.exp(-dt / 1.1), g = wxGoal, s = wxNow;
    let left = 0;
    for (const key of ["top", "hor", "hemiSky", "ridge"]) { s[key].lerp(g[key], k); left = Math.max(left, Math.abs(s[key].r - g[key].r) + Math.abs(s[key].g - g[key].g) + Math.abs(s[key].b - g[key].b)); }
    for (const key of ["cover", "gray", "sun", "hemi", "fog", "rain"]) { s[key] += (g[key] - s[key]) * k; left = Math.max(left, Math.abs(g[key] - s[key])); }
    if (left < 0.002) { Object.assign(s, { ...g, top: s.top.copy(g.top), hor: s.hor.copy(g.hor), hemiSky: s.hemiSky.copy(g.hemiSky), ridge: s.ridge.copy(g.ridge) }); wxGoal = null; }
    applyWx();
  }
  function setWeather(kind, instant = false) {
    if (!WX[kind]) kind = "sunny";
    wxKind = kind;
    const g = wxState(kind);
    if (instant || reduced) {
      Object.assign(wxNow, g);
      wxGoal = null;
      applyWx();
    } else wxGoal = g;
    nextBolt = 4 + Math.random() * 6;
  }

  // 雨絲：一條條短線，放在鏡頭前方一個箱子裡循環落下（位置在 shader 算，不用每幀改資料）。
  // 跟著世界座標固定，鏡頭移動時雨不會黏在畫面上。畫質低的手機少畫一點。
  const RAIN_N = [2400, 1600, 800][quality] || 1600;
  const rainGeo = new THREE.BufferGeometry();
  {
    const seed = new Float32Array(RAIN_N * 6), end = new Float32Array(RAIN_N * 2);
    let s4 = 11;
    const r4 = () => ((s4 = (s4 * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < RAIN_N; i++) {
      const a = r4(), b = r4(), c = r4();
      seed.set([a, b, c, a, b, c], i * 6);
      end[i * 2 + 1] = 1;
    }
    rainGeo.setAttribute("position", new THREE.BufferAttribute(seed, 3));
    rainGeo.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
  }
  const rainMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uOrigin: { value: new V3() }, uBox: { value: new V3(70, 46, 70) }, uAlpha: { value: 0 } },
    vertexShader: `attribute float aEnd;
uniform float uTime; uniform vec3 uOrigin, uBox;
varying float vA;
void main() {
  vec3 s = position;   // 0～1 的亂數種子
  float speed = 24.0 + s.z * 10.0, len = 0.9 + s.x * 0.7;
  vec3 p;
  p.x = uOrigin.x + mod(s.x * uBox.x - uOrigin.x, uBox.x) - uBox.x * 0.5;
  p.z = uOrigin.z + mod(s.z * uBox.z * 7.31 - uOrigin.z, uBox.z) - uBox.z * 0.5;
  p.y = uOrigin.y - uBox.y * 0.5 + mod(s.y * uBox.y - uTime * speed, uBox.y);
  p += vec3(0.16, 1.0, 0.05) * len * aEnd;    // 上端稍微偏一點：有風的斜雨
  vA = step(0.0, p.y) * mix(0.9, 0.25, aEnd);  // 掉到地面以下的不畫；尾巴淡一點
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uAlpha; varying float vA;
void main() { gl_FragColor = vec4(0.88, 0.92, 0.96, uAlpha * vA); }`,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 5;
  rain.visible = false;
  scene.add(rain);
  const rainAt = new V3(), camDir = new V3();

  // 雷雨：偶爾閃一下（間隔 8～20 秒、很短；偏好減少動態時不閃）
  let nextBolt = 6, bolt = 0;
  function stepStorm(dt) {
    if (wxKind !== "storm" || reduced) { if (bolt) { bolt = 0; hemi.intensity = wxNow.hemi; } return; }
    nextBolt -= dt;
    if (nextBolt <= 0) { bolt = 0.45; nextBolt = 8 + Math.random() * 12; }
    if (bolt > 0) {
      bolt = Math.max(0, bolt - dt);
      // 0.45 秒內閃兩下
      const f = bolt > 0.3 ? 1 : bolt > 0.22 ? 0.15 : bolt > 0.12 ? 0.7 : 0;
      hemi.intensity = wxNow.hemi + f * 1.5;
    }
  }

  /* ---------- 省電與順暢 ----------
     1. 沒有東西在動（沒走路、沒動鏡頭、沒下雨）時，一秒只畫 24 張，手機不會發燙。
     2. 動的時候量每一張花多久：連續偏慢就把解析度降一級；降到底還是慢，樹全部改用簡化版。 */
  let active = true, raf = 0, drawn = 0, slow = 0, count = 0, lastF = 0;
  const IDLE_GAP = 1000 / 24 - 4;
  function pace(now, busy) {
    const ms = now - lastF;
    lastF = now;
    if (!busy || ms > 400) { slow = count = 0; return; }
    count++;
    slow += ms;
    if (count < 45) return;
    const avg = slow / count;
    slow = count = 0;
    if (avg < 25) return;                             // 每秒 40 張以上就不動它
    if (ratio > Q.min + 0.01) { ratio = Math.max(Q.min, ratio - 0.25); renderer.setPixelRatio(ratio); resize(); }
    else if (!simple && avg > 33) { simple = true; forest.simplify(); applyCam(); }
  }
  let simple = false;
  const clock = new THREE.Clock();
  function frame() {
    raf = 0;
    if (!active) return;
    const now = performance.now(), moving = !!(me.path || cam.goal || gesture || wxGoal || rain.visible || bolt > 0 || flashT > 0 || accT > 0);
    if (moving) wakeT = Math.max(wakeT, now + 250);
    const busy = now < wakeT;
    pace(now, busy);
    if (!busy && now - drawn < IDLE_GAP) { raf = requestAnimationFrame(frame); return; }
    drawn = now;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    timeU.value = reduced ? 0 : t; // 雲：偏好減少動態的使用者，讓它靜止
    stepWx(dt);
    stepStorm(dt);
    stepPuffs(dt);
    birds.step(dt, cam.d);
    animals?.step(dt, cam.d, t);
    if (rain.visible) {
      // 雨的箱子放在鏡頭前方（拉遠時也只在鏡頭附近下，像雨打在鏡頭前）
      camera.getWorldDirection(camDir);
      rainAt.copy(camera.position).addScaledVector(camDir, Math.min(cam.d * 0.5, 30));
      rainMat.uniforms.uOrigin.value.copy(rainAt);
      rainMat.uniforms.uTime.value = t;
    }

    // 走路
    if (me.path) {
      let step = SPEED * dt;
      while (step > 0 && me.path.length) {
        const [nx, nz] = me.path[0];
        const dx = nx - me.x, dz = nz - me.z, d = Math.hypot(dx, dz);
        if (d > 0.01) me.heading = Math.atan2(dx, dz);
        if (d <= step) { me.x = nx; me.z = nz; step -= d; me.path.shift(); }
        else { me.x += (dx / d) * step; me.z += (dz / d) * step; step = 0; }
      }
      me.walkT += dt * 13; // 腿變短，步伐要快一點才不會像在滑
      if (!me.path.length) { me.path = null; const cb = me.onArrive; me.onArrive = null; cb?.(); }
      if (cam.follow) { cam.tx += (me.x - cam.tx) * Math.min(1, dt * 3); cam.tz += (me.z - cam.tz) * Math.min(1, dt * 3); applyCam(); }
    }
    const walking = !!me.path;
    const swing = walking ? Math.sin(me.walkT) * 0.7 : 0;
    A.legL.rotation.x += (swing - A.legL.rotation.x) * 0.4;
    A.legR.rotation.x += (-swing - A.legR.rotation.x) * 0.4;
    A.armL.rotation.x += (-swing * 0.8 - A.armL.rotation.x) * 0.4;
    A.armR.rotation.x += (swing * 0.8 - A.armR.rotation.x) * 0.4;
    body.position.y = walking ? Math.abs(Math.sin(me.walkT)) * 0.12 : (reduced ? 0 : Math.sin(t * 2) * 0.03);
    // 小人模型的正面朝 +z，旋轉 heading 剛好面向前進方向
    avatar.rotation.y = me.heading;
    placeAvatar();
    // 光圈輕輕呼吸（改用大小而不是透明度：不透明才能排在小人底下、場景之上）
    const breathe = reduced ? 1 : 1 + Math.sin(t * 3) * 0.06;
    marker.children.forEach((r) => r.scale.setScalar(breathe));

    // 主角樹選取效果
    featuredViews.forEach((v, id) => {
      const on = id === selectedId;
      const k0 = v.k;
      v.k += ((on ? 1 : 0) - v.k) * Math.min(1, dt * 8);
      if (Math.abs(v.k - (on ? 1 : 0)) < 0.004) v.k = on ? 1 : 0;
      if (v.k !== k0) { v.tree.boost = v.k * 0.1; forest.update(camera, sightHide); wake(); } // 選到的主角樹稍微變大
      const pulse = reduced ? 0 : Math.sin(t * 3) * 0.15;
      v.ring.material.opacity = id === dailyId ? 0.7 + pulse : 0.45 + v.k * (0.4 + pulse);
    });

    // 瞬移光柱、定位光圈
    if (flashT > 0) {
      flashT = Math.max(0, flashT - dt * 1.4);
      flash.position.set(me.x, me.y + 15, me.z);
      flash.material.opacity = flashT * 0.7;
      flash.scale.set(1 + (1 - flashT) * 1.5, 1, 1 + (1 - flashT) * 1.5);
    }
    if (accT > 0) {
      accT = Math.max(0, accT - dt);
      accRing.position.set(me.x, me.y + 0.3, me.z);
      accRing.material.opacity = Math.min(1, accT) * 0.22;
    }

    // 鏡頭平滑移動
    if (cam.goal) {
      const k = 1 - Math.pow(0.02, dt);
      cam.tx += (cam.goal.tx - cam.tx) * k;
      cam.tz += (cam.goal.tz - cam.tz) * k;
      cam.d += (cam.goal.d - cam.d) * k;
      const dy = wrapAngle(cam.goal.yaw - cam.yaw);
      cam.yaw += dy * k;
      if (Math.hypot(cam.goal.tx - cam.tx, cam.goal.tz - cam.tz) < 0.1 && Math.abs(cam.goal.d - cam.d) < 0.3 && Math.abs(dy) < 0.004) {
        cam.yaw = cam.goal.yaw;
        cam.goal = null;
      }
      applyCam();
    } else if (Math.abs(pitchGoal - pitchNow) > 0.002 || Math.abs(gh(cam.tx, cam.tz) - (camG ?? 0)) > 0.02) applyCam(); // 鏡頭還在慢慢抬高／放低、地面高度還在跟上

    renderer.render(scene, camera);
    if (labelsDirty || me.path) { labelsDirty = false; labelRenderer.render(scene, camera); } // 文字標籤只在鏡頭或小人動的時候重排
    raf = requestAnimationFrame(frame);
  }
  function setActive(on) {
    active = on;
    labelRenderer.domElement.style.display = on ? "" : "none";
    if (on) { labelsDirty = true; wake(); }
    if (on && !raf) { clock.getDelta(); resize(); raf = requestAnimationFrame(frame); }
  }

  /* ---------- 對外 ---------- */
  cam.d = homeDistance();
  forest.all();                     // 影子要把全部的樹算進去
  mergeA();
  if (shadow) sun.shadow.needsUpdate = true;
  scene.updateMatrixWorld();
  renderer.render(scene, camera);   // 先畫一次：算好影子、把貼圖和模型送進顯示晶片，進遊戲後第一次動才不會卡一下
  applyCam();
  raf = requestAnimationFrame(frame);

  return {
    renderer,
    get me() { return { x: me.x, z: me.z }; },
    /** 樹在地圖上實際種的位置（有些照照片移進花台，跟清冊座標差幾公尺）；stand＝走過去要站的地方 */
    treeAt(id) { const o = forest.get(id); const p = o && planterOf(o.x, o.z); return o && { x: o.x, z: o.z, stand: p?.stand, planted: !!p }; },
    setAvatar, setUnlocked, setDaily, featuredPos, select, walk, stop, teleport, focus, setActive, setWeather,
    get weather() { return wxKind; },
    place(x, z) { me.x = x; me.z = z; placeAvatar(); labelsDirty = true; wake(); },
    // 看全校、指北針、回到小人：角度都回到自動
    home() { cam.tilt = null; focus(0, 10, homeDistance(), false, 0); },
    northUp() {
      // 以畫面中心為準轉回正北、角度回到自動，不改位置與遠近
      cam.tilt = null;
      const g = cam.goal;
      focus(g ? g.tx : cam.tx, g ? g.tz : cam.tz, g ? g.d : cam.d, reduced, 0);
    },
    get yaw() { return cam.yaw; },
    get perf() { return { ratio, simple, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; }, // 測試用
    _t: { scene, camera, cam, renderer, forest, applyCam, cloudShadow, puffs, birds, animals }, // 測試用
    get tilted() { return cam.tilt !== null; },
    get view() { return { tx: cam.tx, tz: cam.tz, d: cam.d, yaw: cam.yaw, tilt: cam.tilt, pitch: pitchNow, cam: camera.position.toArray() }; }, // 測試用
    centerOnMe() { cam.tilt = null; cam.follow = true; focus(me.x, me.z, Math.min(cam.d, 140), false); },
  };
}

/* ---------- 小人取景：一般造型用固定鏡頭（每個人看起來一樣大）；草帽、葉子傘、小雨雲、小地球這種比較大的，量了大小再自動拉遠 ----------
   base＝[鏡頭高度, 鏡頭距離, 看的高度]；spin＝小人會左右轉，寬度改用水平對角線算。 */
const _box = new THREE.Box3(), _bs = new THREE.Vector3();
function frameAvatar(camera, root, [cy, cd, ly], spin = false) {
  const g = root.parent, ry = g ? g.rotation.y : 0;
  if (g) g.rotation.y = spin ? 0 : ry;
  root.updateWorldMatrix(true, true);
  _box.setFromObject(root); _box.getSize(_bs);
  if (g) g.rotation.y = ry;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 1.08;   // 四周留一點邊
  const half = spin ? Math.hypot(_bs.x, _bs.z) / 2 : Math.max(_box.max.x, -_box.min.x), near = spin ? half : _box.max.z;
  const need = (y) => Math.max(Math.max(_box.max.y - y, y - _box.min.y) / t, half / (t * camera.aspect)) + near;
  let y = ly, d = cd;
  if (need(y) > d) { y = (_box.max.y + _box.min.y) / 2; d = Math.max(d, need(y)); }
  camera.position.set(0, y + (cy - ly) * (d / cd), d);
  camera.lookAt(0, y, 0);
}

/* ---------- 隊友小人的靜態圖：共用一個畫布輪流畫，轉成圖片（同樣造型只畫一次） ---------- */
let snap = null;
const snapCache = new Map();
export function avatarSnapshot(cfg, size = 240) {
  const key = size + JSON.stringify({ ...AVATAR_DEFAULT, ...cfg });
  if (snapCache.has(key)) return snapCache.get(key);
  if (!snap) {
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 0.8, 0.1, 50);
    camera.position.set(0, 1.95, 6.9);
    camera.lookAt(0, 1.6, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8aa896, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(3, 6, 5);
    scene.add(sun);
    const A = buildAvatar(false);
    A.root.rotation.y = 0.35; // 稍微側一點，看得到背包和配件
    scene.add(A.root);
    snap = { canvas, renderer, scene, camera, A };
  }
  const w = size, h = Math.round(size / 0.8);
  snap.renderer.setPixelRatio(1);
  snap.renderer.setSize(w, h, false);
  const full = normAvatar(cfg);
  snap.A.set(full);
  frameAvatar(snap.camera, snap.A.root, [2.0, 7.6, 1.6]);   // 積木頭比較寬，基本距離比以前遠一點；比較大的造型再自動拉遠，才不會被切掉
  snap.renderer.render(snap.scene, snap.camera);
  const url = snap.canvas.toDataURL("image/png");
  snapCache.set(key, url);
  return url;
}

/* ---------- 角色頁的小預覽：另一個小畫布 ---------- */
export function createAvatarPreview(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  // 鏡頭看高一點＝人物在框裡往下移，帽子頂端跟左上角的等級標籤錯開
  // 鏡頭拉遠約 11%＝人物在框裡小約 10%（12/06 使用者要求）
  camera.position.set(0, 2.24, 8.2);
  camera.lookAt(0, 1.8, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8aa896, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 6, 5);
  scene.add(sun);
  const g = new THREE.Group();
  const A = buildAvatar(false);
  g.add(A.root);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.1, 40),
    new THREE.MeshStandardMaterial({ color: 0xb9d98f, roughness: 0.9 }));
  disc.position.y = -0.05;
  g.add(disc);
  scene.add(g);
  const frame = () => frameAvatar(camera, A.root, [2.24, 8.2, 1.8], true);
  const set = (cfg) => { A.set(cfg); frame(); };
  let running = false, raf = 0;
  const clock = new THREE.Clock();
  function loop() {
    if (!running) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); frame(); }
    g.rotation.y = Math.sin(clock.getElapsedTime() * 0.6) * 0.6;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  return {
    set,
    start() { if (!running) { running = true; loop(); } },
    stop() { running = false; cancelAnimationFrame(raf); },
  };
}
