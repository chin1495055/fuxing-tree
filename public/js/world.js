// 3D 校園：地形、建築、321 棵樹、小人、鏡頭操作（一指平移、兩指縮放、點擊）
// 2026-12-11 起地圖改成「校園微縮模型」風格：地面、建築、樹在 map-*.js，這裡負責光線、天空、天氣、小人、鏡頭與操作。
// 畫質分級做法參考 Abyssal Garden (c) 2026 Maksymilian Dendura, MIT License
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { Buf, M4, rng } from "./map-kit.js";
import { U, look, SUN_DIR } from "./map-look.js";
import { createForest } from "./map-trees.js";
import { makeGround } from "./map-ground.js";
import { makeBuildings, makeProps, hedgeSpots } from "./map-buildings.js";

const V3 = THREE.Vector3;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ================= 小人（原創，地圖和角色頁共用）=================
   約 2.7 頭身的圓潤小人：頭髮、五官、脖子、手、鞋子都有。正面朝 +z。
   模型單位：腳底 y=0，頭頂約 3.0；地圖上再整體縮成真人大小。
   造型設定 cfg：shirt/pants/skin/hairColor（色碼）、hair（short/long/pony）、hat（none/cap/straw/leaf/rainhat/grad/kapok/crown/cloud）、
   配件分三個位置，可以同時各戴一個：back＝背上（none/bag/tote）、acc＝手上（none/lens/can/sprout/leafbrella/cup）、shoulder＝肩膀（none/bird/globe）。
   shoes（none＝一般鞋/canvas/sneaker/boots/roots/recycle）。哪些要等級、主角樹、澆水或減碳任務天數才能用，規則在 rewards.js 的 REWARDS。 */
export const AVATAR_DEFAULT = { shirt: "#2f7a4f", pants: "#3b4a6b", skin: "#f1c9a0", hat: "none", hair: "short", hairColor: "#3a2a20", acc: "none", back: "none", shoulder: "none", shoes: "none" };
/** 補上預設值；舊資料的 acc＝bag／bird（以前配件只能選一個）換到背上／肩膀 */
export function normAvatar(cfg = {}) {
  const c = { ...AVATAR_DEFAULT, ...cfg };
  // 伺服器會幫舊資料補 back／shoulder＝none，所以「none」也當成還沒設定
  if (c.acc === "bag") { if (c.back === "none") c.back = "bag"; c.acc = "none"; }
  if (c.acc === "bird") { if (c.shoulder === "none") c.shoulder = "bird"; c.acc = "none"; }
  return c;
}
export function buildAvatar(shadow = false) {
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, ...o });
  const M = {
    skin: mat(0xf1c9a0), shirt: mat(0x2f7a4f), pants: mat(0x3b4a6b), hair: mat(0x3a2a20, { roughness: 0.5, side: THREE.DoubleSide }),
    shoe: mat(0x3b3532), sole: mat(0xf4f1ea), collar: mat(0xf7f4ee),
    eye: new THREE.MeshBasicMaterial({ color: 0x241d1a }), shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    mouth: new THREE.MeshBasicMaterial({ color: 0xa8524a }),
    blush: new THREE.MeshBasicMaterial({ color: 0xf29a95, transparent: true, opacity: 0.55, depthWrite: false }),
  };
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  function part(geo, m, x, y, z, parent = body) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    parent.add(mesh);
    return mesh;
  }
  const S = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);

  // 腿＋鞋（腿用 pivot 才能擺動；鞋子另外一組，換造型時重做）
  const shoeGs = [];
  const legs = [-0.19, 0.19].map((x) => {
    const g = new THREE.Group(); g.position.set(x, 1.0, 0); body.add(g);
    part(new THREE.CapsuleGeometry(0.16, 0.6, 4, 12), M.pants, 0, -0.45, 0, g);
    const sg = new THREE.Group(); g.add(sg); shoeGs.push(sg);
    return g;
  });
  // 臀部（褲頭）＋身體：用旋轉曲線做成圓潤的上衣
  part(new THREE.CylinderGeometry(0.42, 0.4, 0.28, 20), M.pants, 0, 0.98, 0);
  const torso = [[0, 1.02], [0.43, 1.02], [0.47, 1.12], [0.47, 1.4], [0.43, 1.66], [0.32, 1.82], [0.12, 1.88], [0, 1.88]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  part(new THREE.LatheGeometry(torso, 24), M.shirt, 0, 0, 0);
  part(new THREE.TorusGeometry(0.17, 0.05, 8, 20), M.collar, 0, 1.86, 0.02).rotation.x = Math.PI / 2; // 領口
  part(new THREE.CylinderGeometry(0.13, 0.14, 0.2, 14), M.skin, 0, 1.94, 0);                         // 脖子
  // 手臂：袖子＋前臂＋手掌，肩膀是 pivot
  const arms = [-1, 1].map((sd) => {
    const g = new THREE.Group(); g.position.set(sd * 0.5, 1.72, 0); g.rotation.z = sd * 0.12; body.add(g);
    part(new THREE.CapsuleGeometry(0.135, 0.28, 4, 12), M.shirt, 0, -0.2, 0, g);
    part(new THREE.CapsuleGeometry(0.105, 0.26, 4, 12), M.skin, 0, -0.52, 0, g);
    part(S(0.125, 14, 10), M.skin, 0, -0.72, 0.01, g);
    return g;
  });

  // 頭（五官放在頭的表面上：a 是左右角度、b 是上下角度）
  const head = new THREE.Group(); head.position.y = 2.46; body.add(head);
  part(S(0.56, 28, 20), M.skin, 0, 0, 0, head).scale.set(1, 0.96, 0.98);
  const onHead = (a, b, r = 0.55) => new THREE.Vector3(Math.sin(a) * Math.cos(b) * r, Math.sin(b) * r, Math.cos(a) * Math.cos(b) * r);
  // 把零件貼在頭的表面、正面（+z）朝外。只用頭的區域座標，小人在場景裡轉向後重做頭髮也不會歪
  const Z = new THREE.Vector3(0, 0, 1);
  const stick = (mesh, a, b, r) => { const p = onHead(a, b, r); mesh.position.copy(p); mesh.quaternion.setFromUnitVectors(Z, p.clone().normalize()); return mesh; };
  [-1, 1].forEach((sd) => {
    const eye = stick(part(S(0.075, 14, 10), M.eye, 0, 0, 0, head), sd * 0.34, 0.0, 0.535);
    eye.scale.set(0.95, 1.3, 0.45);
    stick(part(S(0.026, 8, 6), M.shine, 0, 0, 0, head), sd * 0.34 + 0.05, 0.07, 0.565);   // 眼睛的反光點
    stick(part(new THREE.CircleGeometry(0.075, 16), M.blush, 0, 0, 0, head), sd * 0.56, -0.17, 0.553); // 腮紅
    part(S(0.1, 12, 8), M.skin, sd * 0.55, -0.02, 0, head).scale.set(0.55, 1, 0.8);       // 耳朵
  });
  const mouth = stick(part(new THREE.TorusGeometry(0.075, 0.022, 6, 14, Math.PI), M.mouth, 0, 0, 0, head), 0, -0.2, 0.55);
  mouth.rotateZ(Math.PI); // 半圓弧朝下＝微笑
  const brows = [-1, 1].map((sd) => {
    const b = stick(part(new THREE.CapsuleGeometry(0.018, 0.09, 3, 6), M.hair, 0, 0, 0, head), sd * 0.33, 0.21, 0.552);
    b.rotateZ(Math.PI / 2 + sd * 0.12);
    return b;
  });

  // 頭髮、帽子、配件：換造型時整組重做
  const hairG = new THREE.Group(), hatG = new THREE.Group(), accBack = new THREE.Group(), accShoulder = new THREE.Group();
  head.add(hairG); head.add(hatG); body.add(accBack); body.add(accShoulder);
  const accHand = new THREE.Group(); accHand.position.set(0, -0.72, 0.05); arms[1].add(accHand);
  const clear = (g) => { g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== M.hair && o.material !== M.shirt) o.material.dispose?.(); } }); g.clear(); };

  function buildHair(style) {
    clear(hairG);
    // 頭頂：一片稍大的球殼，蓋到額頭；後腦：半個球殼往下包到後頸
    part(new THREE.SphereGeometry(0.595, 28, 14, 0, Math.PI * 2, 0, 1.28), M.hair, 0, 0.02, -0.01, hairG);
    part(new THREE.SphereGeometry(0.59, 24, 14, Math.PI, Math.PI, 0, 2.05), M.hair, 0, 0.01, -0.02, hairG);
    // 瀏海：三撮
    [[-0.32, 0.36, 0.19], [0.0, 0.4, 0.21], [0.32, 0.36, 0.19]].forEach(([a, b, r]) => {
      const m = stick(part(S(r, 14, 10), M.hair, 0, 0, 0, hairG), a, b, 0.53);
      m.scale.set(1.15, 0.6, 0.45); // 貼著額頭的扁平一撮
    });
    if (style === "long") {
      // 長髮：後面一片垂到肩下，兩側再各一束
      part(new THREE.CylinderGeometry(0.6, 0.64, 0.95, 24, 1, true, Math.PI / 2, Math.PI), M.hair, 0, -0.45, -0.02, hairG);
      [-1, 1].forEach((sd) => part(new THREE.CapsuleGeometry(0.12, 0.6, 4, 10), M.hair, sd * 0.5, -0.42, 0.12, hairG));
    } else if (style === "pony") {
      // 馬尾：後腦一個髮束，往下垂一條
      part(S(0.13, 12, 8), M.hair, 0, 0.12, -0.6, hairG);
      const tail = part(S(0.2, 16, 12), M.hair, 0, -0.32, -0.7, hairG);
      tail.scale.set(0.9, 2.1, 0.9); tail.rotation.x = -0.2;
    }
  }
  function buildHat(kind, shirt) {
    clear(hatG);
    if (kind === "cap") {
      const m = mat(shirt);
      part(new THREE.SphereGeometry(0.61, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0.1, 0, hatG);
      part(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 24), m, 0, 0.14, 0.5, hatG).scale.set(1, 1, 0.85);
      part(S(0.05, 8, 6), m, 0, 0.71, 0, hatG);
    } else if (kind === "straw") {
      const m = mat(0xe2c275, { roughness: 0.9 });
      part(new THREE.CylinderGeometry(1.0, 1.0, 0.05, 32), m, 0, 0.3, 0, hatG);
      part(new THREE.CylinderGeometry(0.46, 0.55, 0.38, 24), m, 0, 0.5, 0, hatG);
      part(new THREE.CylinderGeometry(0.555, 0.565, 0.09, 24), mat(0xc0443a), 0, 0.37, 0, hatG); // 帽帶
    } else if (kind === "leaf") {
      const m = mat(0x5fa84f);
      part(new THREE.CylinderGeometry(0.025, 0.035, 0.28, 6), mat(0x6e8f3a), 0, 0.66, 0, hatG);
      [-1, 1].forEach((sd) => {
        const l = part(S(0.16, 14, 8), m, sd * 0.15, 0.82, 0, hatG);
        l.scale.set(1.2, 0.35, 0.65); l.rotation.z = sd * 0.5;
      });
    } else if (kind === "grad") {
      // 畢業帽（解鎖鳳凰木主角樹）：鳳凰花開正是畢業季
      const m = mat(0x2b2b33), gold = mat(0xf2c230);
      part(new THREE.SphereGeometry(0.6, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0.12, 0, hatG).scale.set(1, 0.75, 1);
      const board = part(new THREE.BoxGeometry(1.05, 0.06, 1.05), m, 0, 0.6, 0, hatG);
      board.rotation.y = Math.PI / 4;
      part(S(0.05, 8, 6), gold, 0, 0.65, 0, hatG);
      part(new THREE.CapsuleGeometry(0.03, 0.32, 4, 8), gold, 0.52, 0.42, 0.18, hatG);
    } else if (kind === "kapok") {
      // 木棉花髮飾（解鎖木棉主角樹）：耳朵上方一朵橙紅大花
      const petal = mat(0xe8642c), cen = mat(0xffd36b);
      const dir = new THREE.Vector3(0.62, 0.55, 0.38).normalize();
      const f = new THREE.Group(); f.position.copy(dir).multiplyScalar(0.64); f.quaternion.setFromUnitVectors(Z, dir); f.scale.setScalar(1.35); hatG.add(f);
      for (let i = 0; i < 5; i++) {
        const piv = new THREE.Group(); piv.rotation.z = (i / 5) * Math.PI * 2; f.add(piv);
        const p = part(S(0.12, 12, 8), petal, 0, 0.11, 0, piv); p.scale.set(0.75, 1.15, 0.35); p.rotation.x = -0.5;
      }
      part(S(0.06, 10, 8), cen, 0, 0, 0.03, f);
    } else if (kind === "rainhat") {
      // 黃色雨帽（累積澆水 10 天）：圓頂＋往下斜的寬帽簷
      const m = mat(0xffcf2e, { roughness: 0.35, side: THREE.DoubleSide });
      // 帽簷要高過眼睛（眼睛在 y≈0），不然臉會被遮住
      part(new THREE.SphereGeometry(0.62, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0.24, 0, hatG).scale.set(1, 0.8, 1);
      part(new THREE.CylinderGeometry(0.6, 0.92, 0.16, 32, 1, true), m, 0, 0.2, 0, hatG);
      part(new THREE.TorusGeometry(0.61, 0.035, 6, 28), mat(0xe0a800), 0, 0.28, 0, hatG).rotation.x = Math.PI / 2;
    } else if (kind === "cloud") {
      // 頭頂小雨雲（累積澆水 60 天）：一朵白雲飄在頭上，下面掛著三顆水滴
      // 雲加一點自發光，背光面才不會變灰；高度壓低，角色頁的框才放得下
      const white = mat(0xffffff, { roughness: 0.9, emissive: 0x8a96a0 }), drop = mat(0x5fc8f5, { roughness: 0.25 });
      [[0, 0.92, 0, 0.3], [-0.3, 0.84, 0.02, 0.22], [0.3, 0.85, -0.02, 0.24], [0.12, 1.06, 0, 0.2], [-0.14, 1.02, 0.05, 0.18]]
        .forEach(([x, y, z, r]) => part(S(r, 16, 12), white, x, y, z, hatG).scale.set(1, 0.8, 0.9));
      [[-0.2, 0.62], [0.05, 0.57], [0.25, 0.64]].forEach(([x, y]) => {
        part(S(0.05, 10, 8), drop, x, y, 0.02, hatG).scale.set(1, 1.4, 1);
        part(new THREE.ConeGeometry(0.035, 0.07, 8), drop, x, y + 0.08, 0.02, hatG);
      });
    } else if (kind === "crown") {
      // 古樹葉冠（第 10 級「古樹」；12/07 由神木葉冠改名，神木改成第 15 級）：一圈金綠色的葉子
      const leaf = mat(0x8cc63f, { metalness: 0.2, roughness: 0.4 }), gold = mat(0xf2c230, { metalness: 0.5, roughness: 0.35 });
      part(new THREE.TorusGeometry(0.5, 0.045, 8, 32), gold, 0, 0.38, 0, hatG).rotation.x = Math.PI / 2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const l = part(S(0.11, 12, 8), i % 3 === 0 ? gold : leaf, Math.sin(a) * 0.5, 0.48, Math.cos(a) * 0.5, hatG);
        l.scale.set(0.55, 1.2, 0.3); l.rotation.y = a; l.rotation.x = -0.35;
      }
    }
  }
  function buildShoes(kind) {
    shoeGs.forEach((sg) => {
      clear(sg);
      if (kind === "boots") {
        // 黃色雨靴（累積澆水 15 天）：靴筒包住小腿、圓圓的鞋頭、深色鞋底和靴口
        const y = mat(0xf6c624, { roughness: 0.35 }), dk = mat(0x3c4a3a);
        part(new THREE.CylinderGeometry(0.205, 0.2, 0.44, 18), y, 0, -0.71, 0, sg);
        part(new THREE.TorusGeometry(0.2, 0.03, 6, 20), dk, 0, -0.49, 0, sg).rotation.x = Math.PI / 2;
        part(S(0.21), y, 0, -0.87, 0.08, sg).scale.set(0.98, 0.6, 1.38);
        part(new THREE.CylinderGeometry(0.2, 0.21, 0.06, 16), dk, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.42);
      } else if (kind === "canvas") {
        // 紅色帆布鞋（一開始就能穿）：紅色鞋身、白色鞋頭和厚鞋底、白鞋帶
        const red = mat(0xd9483b, { roughness: 0.9 }), wh = mat(0xf7f4ee, { roughness: 0.6 });
        part(S(0.2), red, 0, -0.87, 0.05, sg).scale.set(0.95, 0.62, 1.3);
        part(S(0.11, 14, 10), wh, 0, -0.91, 0.3, sg).scale.set(1.25, 0.55, 0.6);        // 白鞋頭
        part(new THREE.CylinderGeometry(0.2, 0.205, 0.08, 16), wh, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.42);
        [0.06, 0.13].forEach((z) => part(new THREE.BoxGeometry(0.17, 0.022, 0.03), wh, 0, -0.77, z, sg).rotation.x = -0.35); // 鞋帶
      } else if (kind === "sneaker") {
        // 運動鞋（Lv.6）：白色鞋身、側邊綠色弧線、亮綠色厚氣墊鞋底
        const wh = mat(0xfafafa, { roughness: 0.5 }), gr = mat(0x3fae5a), sole = mat(0x9fe07a, { roughness: 0.5 });
        part(S(0.205), wh, 0, -0.86, 0.06, sg).scale.set(0.97, 0.66, 1.36);
        [-1, 1].forEach((sd) => { const s = part(new THREE.TorusGeometry(0.12, 0.022, 6, 14, Math.PI), gr, sd * 0.19, -0.86, 0.06, sg); s.rotation.set(0, sd * Math.PI / 2, Math.PI); });
        part(new THREE.CylinderGeometry(0.205, 0.215, 0.1, 16), sole, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.42);
        part(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 14), wh, 0, -0.74, -0.04, sg);  // 鞋口
      } else if (kind === "roots") {
        // 樹根靴（解鎖榕樹主角樹）：咖啡色短靴，靴筒繞著像氣生根的細條，鞋尖冒一片小葉
        const bark = mat(0x9a6a42, { roughness: 0.95 }), root = mat(0x4a2c18, { roughness: 0.95 }), leaf = mat(0x5fae45);
        part(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 16), bark, 0, -0.76, 0, sg);
        part(S(0.21), bark, 0, -0.88, 0.08, sg).scale.set(0.98, 0.6, 1.35);
        part(new THREE.CylinderGeometry(0.2, 0.215, 0.06, 16), root, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.42);
        for (let i = 0; i < 5; i++) {   // 往下垂的根
          const a = (i / 5) * Math.PI * 2 + 0.3;
          part(new THREE.CapsuleGeometry(0.032, 0.28, 3, 6), root, Math.sin(a) * 0.215, -0.78, Math.cos(a) * 0.215, sg).rotation.z = Math.sin(a) * 0.15;
        }
        const l = part(S(0.07, 10, 8), leaf, 0.04, -0.8, 0.34, sg); l.scale.set(0.6, 0.25, 1.2); l.rotation.y = 0.4;
      } else if (kind === "recycle") {
        // 回收再生鞋（累積減碳任務 10 天）：淺灰鞋身撒彩色小點（回收材料的樣子），綠色鞋底，鞋舌一個小葉子標
        const grey = mat(0xd9dcd6, { roughness: 0.9 }), sole = mat(0x4f9a3a), leaf = mat(0x6cc24a);
        part(S(0.2), grey, 0, -0.87, 0.06, sg).scale.set(0.96, 0.64, 1.34);
        const dots = [0xe8642c, 0x4aa8e8, 0xf2c94c, 0xef7fb0, 0x6cc24a].map((c) => mat(c));
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4, b = 0.15 + (i % 3) * 0.25;
          const p = new THREE.Vector3(Math.sin(a) * Math.cos(b) * 0.19, Math.sin(b) * 0.125, Math.cos(a) * Math.cos(b) * 0.265);
          part(S(0.022, 6, 4), dots[i % 5], p.x, -0.87 + p.y, 0.06 + p.z, sg);
        }
        part(new THREE.CylinderGeometry(0.2, 0.21, 0.07, 16), sole, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.42);
        const tag = part(S(0.05, 10, 8), leaf, 0, -0.74, 0.14, sg); tag.scale.set(0.7, 1.1, 0.3); tag.rotation.x = -0.5;
      } else {
        part(S(0.2), M.shoe, 0, -0.88, 0.07, sg).scale.set(0.95, 0.62, 1.35);
        part(new THREE.CylinderGeometry(0.19, 0.2, 0.05, 16), M.sole, 0, -0.97, 0.07, sg).scale.set(1, 1, 1.4);
      }
    });
  }
  // 三個位置各自重建：背上（accBack）、右手（accHand）、肩膀（accShoulder）
  function buildBack(kind) {
    clear(accBack);
    if (kind === "bag") {
      // 背包＋兩條肩帶
      const m = mat(0xd9822b), dark = mat(0xa85f1c);
      part(new THREE.BoxGeometry(0.66, 0.72, 0.3), m, 0, 1.42, -0.55, accBack);
      part(new THREE.BoxGeometry(0.5, 0.26, 0.08), dark, 0, 1.3, -0.73, accBack);   // 前口袋
      part(S(0.33, 20, 8), m, 0, 1.78, -0.55, accBack).scale.set(1, 0.3, 0.46);      // 圓頂
      [-1, 1].forEach((sd) => part(new THREE.BoxGeometry(0.09, 0.62, 0.05), dark, sd * 0.22, 1.5, 0.46, accBack).rotation.x = -0.12);
    } else if (kind === "tote") {
      // 環保購物袋（累積減碳任務 7 天）：帆布袋斜揹在背後，一條長背帶從左肩斜到右腰，袋口冒出蔬菜葉
      const canvas = mat(0xefe3c4, { roughness: 0.95 }), strap = mat(0x6aa84f), leaf = mat(0x5fae45);
      const bag = new THREE.Group(); bag.position.set(0.14, 1.3, -0.52); bag.rotation.z = -0.12; accBack.add(bag);
      part(new THREE.BoxGeometry(0.66, 0.64, 0.2), canvas, 0, 0, 0, bag);
      // 袋子正面（朝後）印一片綠葉
      const mark = part(S(0.11, 12, 8), strap, 0, -0.02, -0.105, bag); mark.scale.set(0.75, 1.25, 0.12); mark.rotation.z = 0.5;
      [[-0.13, 0.36, -0.3], [0.04, 0.4, 0.1], [0.18, 0.35, 0.45]].forEach(([x, y, r]) => {
        const l = part(S(0.11, 12, 8), leaf, x, y, 0, bag); l.scale.set(0.6, 1.3, 0.35); l.rotation.z = r;
      });
      // 背帶：左肩前面斜下來、繞過背後接到袋子
      const front = part(new THREE.BoxGeometry(0.1, 1.0, 0.05), strap, 0.05, 1.42, 0.47, accBack); front.rotation.z = 0.62;
      part(new THREE.BoxGeometry(0.1, 0.55, 0.05), strap, -0.2, 1.62, -0.5, accBack).rotation.z = -0.62;
    }
  }
  function buildHand(kind) {
    clear(accHand);
    if (kind === "lens") {
      // 右手拿放大鏡
      const g = new THREE.Group(); g.rotation.x = 1.1; accHand.add(g); // 往前舉
      part(new THREE.CylinderGeometry(0.035, 0.04, 0.32, 8), mat(0x7a4a2a), 0, 0.12, 0, g);
      part(new THREE.TorusGeometry(0.17, 0.03, 8, 24), mat(0xc9a74a, { metalness: 0.4 }), 0, 0.45, 0, g);
      part(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ color: 0xcfeaf5, transparent: true, opacity: 0.45, side: THREE.DoubleSide }), 0, 0.45, 0, g);
    } else if (kind === "can") {
      // 右手提著澆水壺（累積澆水 5 天）：壺身、提把、往前斜上的壺嘴、蓮蓬頭
      const g = new THREE.Group(); g.position.set(0, -0.06, 0.02); accHand.add(g);
      const tin = mat(0x4fb3e8, { metalness: 0.25, roughness: 0.45 }), rim = mat(0x2f86bd, { metalness: 0.3 });
      part(new THREE.CylinderGeometry(0.17, 0.19, 0.3, 18), tin, 0, -0.24, 0, g);
      part(new THREE.TorusGeometry(0.17, 0.02, 6, 20), rim, 0, -0.09, 0, g).rotation.x = Math.PI / 2;
      part(new THREE.TorusGeometry(0.12, 0.025, 6, 16, Math.PI), rim, 0, -0.09, 0, g).rotation.y = Math.PI / 2; // 提把
      const sp = part(new THREE.CylinderGeometry(0.028, 0.04, 0.36, 8), tin, 0, -0.2, 0.26, g);
      sp.rotation.x = 0.95;
      part(new THREE.CylinderGeometry(0.07, 0.035, 0.06, 12), rim, 0, -0.08, 0.41, g).rotation.x = 0.95; // 蓮蓬頭
    } else if (kind === "sprout") {
      // 手捧小樹苗（累積澆水 20 天）：右手往前托著一個陶盆，盆裡一株兩片葉的小苗
      const g = new THREE.Group(); g.rotation.x = 1.15; accHand.add(g);
      const p = new THREE.Group(); p.position.set(0, 0.2, 0.06); p.rotation.x = -1.15; g.add(p); // 盆子保持直立
      const clayM = mat(0xc8683c, { roughness: 0.85 }), soil = mat(0x5a3b26), leaf = mat(0x6cc24a);
      part(new THREE.CylinderGeometry(0.19, 0.14, 0.24, 18), clayM, 0, 0.05, 0, p);
      part(new THREE.TorusGeometry(0.19, 0.035, 6, 20), clayM, 0, 0.17, 0, p).rotation.x = Math.PI / 2;
      part(new THREE.CircleGeometry(0.17, 18), soil, 0, 0.16, 0, p).rotation.x = -Math.PI / 2;
      part(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 6), leaf, 0, 0.28, 0, p);
      [-1, 1].forEach((sd) => {
        const l = part(S(0.09, 12, 8), leaf, sd * 0.09, 0.4, 0, p);
        l.scale.set(1.25, 0.32, 0.7); l.rotation.z = sd * 0.45;
      });
    } else if (kind === "leafbrella") {
      // 大葉子傘（累積澆水 30 天）：右手握著葉柄，一片大葉子撐在頭頂上
      const g = new THREE.Group(); accHand.add(g);
      const stem = mat(0x7fa83a), leaf = mat(0x4f9a3a, { side: THREE.DoubleSide }), vein = mat(0x9cc95a);
      part(new THREE.CylinderGeometry(0.035, 0.045, 2.45, 8), stem, 0, 1.17, 0.02, g);
      // 葉子中心移到頭頂正上方（手在身體右邊約 0.6），高過帽子；往前傾一點，正面看得到葉面
      const blade = new THREE.Group(); blade.position.set(-0.6, 2.38, 0.05); blade.rotation.set(0.28, 0, 0.1); g.add(blade);
      part(S(0.85, 28, 12), leaf, 0, 0, 0, blade).scale.set(1.05, 0.12, 1.1);
      part(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 6), vein, 0, 0.12, 0, blade).rotation.x = Math.PI / 2; // 葉脈
      part(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 6), stem, 0.33, 0.06, 0, blade).rotation.z = Math.PI / 2; // 葉柄彎過去接葉子
    } else if (kind === "cup") {
      // 環保杯（累積減碳任務 3 天）：右手拿著一個綠色隨行杯，杯身一圈木色隔熱套、頂上白色杯蓋
      const g = new THREE.Group(); g.position.set(0, 0.03, 0.13); g.scale.setScalar(1.1); accHand.add(g);
      const cupM = mat(0x4fb06a, { roughness: 0.45 }), sleeve = mat(0xc99a62, { roughness: 0.9 }), lid = mat(0xf4f1ea, { roughness: 0.4 });
      part(new THREE.CylinderGeometry(0.15, 0.12, 0.42, 18), cupM, 0, 0.06, 0, g);
      part(new THREE.CylinderGeometry(0.152, 0.137, 0.16, 18), sleeve, 0, 0.04, 0, g);
      part(new THREE.CylinderGeometry(0.165, 0.16, 0.07, 18), lid, 0, 0.3, 0, g);
      part(new THREE.CylinderGeometry(0.1, 0.13, 0.05, 18), lid, 0, 0.36, 0, g);
      part(new THREE.BoxGeometry(0.06, 0.03, 0.03), mat(0x3b8a52), 0, 0.395, 0.06, g); // 喝水口
    }
  }
  function buildShoulder(kind) {
    clear(accShoulder);
    if (kind === "bird") {
      // 肩膀上的綠繡眼（解鎖山櫻花主角樹）
      const g = new THREE.Group(); g.position.set(0.57, 1.77, 0.02); g.rotation.y = 0.35; accShoulder.add(g);
      const olive = mat(0x9cbc2e), cream = mat(0xf4ecc6), dark = mat(0x2a1f1d), white = mat(0xffffff);
      part(S(0.15, 16, 12), olive, 0, 0.12, 0, g).scale.set(0.9, 0.85, 1.15);
      part(S(0.12, 14, 10), cream, 0, 0.09, 0.04, g).scale.set(0.8, 0.75, 1);
      part(S(0.11, 16, 12), olive, 0, 0.27, 0.1, g);
      [-1, 1].forEach((k) => {
        part(new THREE.TorusGeometry(0.03, 0.012, 6, 14), white, k * 0.075, 0.29, 0.15, g).rotation.y = k * 0.9;
        part(S(0.02, 8, 6), dark, k * 0.08, 0.29, 0.155, g);
      });
      part(new THREE.ConeGeometry(0.025, 0.08, 8), dark, 0, 0.26, 0.24, g).rotation.x = Math.PI / 2;
      part(S(0.07, 10, 8), olive, 0, 0.12, -0.2, g).scale.set(0.8, 0.35, 1.5);
    } else if (kind === "globe") {
      // 肩膀上的小地球（累積減碳任務 15 天）：藍色海洋＋綠色陸地的小星球，頭頂冒一株兩片葉的嫩芽，也有笑臉
      const g = new THREE.Group(); g.position.set(0.6, 2.0, 0.02); accShoulder.add(g);
      const sea = mat(0x4aa8e8, { roughness: 0.45 }), land = mat(0x6cc24a, { roughness: 0.7 }), dark = new THREE.MeshBasicMaterial({ color: 0x241d1a });
      part(S(0.2, 24, 18), sea, 0, 0, 0, g);
      // 陸地：幾塊扁扁的綠色貼在球面上
      [[0.3, 0.5, 0.09], [-0.9, 0.2, 0.08], [2.2, -0.3, 0.1], [3.6, 0.4, 0.08], [1.2, -0.7, 0.07]].forEach(([a, b, r]) => {
        const p = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(0.185);
        const m = part(S(r, 12, 8), land, p.x, p.y, p.z, g);
        m.quaternion.setFromUnitVectors(Z, p.clone().normalize()); m.scale.set(1.3, 1, 0.45);
      });
      [-1, 1].forEach((k) => part(S(0.022, 8, 6), dark, k * 0.065, 0.03, 0.19, g));        // 眼睛
      const sm = part(new THREE.TorusGeometry(0.04, 0.012, 6, 12, Math.PI), dark, 0, -0.03, 0.19, g); sm.rotation.z = Math.PI;
      part(new THREE.CylinderGeometry(0.012, 0.015, 0.12, 6), land, 0, 0.25, 0, g);         // 嫩芽
      [-1, 1].forEach((k) => { const l = part(S(0.05, 10, 8), land, k * 0.05, 0.31, 0, g); l.scale.set(1.2, 0.35, 0.7); l.rotation.z = k * 0.45; });
    }
  }
  let cur = {};
  function set(cfg) {
    const c = normAvatar(cfg);
    M.shirt.color.set(c.shirt); M.pants.color.set(c.pants); M.skin.color.set(c.skin); M.hair.color.set(c.hairColor);
    if (c.hair !== cur.hair) buildHair(c.hair);
    if (c.hat !== cur.hat || (c.hat === "cap" && c.shirt !== cur.shirt)) buildHat(c.hat, c.shirt);
    if (c.back !== cur.back) buildBack(c.back);
    if (c.acc !== cur.acc) buildHand(c.acc);
    if (c.shoulder !== cur.shoulder) buildShoulder(c.shoulder);
    if (c.shoes !== cur.shoes) buildShoes(c.shoes);
    cur = c;
  }
  set(AVATAR_DEFAULT);
  return { root, body, legL: legs[0], legR: legs[1], armL: arms[0], armR: arms[1], set };
}

/* 小人有五、六十個小零件，一個零件就要畫一次。地圖上把它們併成「身體、兩手、兩腳」五塊（顏色寫進頂點），手機少做很多事。
   換造型時重併一次；透明的（腮紅、放大鏡片）和會發光的（小雨雲）維持原樣。 */
function mergeAvatar(A, material, order) {
  const made = [];
  return () => {
    made.forEach((m) => { m.parent?.remove(m); m.geometry.dispose(); });
    made.length = 0;
    A.root.updateMatrixWorld(true);
    const limbs = [A.legL, A.legR, A.armL, A.armR], bufs = new Map([A.body, ...limbs].map((g) => [g, new Buf()]));
    const inv = new Map([...bufs.keys()].map((g) => [g, g.matrixWorld.clone().invert()]));
    A.body.traverse((o) => {
      if (!o.isMesh) return;
      o.visible = true; o.renderOrder = order;
      if (o.material.transparent || o.material.emissive?.getHex()) return;
      let g = o.parent;
      while (!bufs.has(g)) g = g.parent;
      bufs.get(g).geo(o.geometry, [o.material.color.r, o.material.color.g, o.material.color.b], inv.get(g).clone().multiply(o.matrixWorld));
      o.visible = false;
    });
    bufs.forEach((b, g) => {
      if (!b.p.length) return;
      const m = new THREE.Mesh(b.build(), material);
      m.renderOrder = order;
      g.add(m); made.push(m);
    });
  };
}

export function createWorld(stage, { C, trees, featured, quality = 1, reduced = false, terrain, onTapTree, onTapGround, onView }) {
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // 亮部柔、暗部深，有黏土模型的厚實感
  renderer.domElement.className = "world";
  stage.prepend(renderer.domElement);
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = "labels";
  stage.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const SKY_HORIZON = 0xdcecf6; // 地平線：很淡的藍白色
  scene.fog = new THREE.Fog(SKY_HORIZON, 480, 1200);
  // near 會跟著遠近調（近看 0.5 才不會切到樹幹；遠看調大，遠處才不會閃爍）；far 要涵蓋遠山與天空
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);

  /* ---------- 光線：午後強烈的暖陽＋藍天的反光（亮暗對比要夠，模型才立體）。校園不會動，影子只在開始時算一次 ---------- */
  const hemi = new THREE.HemisphereLight(0xd3e8ff, 0xa3b38e, 1.2);
  const sun = new THREE.DirectionalLight(0xffeccc, 3.4);
  sun.position.set(...SUN_DIR);
  scene.add(hemi, sun);
  const shadow = Q.shadow > 0;
  if (shadow) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(Math.min(Q.shadow, renderer.capabilities.maxTextureSize));
    Object.assign(sun.shadow.camera, { left: -176, right: 176, top: 160, bottom: -160, near: 60, far: 620 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.12; sun.shadow.radius = 3;
    sun.shadow.autoUpdate = false;
  }

  /* ---------- 校園：地面、建築、樹（map-*.js） ---------- */
  const clouds = quality < 2; // 雲影：低畫質不算
  const solid = look(new THREE.MeshLambertMaterial({ vertexColors: true }), { clouds });
  const leafy = look(new THREE.MeshLambertMaterial({ vertexColors: true }), { clouds, wind: true });
  const mats = { solid, glass: look(quality < 2 ? new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x8a8a7a, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { clouds }) };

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
  const fit = (x, z, r, k) => Math.max(k === "shrub" || k === "column" ? 0.75 : 0.5, Math.min(1, (wallDistance(x, z) + 0.6) / r));

  const featuredIds = new Set(featured.map((f) => f.id));
  // 清冊座標有幾公尺誤差：落在樓梯上的樹，畫的時候移到樓梯旁（不改樹的資料，定位解鎖照清冊座標）
  const shown = trees.map((t) => {
    const o = { id: t.id, sp: t.sp, x: t.x, z: t.z, big: featuredIds.has(t.id) };
    T.stairs.forEach((s) => {
      const a = (o.x - s.a[0]) * s.ux + (o.z - s.a[1]) * s.uz, w = -(o.x - s.a[0]) * s.uz + (o.z - s.a[1]) * s.ux, lim = s.w / 2 + 1.5;
      if (a > -2 && a < s.L + 1.5 && Math.abs(w) < lim) { const m = (w < 0 ? -lim : lim) - w; o.x -= s.uz * m; o.z += s.ux * m; }
    });
    return o;
  });
  makeBuildings({ scene, C, T, mats, shadow });
  makeProps({ scene, C, T, mats, shadow });
  const forest = createForest({ scene, trees: shown, shrubs: hedgeSpots({ C, T }), gh: T.gridH, fit, quality, material: leafy, shadow });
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

  let wxHemi = 1.2, bolt = 0; // 天光強度、閃電剩餘秒數
  let wxFog = 1; // 天氣的霧距倍數（1＝晴天；陰天、下雨變小＝遠處更早變淡），applyCam 會用到，所以放在前面
  const timeU = U.uTime;
  U.uWind.value = reduced ? 0 : 1;

  /* ---------- 雲海：一團團圓滾滾的雲繞在島的外圍、比地面低，不會擋住校園。整圈只畫一次，慢慢繞著島轉。 ---------- */
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35 });
  const SEA_N = 44, sea = (() => {
    const B = new Buf(), ball = new THREE.IcosahedronGeometry(1, 1), r = rng(5), o = new THREE.Object3D();
    [[0, 0, 0, 1, 0.62, 0.8], [0.95, -0.12, 0.1, 0.72, 0.45, 0.6], [-0.9, -0.14, -0.05, 0.78, 0.46, 0.62], [0.35, 0.28, -0.1, 0.6, 0.5, 0.55], [-1.6, -0.25, 0.05, 0.45, 0.26, 0.4], [1.6, -0.25, 0, 0.42, 0.25, 0.4]].forEach(([x, y, z, a, b, c]) => B.geo(ball, 0xffffff, M4(x, y, z, 0, 0, 0, a, b, c)));
    const m = new THREE.InstancedMesh(B.build(), cloudMat, SEA_N);
    for (let i = 0; i < SEA_N; i++) {
      const a = (((i * 0.618) % 1) + r() * 0.04) * 6.283, R = 245 + r() * 250, s = 15 + r() * 20;
      o.position.set(Math.cos(a) * R, -14 - r() * 34 - (R - 245) * 0.06, Math.sin(a) * R); o.rotation.set(0, r() * 6.283, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    m.frustumCulled = false; scene.add(m); return m;
  })();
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
  U.uNoise.value = cloudTex; // 地面的雲影也用這一張
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: timeU, uCloud: { value: cloudTex },
      uTop: { value: new THREE.Color(0x6fb4e2) },
      uHorizon: { value: new THREE.Color(SKY_HORIZON) },
      uLow: { value: new THREE.Color(0x9fcdec) },   // 島的下方：從高處往下看時的背景色
      uSun: { value: sun.position.clone().normalize() },
      uCover: { value: 0 },   // 天氣：0＝晴天的零散雲，1＝整片雲
      uGray: { value: 0 },    // 天氣：雲有多灰（下雨、雷雨比較暗）
    },
    vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir;
uniform sampler2D uCloud;
uniform float uTime, uCover, uGray; uniform vec3 uTop, uHorizon, uLow, uSun;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = d.y > 0.0 ? mix(uHorizon, uTop, pow(d.y, 0.45)) : mix(uHorizon, uLow, smoothstep(0.0, 0.75, -d.y));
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

  let labelsDirty = true, wakeT = 0;
  const wake = () => { wakeT = performance.now() + 600; }; // 有動靜：接下來 0.6 秒全速畫

  /* ---------- 鏡頭用：點 (x, y, z) 是否在某棟建築裡面（多留 0.6 公尺），或鑽進山坡裡 ---------- */
  function inBuilding(x, y, z) {
    if (y < T.gridH(x, z) + 0.6) return true;
    for (const b of C.buildings) {
      if (y > b.top + (b.name === "中正堂" ? 7 : 1.4)) continue; // 中正堂是弧形屋頂，中間高出 6 公尺多
      if (!insidePoly(x, z, b.poly)) continue;
      if (y > b.floor && y < b.floor + 3.3 && T.inPassage(x, z)) continue; // 穿堂裡面是空的
      return true;
    }
    return false;
  }

  /* ---------- 樹：鏡頭一動就重排；近看時擋在鏡頭和小人中間的，先藏起樹冠只留樹幹 ---------- */
  const tmp = new THREE.Object3D();
  const others = trees.filter((t) => !featuredIds.has(t.id));
  let sightHide = null;
  function clearView(ax, az, bx, bz, near) {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    sightHide = near ? (o) => {
      if (featuredIds.has(o.id)) return false;
      const u = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L));
      return u < 0.95 && Math.hypot(o.x - ax - dx * u, o.z - az - dz * u) < 3.2; // u < 0.95：小人身後的樹不用藏
    } : null;
  }

  // 已解鎖的一般樹：頭上一片小葉子標記
  const leafGeo = new THREE.OctahedronGeometry(0.9, 0).scale(1, 0.45, 1);
  const leafMarks = new THREE.InstancedMesh(leafGeo, new THREE.MeshBasicMaterial({ color: 0x3fbf6a, toneMapped: false }), others.length);
  leafMarks.count = 0;
  leafMarks.frustumCulled = false;
  scene.add(leafMarks);

  /* ---------- 主角樹（樹形跟著樹種，比一般樹大；光圈與名牌） ---------- */
  const featuredViews = new Map();
  // 主角樹暫時不在地圖上標出來（2026-12-05 使用者決定）：不顯示名牌與地上的光圈，樹模型照樣有、點了照樣能看資料。
  // 之後要恢復，把這裡改成 true 即可。
  const SHOW_FEATURED = false;
  const ringGeo = new THREE.RingGeometry(5.2, 6.4, 36).rotateX(-Math.PI / 2);
  featured.forEach((f) => {
    const t = forest.get(f.id);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ toneMapped: false, color: 0xffc23d, transparent: true, opacity: 0.6, depthWrite: false }));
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
  const mergeA = mergeAvatar(A, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }), 12);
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
      new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false, depthWrite: false, fog: false }));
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
    youTag.position.set(me.x, y + 2.3 + Math.max(0, cam.d - 40) * 0.03, me.z);
  }

  /* ---------- 定位光圈、瞬移特效 ---------- */
  const accRing = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ toneMapped: false, color: 0x3a86ff, transparent: true, opacity: 0, depthWrite: false }));
  accRing.position.y = 0.3;
  scene.add(accRing);
  const flash = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 30, 16, 1, true),
    new THREE.MeshBasicMaterial({ toneMapped: false, color: 0xbff7d0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(flash);
  let flashT = 0, accT = 0;

  /* ---------- 鏡頭 ---------- */
  // 俯角跟著遠近自動變（學生不能自己調）：遠看約 46° 俯視全校（看得到島側面的土層），拉近時慢慢放平到約 9°，像站在小人身後。
  // 視角上下各 19°，俯角要小於 19° 才看得到地平線、遠山和天空
  const PITCH_FAR = 0.8, PITCH_NEAR = 0.16;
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
  const D_MIN = 7, D_MAX = 620; // 拉到最遠看得到整座島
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
    // 霧跟著鏡頭遠近走：島保持清楚，遠處的雲海慢慢淡掉
    setFog(); // 陰天、下雨時霧拉近（wxFog）
    if (!bolt) setHemi();
    // 腳下光圈：近看約 1 公尺寬，遠看跟著放大，螢幕上大小差不多
    marker.scale.setScalar(THREE.MathUtils.clamp(cam.d * 0.014, 0.4, 6));
    youTag.position.y = me.y + 2.3 + Math.max(0, cam.d - 40) * 0.03;
    const far = cam.d > 230;
    if (far !== lastFar) { lastFar = far; bldgLabels.forEach((el) => el.classList.toggle("hide", far)); }
    stage.classList.toggle("far", cam.d > 330);
    stage.classList.toggle("tiltshift", quality === 0 && !slowGpu && cam.d > 130);
    const tilted = cam.tilt !== null;
    if (cam.yaw !== lastYaw || tilted !== lastTilted) { lastYaw = cam.yaw; lastTilted = tilted; onView?.({ yaw: cam.yaw, tilted }); }
  }
  let lastTilted = false, slowGpu = false; // slowGpu：電腦跑得慢就先關掉邊緣模糊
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
  const otherIndex = new Map(others.map((t, i) => [t.id, i]));
  function setUnlocked(unlocks) {
    featuredViews.forEach((v, id) => {
      const on = !!unlocks[id];
      v.ring.material.color.set(on ? 0x3fbf6a : 0xffc23d);
      v.pin.classList.toggle("done", on);
    });
    let n = 0;
    Object.keys(unlocks).forEach((id) => {
      const i = otherIndex.get(id);
      if (i === undefined) return;
      const t = forest.get(id);
      tmp.position.set(t.x, forest.top(id) + 1.2, t.z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix();
      leafMarks.setMatrixAt(n++, tmp.matrix);
    });
    leafMarks.count = n;
    leafMarks.instanceMatrix.needsUpdate = true;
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
     陰天、雨天主要靠光線和色調表現（陽光變弱、天光變強、顏色偏冷偏灰），再加雨絲和偶爾的閃電；切換時幾秒內慢慢變過去。 ---------- */
  const WX = {
    sunny:    { top: 0x5fa6ea, hor: 0xdcecf6, low: 0x9fcdec, cover: 0, gray: 0, sun: 3.4, sunC: 0xffeccc, hemi: 1.2, hemiSky: 0xd3e8ff, hemiG: 0xb4b49a, exp: 0.92, shade: 0.4, sea: 24, cloudC: 0xffffff, sat: 1.12, con: 1.07, tint: [1.025, 1, 0.965], wet: 0, fog: 1, rain: 0 },
    cloudy:   { top: 0x8fb6d9, hor: 0xe1eaf1, low: 0xb4cfe2, cover: 0.45, gray: 0.1, sun: 2.5, sunC: 0xfff1dc, hemi: 1.4, hemiSky: 0xdae6f0, hemiG: 0x9ead8e, exp: 0.95, shade: 0.55, sea: 32, cloudC: 0xfbfcfd, sat: 1.04, con: 1, tint: [1, 1, 1], wet: 0, fog: 0.94, rain: 0 },
    overcast: { top: 0xa7b2bc, hor: 0xd6dce1, low: 0xbcc7d0, cover: 1, gray: 0.35, sun: 0.95, sunC: 0xeef2f6, hemi: 2.05, hemiSky: 0xe6ebef, hemiG: 0x8f9a88, exp: 0.9, shade: 0.25, sea: 40, cloudC: 0xeceff2, sat: 0.9, con: 0.98, tint: [0.98, 1, 1.03], wet: 0, fog: 0.82, rain: 0 },
    rain:     { top: 0x8692a0, hor: 0xb8c1c9, low: 0x9ea9b4, cover: 1, gray: 0.6, sun: 0.5, sunC: 0xe6ecf2, hemi: 1.95, hemiSky: 0xcfd7df, hemiG: 0x7d8878, exp: 0.84, shade: 0.2, sea: 44, cloudC: 0xd2d8de, sat: 0.84, con: 0.98, tint: [0.96, 0.99, 1.04], wet: 1, fog: 0.68, rain: 1 },
    storm:    { top: 0x5e6977, hor: 0x8f99a5, low: 0x77828f, cover: 1, gray: 0.85, sun: 0.3, sunC: 0xdfe5ee, hemi: 1.65, hemiSky: 0xb4bec9, hemiG: 0x6b7468, exp: 0.78, shade: 0.2, sea: 44, cloudC: 0xadb5be, sat: 0.78, con: 1.02, tint: [0.95, 0.98, 1.05], wet: 1, fog: 0.56, rain: 1.5 },
  };
  const WX_COL = ["top", "hor", "low", "sunC", "hemiSky", "hemiG", "cloudC"], WX_NUM = ["cover", "gray", "sun", "hemi", "exp", "shade", "sea", "sat", "con", "tr", "tg", "tb", "wet", "fog", "rain"];
  const wxState = (k) => {
    const p = WX[k] || WX.sunny, s = { ...p, tr: p.tint[0], tg: p.tint[1], tb: p.tint[2] };
    WX_COL.forEach((c) => (s[c] = new THREE.Color(p[c])));
    return s;
  };  const wxNow = wxState("sunny");
  let wxGoal = null, wxKind = "sunny";
  // 走路視角常常面對背光的牆：鏡頭越近，天光補越多，暗面才不會死黑
  function setHemi(add = 0) { hemi.intensity = wxHemi * (1 + 0.4 * (1 - tiltOf(cam.d))) + add; }
  function setFog() {
    scene.fog.near = cam.d + 150 * wxFog;
    scene.fog.far = cam.d + 560 * wxFog;
  }
  function applyWx() {
    const s = wxNow, u = sky.material.uniforms;
    u.uTop.value.copy(s.top); u.uHorizon.value.copy(s.hor); u.uLow.value.copy(s.low); u.uCover.value = s.cover; u.uGray.value = s.gray;
    scene.fog.color.copy(s.hor);
    sun.intensity = s.sun; wxHemi = s.hemi; setHemi(); hemi.color.copy(s.hemiSky);
    sun.color.copy(s.sunC); hemi.groundColor.copy(s.hemiG); renderer.toneMappingExposure = s.exp;
    U.uCloud.value = s.shade; U.uSat.value = s.sat; U.uCon.value = s.con; U.uTint.value.set(s.tr, s.tg, s.tb); U.uWet.value = s.wet; U.uWetSky.value.copy(s.hor).convertLinearToSRGB();
    cloudMat.color.copy(s.cloudC); cloudMat.emissive.copy(s.cloudC); sea.count = Math.round(s.sea);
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
    for (const key of WX_COL) { s[key].lerp(g[key], k); left = Math.max(left, Math.abs(s[key].r - g[key].r) + Math.abs(s[key].g - g[key].g) + Math.abs(s[key].b - g[key].b)); }
    for (const key of WX_NUM) { s[key] += (g[key] - s[key]) * k; left = Math.max(left, Math.abs(g[key] - s[key])); }
    if (left < 0.002) { Object.assign(s, g); wxGoal = null; }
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
  let nextBolt = 6;
  function stepStorm(dt) {
    if (wxKind !== "storm" || reduced) { if (bolt) { bolt = 0; setHemi(); } return; }
    nextBolt -= dt;
    if (nextBolt <= 0) { bolt = 0.45; nextBolt = 8 + Math.random() * 12; }
    if (bolt > 0) {
      bolt = Math.max(0, bolt - dt);
      // 0.45 秒內閃兩下
      const f = bolt > 0.3 ? 1 : bolt > 0.22 ? 0.15 : bolt > 0.12 ? 0.7 : 0;
      setHemi(f * 1.5);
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
    if (quality === 0 && !slowGpu) { slowGpu = true; applyCam(); return; }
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
    timeU.value = reduced ? 0 : t; // 雲、雲影：偏好減少動態的使用者，讓它靜止
    if (!reduced) { sea.rotation.y = t * 0.004; }
    stepWx(dt);
    stepStorm(dt);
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
  applyWx();
  scene.updateMatrixWorld();
  renderer.render(scene, camera);   // 先畫一次：算好影子、把貼圖和模型送進顯示晶片，進遊戲後第一次動才不會卡一下
  applyCam();
  raf = requestAnimationFrame(frame);

  return {
    renderer,
    get me() { return { x: me.x, z: me.z }; },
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
    _t: { scene, camera, cam, renderer, forest, applyCam }, // 測試用
    get tilted() { return cam.tilt !== null; },
    get view() { return { tx: cam.tx, tz: cam.tz, d: cam.d, yaw: cam.yaw, tilt: cam.tilt, pitch: pitchNow, cam: camera.position.toArray() }; }, // 測試用
    centerOnMe() { cam.tilt = null; cam.follow = true; focus(me.x, me.z, Math.min(cam.d, 140), false); },
  };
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
  // 葉子傘、小雨雲比較高：鏡頭拉遠、往上看，才不會被切掉
  const tall = full.acc === "leafbrella" || full.hat === "cloud";
  snap.camera.position.set(0, tall ? 2.35 : 1.95, tall ? 8.6 : 6.9);
  snap.camera.lookAt(0, tall ? 2.05 : 1.6, 0);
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
  const set = (cfg) => A.set(cfg);
  let running = false, raf = 0;
  const clock = new THREE.Clock();
  function loop() {
    if (!running) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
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
