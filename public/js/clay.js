/* 主角樹的「黏土公仔」：圖鑑裡已認識的主角樹改用 3D 黏土風呈現（試作：山櫻花）。
   - clayThumb(sp)：圖鑑格子用的靜態小圖（只算一次，之後用快取的圖片，不會一直跑 3D）。
   - createClayViewer(canvas, sp)：點進樹種視窗後的公仔，手指左右拖曳可以轉著看。
   黏土感來自：微微不平整的圓滾造型、霧面但帶一點絨光（sheen）的材質、柔和的攝影棚燈光與軟陰影。
   要加新的主角樹：在 MODELS 加一個 build 函式即可。 */
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/* ---------- 共用：黏土材質與造型 ---------- */
function clay(color, o = {}) {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: c, roughness: o.rough ?? 0.68, metalness: 0,
    sheen: 0.7, sheenRoughness: 0.75, sheenColor: c.clone().lerp(new THREE.Color(0xffffff), 0.45),
    envMapIntensity: 0.35,
  });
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
// 把小零件「貼」在球面上：c 為球心、r 為半徑、dir 為方向
function stick(obj, c, r, dir, inset = 0.02) {
  const n = dir.clone().normalize();
  obj.position.copy(c).addScaledVector(n, r - inset);
  obj.lookAt(obj.position.clone().add(n));
  return obj;
}

/* ---------- 表情：黏土小圓眼＋亮點＋腮紅＋微笑 ---------- */
function clayFace(parent, c, r, dir, s = 1) {
  const n = dir.clone().normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(up, n).normalize();
  const realUp = new THREE.Vector3().crossVectors(n, side).normalize();
  const at = (dx, dy) => n.clone().multiplyScalar(r).addScaledVector(side, dx * s).addScaledVector(realUp, dy * s).normalize();
  const black = clay(0x2a1f1d, { rough: 0.35 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blush = clay(0xff8fae, { rough: 0.8 });
  [-1, 1].forEach((k) => {
    const e = mesh(new THREE.SphereGeometry(0.075 * s, 20, 14), black);
    e.scale.set(1, 1.15, 0.55);
    stick(e, c, r, at(0.2 * k, 0.06), 0.01);
    parent.add(e);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.024 * s, 10, 8), white);
    stick(sh, c, r + 0.035 * s, at(0.2 * k - 0.025, 0.1), 0);
    parent.add(sh);
    const b = mesh(new THREE.SphereGeometry(0.1 * s, 20, 12), blush);
    b.scale.set(1, 0.7, 0.28);
    stick(b, c, r, at(0.36 * k, -0.08), 0.01);
    parent.add(b);
  });
  // 微笑：半圈的圓管
  const smile = mesh(new THREE.TorusGeometry(0.07 * s, 0.018 * s, 8, 20, Math.PI), black);
  stick(smile, c, r + 0.005, at(0, -0.06), 0);
  smile.rotateZ(Math.PI);
  parent.add(smile);
}

/* ---------- 山櫻花 ---------- */
function buildSakura() {
  const g = new THREE.Group();
  // 底座：奶油色圓台＋草地＋掉落的花瓣
  mesh(lumpy(new THREE.CylinderGeometry(1.45, 1.55, 0.36, 48, 2), 0.025, 2.5, 3), clay(0xf2e2c8), 0, 0.18, 0, g);
  // 草地：一片壓扁的綠色黏土，邊緣不規則
  const gg = new THREE.CylinderGeometry(1.32, 1.36, 0.1, 48, 1);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), a = Math.atan2(z, x), k = 1 + 0.035 * Math.sin(a * 7) + 0.02 * Math.sin(a * 13 + 1);
    gp.setX(i, x * k); gp.setZ(i, z * k);
  }
  mesh(lumpy(gg, 0.012, 3, 5), clay(0x86c65f), 0, 0.4, 0, g);
  const petalMat = clay(0xf07ba0);
  [[0.7, 0.5], [-0.6, 0.75], [0.95, -0.3], [-0.9, -0.4], [0.25, 0.95], [-0.2, -0.85], [0.5, -0.8]].forEach(([x, z], i) => {
    const p = mesh(new THREE.SphereGeometry(0.075, 14, 10), petalMat, x * 0.92, 0.465, z * 0.92, g);
    p.scale.set(1, 0.3, 0.75);
    p.rotation.y = i * 1.3;
  });
  // 草叢小球
  [[-1.0, 0.25], [1.05, 0.2], [-0.35, 1.05]].forEach(([x, z], i) => {
    mesh(blob(0.13, 0.01, i), clay(0x5fa944), x, 0.52, z, g);
    mesh(blob(0.09, 0.01, i + 3), clay(0x6fb552), x + 0.13, 0.5, z + 0.04, g);
  });

  // 樹幹：上細下粗、微微彎曲
  const trunkMat = clay(0x9a6646);
  const tg = new THREE.CylinderGeometry(0.17, 0.3, 1.5, 24, 12);
  const tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + 0.08 * Math.sin((y + 0.75) * 2.2)); }
  mesh(lumpy(tg, 0.018, 4, 7), trunkMat, 0, 1.1, 0, g);
  // 兩根小枝
  [[-1, 0.5, 0.62], [1, -0.4, 0.55]].forEach(([k, ry, len]) => {
    const b = mesh(lumpy(new THREE.CapsuleGeometry(0.075, len, 6, 14), 0.01, 5, 9), trunkMat, 0, 0, 0, g);
    b.position.set(k * 0.28, 1.62, 0.05);
    b.rotation.set(0, ry, k * -0.95);
  });

  // 樹冠：幾團桃紅的黏土球；主球在前面，臉在上面
  const pinks = [0xec6f98, 0xf386a9, 0xe05e8a, 0xf59bb7];
  const blobs = [
    [0, 2.55, 0.15, 0.82, 0],
    [-0.75, 2.3, -0.1, 0.6, 1], [0.78, 2.32, -0.05, 0.62, 2],
    [-0.35, 3.05, -0.25, 0.58, 3], [0.42, 3.0, -0.3, 0.55, 1],
    [0, 2.35, -0.6, 0.66, 2],
  ];
  blobs.forEach(([x, y, z, r, ci], i) => mesh(blob(r, r * 0.05, i * 1.7 + 2), clay(pinks[ci]), x, y, z, g));
  const main = new THREE.Vector3(0, 2.55, 0.15), mainR = 0.82;
  clayFace(g, main, mainR, new THREE.Vector3(0, -0.12, 1), 1.25);

  // 山櫻花的招牌：朝下開的鐘形花（從樹冠下緣垂下來）
  // 由上（花柄）往下（開口）畫一半輪廓再轉一圈
  const bellGeo = new THREE.LatheGeometry([
    [0.0, 0.0], [0.05, -0.005], [0.075, -0.05], [0.085, -0.13], [0.115, -0.2],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const bellMat = clay(0xd6336c), stalkMat = clay(0x7a3b2a), stamen = clay(0xffe08a);
  bellMat.side = THREE.DoubleSide;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  blobs.forEach(([x, y, z, r], bi) => {
    const n = bi === 0 ? 7 : 4;
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      if (bi === 0 && Math.sin(a) > 0.55) continue;          // 別擋到臉
      const rr = r * (0.75 + rnd() * 0.15);
      const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr, py = y - r * 0.55;
      const bell = new THREE.Group();
      mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), stalkMat, 0, 0.06, 0, bell);
      mesh(bellGeo, bellMat, 0, 0, 0, bell);                  // 開口朝下
      mesh(new THREE.SphereGeometry(0.03, 8, 6), stamen, 0, -0.21, 0, bell);
      bell.position.set(px, py, pz);
      bell.rotation.set((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4);
      g.add(bell);
    }
  });

  // 綠繡眼：停在右邊的小枝上
  const bird = new THREE.Group();
  const olive = clay(0x9cbc2e), cream = clay(0xf4ecc6), dark = clay(0x2a1f1d, { rough: 0.35 });
  const body = mesh(blob(0.15, 0.004, 4, 24), olive, 0, 0, 0, bird);
  body.scale.set(0.95, 0.85, 1.2);
  const belly = mesh(blob(0.12, 0.003, 6, 20), cream, 0, -0.035, 0.035, bird);
  belly.scale.set(0.85, 0.75, 1.05);
  mesh(blob(0.11, 0.003, 8, 24), olive, 0, 0.13, 0.11, bird);
  [-1, 1].forEach((k) => {
    const ring = mesh(new THREE.TorusGeometry(0.032, 0.012, 8, 16), clay(0xffffff), k * 0.075, 0.15, 0.15, bird);
    ring.rotation.y = k * 0.9;
    mesh(new THREE.SphereGeometry(0.022, 10, 8), dark, k * 0.08, 0.15, 0.155, bird);
  });
  const beak = mesh(new THREE.ConeGeometry(0.025, 0.08, 10), dark, 0, 0.12, 0.24, bird);
  beak.rotation.x = Math.PI / 2;
  const tail = mesh(blob(0.07, 0.002, 2, 16), olive, 0, 0.02, -0.2, bird);
  tail.scale.set(0.8, 0.35, 1.5);
  bird.position.set(0.66, 1.92, 0.42);
  bird.rotation.y = -0.5;
  bird.scale.setScalar(1.3);
  g.add(bird);
  return g;
}

const MODELS = { "山櫻花": buildSakura };
export const hasClay = (sp) => !!MODELS[sp];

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

/* ---------- 圖鑑小圖：算一次、存成圖片 ---------- */
const thumbCache = new Map();
export function clayThumb(sp, size = 240) {
  if (!MODELS[sp]) return Promise.resolve(null);
  if (thumbCache.has(sp)) return thumbCache.get(sp);
  const job = new Promise((resolve) => {
    // 讓畫面先出來，再算公仔圖
    setTimeout(() => {
      let url = null;
      try {
        const canvas = document.createElement("canvas");
        const r = makeRenderer(canvas, true);
        r.setPixelRatio(1);
        r.setSize(size, size, false);
        r.shadowMap.type = THREE.PCFShadowMap;  // 小圖不需要那麼柔的陰影
        const { scene, camera } = makeStage(r);
        const model = MODELS[sp]();
        model.rotation.y = -0.35;               // 斜 3/4 角度比較有立體感
        scene.add(model);
        r.render(scene, camera);
        url = canvas.toDataURL("image/png");
        disposeTree(scene);
        scene.environment?.dispose();
        r.dispose();
        r.forceContextLoss();
      } catch (e) { console.warn("clay thumb failed", e); }
      resolve(url);
    }, 30);
  });
  thumbCache.set(sp, job);
  return job;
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
