// 3D 校園：地形、建築、321 棵樹、小人、鏡頭操作（一指平移、兩指縮放、點擊）
// 樹的模型做法沿用校園島 v0.1。
// 畫質分級做法參考 Abyssal Garden (c) 2026 Maksymilian Dendura, MIT License
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { addLandmarks, BLDG_STYLE } from "./landmarks.js";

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

export function createWorld(stage, { C, trees, featured, quality = 1, reduced = false, terrain = null, onTapTree, onTapGround, onView }) {
  // 地形（terrain.js）：沒給就當成平地
  const T = terrain || { h: () => 0, gridH: () => 0, slope: () => 0, stairs: [], passages: [], pads: [], far: 0, grid: null, baseOf: () => 0, inPassage: () => false };
  const gh = (x, z) => T.h(x, z);
  C.buildings.forEach((b) => { b.floor ??= 0; b.top ??= b.floor + b.h; });
  /* ---------- 畫質 ---------- */
  const Q = [
    { aa: true, ratio: 2, shadow: 2048 },
    { aa: true, ratio: 1.5, shadow: 1024 },
    // 低畫質：關陰影、關反鋸齒，但解析度至少 1.5 倍（iPhone 螢幕是 3 倍，1 倍會糊到看不出窗戶）
    { aa: false, ratio: 1.5, shadow: 0 },
  ][quality] || { aa: true, ratio: 1.5, shadow: 1024 };

  const renderer = new THREE.WebGLRenderer({ antialias: Q.aa, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.ratio));
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = "world";
  stage.prepend(renderer.domElement);
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = "labels";
  stage.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc4e3e2, 480, 1200);
  // near 會跟著遠近調（近看 0.5 才不會切到樹幹；遠看調大，地面上的路、跑道才不會閃爍）；far 要涵蓋遠山與天空
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8aa896, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d4, 1.8);
  sun.position.set(160, 260, 110);
  if (Q.shadow) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    Object.assign(sun.shadow.camera, { left: -175, right: 175, top: 175, bottom: -175, near: 10, far: 700 });
    sun.shadow.bias = -0.0004;
  }
  scene.add(sun);

  /* ---------- 小工具 ---------- */
  const mats = new Map();
  const mat = (c) => {
    const k = typeof c === "string" ? c : c.toString(16);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }));
    return mats.get(k);
  };
  function add(parent, geo, color, x = 0, y = 0, z = 0, shadow = true) {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.castShadow = shadow && !!Q.shadow;
    m.receiveShadow = !!Q.shadow;
    parent.add(m);
    return m;
  }
  function shapeOf(poly, scale = 1) {
    const s = new THREE.Shape();
    poly.forEach(([x, z], i) => (i ? s.lineTo(x * scale, -z * scale) : s.moveTo(x * scale, -z * scale)));
    return s;
  }
  function slab(poly, depth, color, y, scale = 1) {
    const g = new THREE.ExtrudeGeometry(shapeOf(poly, scale), { depth, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return add(scene, g, color, 0, y, 0, false);
  }
  function flat(poly, color, y) {
    const g = new THREE.ShapeGeometry(shapeOf(poly));
    g.rotateX(-Math.PI / 2);
    return add(scene, g, color, 0, y, 0, false);
  }
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  /* ---------- 校內地面：在下面「地形」那段（要用到 bufMesh）---------- */

  /* ---------- 校外：真實街區（OSM）＋外圍程式產生的街廓＋遠山 ----------
     校內全彩，校外一律淡灰米色、不加標籤，視線自然留在校園。
     全部合成少數幾個網格：街區 1 個、外圍街廓 1 個、圍牆 1 個、遠山 3 層。 */
  let seed2 = 97; // 校外用自己的亂數，不影響校內樹木的隨機結果
  const rand2 = () => ((seed2 = (seed2 * 16807) % 2147483647) / 2147483647);
  const vc = new THREE.Color();
  const newBuf = () => ({ p: [], c: [] });
  function tri(g, a, b, d, hex, j = 0) {
    vc.setHex(hex); if (j) vc.offsetHSL(0, 0, j);
    g.p.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
    for (let i = 0; i < 3; i++) g.c.push(vc.r, vc.g, vc.b);
  }
  const openRing = (poly) => {
    const n = poly.length;
    return n > 2 && poly[0][0] === poly[n - 1][0] && poly[0][1] === poly[n - 1][1] ? poly.slice(0, -1) : poly;
  };
  function prism(g, poly, y0, y1, wall, roof, j = 0) {
    const ring = openRing(poly);
    ring.forEach(([x1, z1], i) => {
      const [x2, z2] = ring[(i + 1) % ring.length];
      tri(g, [x1, y0, z1], [x2, y0, z2], [x2, y1, z2], wall, j);
      tri(g, [x1, y0, z1], [x2, y1, z2], [x1, y1, z1], wall, j);
    });
    if (roof === null) return;
    THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []).forEach(([a, b, d]) =>
      tri(g, [ring[a][0], y1, ring[a][1]], [ring[b][0], y1, ring[b][1]], [ring[d][0], y1, ring[d][1]], roof, j));
  }
  // 道路、溪流：貼著地形走（每段切成 3 公尺以內，每個點各自取地面高度；y＝離地多高）
  function ribbon(g, line0, w, y, hex) {
    const r = w / 2;
    const line = [];
    for (let i = 0; i < line0.length - 1; i++) {
      const [x1, z1] = line0[i], [x2, z2] = line0[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 3));
      for (let k = 0; k < n; k++) line.push([x1 + ((x2 - x1) * k) / n, z1 + ((z2 - z1) * k) / n]);
    }
    line.push(line0[line0.length - 1]);
    const at = (x, z) => [x, gh(x, z) + y, z];
    for (let i = 0; i < line.length - 1; i++) {
      const [x1, z1] = line[i], [x2, z2] = line[i + 1];
      const L = Math.hypot(x2 - x1, z2 - z1) || 1, nx = (-(z2 - z1) / L) * r, nz = ((x2 - x1) / L) * r;
      tri(g, at(x1 + nx, z1 + nz), at(x2 + nx, z2 + nz), at(x2 - nx, z2 - nz), hex);
      tri(g, at(x1 + nx, z1 + nz), at(x2 - nx, z2 - nz), at(x1 - nx, z1 - nz), hex);
    }
    // 轉角補一個八角形，接縫才不會缺一角
    for (let i = 1; i < line.length - 1; i++) {
      const [x, z] = line[i];
      for (let k = 0; k < 8; k++) {
        const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2;
        tri(g, at(x, z), at(x + Math.cos(a0) * r, z + Math.sin(a0) * r), at(x + Math.cos(a1) * r, z + Math.sin(a1) * r), hex);
      }
    }
  }
  function bufMesh(g, { fog = true, rough = 0.95, basic = false } = {}) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(g.p, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(g.c, 3));
    if (!basic) geo.computeVertexNormals();
    const m = basic
      ? new THREE.MeshBasicMaterial({ vertexColors: true, fog, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: rough, fog, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, m);
    scene.add(mesh);
    return mesh;
  }

  // 遠景地面：地形範圍外的一大片淡灰綠平地（高度＝地形最外圈）
  const groundOut = new THREE.Mesh(new THREE.CircleGeometry(3200, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xd3d9cc, roughness: 1 }));
  groundOut.position.y = T.far - 0.08;
  groundOut.receiveShadow = !!Q.shadow;
  scene.add(groundOut);

  /* ---------- 地形（2026-12-10）：學校蓋在山坡上。terrain.js 算好 2 公尺一格的高度，這裡畫成網格。
     校內草地色、校外淡灰綠；陡的地方（擋土牆、邊坡）漸漸變成石牆色。
     校內、校外分成兩個網格：校外要加霧，校內不用。 ---------- */
  const terrainMeshes = [];
  const addMistLater = []; // 校外地形的材質：等 addMist 定義好再加霧
  let groundIn = null;
  if (T.grid) {
    const { x0, z0, cell, nx, nz, H, inside } = T.grid;
    const pos = new Float32Array(nx * nz * 3), colors = new Float32Array(nx * nz * 3);
    const cIn = new THREE.Color(0xb9d98f), cOut = new THREE.Color(0xd3d9cc);
    const rIn = new THREE.Color(0xa8a496), rOut = new THREE.Color(0xc4c2b8), c = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      pos[k * 3] = x0 + i * cell; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z0 + j * cell;
      const gx = (H[j * nx + Math.min(i + 1, nx - 1)] - H[j * nx + Math.max(i - 1, 0)]) / (2 * cell);
      const gz = (H[Math.min(j + 1, nz - 1) * nx + i] - H[Math.max(j - 1, 0) * nx + i]) / (2 * cell);
      const t = THREE.MathUtils.smoothstep(Math.hypot(gx, gz), 0.5, 1.0);
      c.copy(inside[k] ? cIn : cOut).lerp(inside[k] ? rIn : rOut, t);
      colors.set([c.r, c.g, c.b], k * 3);
    }
    const idxIn = [], idxOut = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      const all = inside[a] && inside[b] && inside[d] && inside[e];
      (all ? idxIn : idxOut).push(a, d, b, b, d, e);
    }
    const posAttr = new THREE.BufferAttribute(pos, 3), colAttr = new THREE.BufferAttribute(colors, 3);
    let normAttr = null;
    [[idxIn, false], [idxOut, true]].forEach(([idx, mist]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", posAttr);
      geo.setAttribute("color", colAttr);
      geo.setIndex(idx);
      if (!normAttr) {
        // 法線用整張地形一起算（兩個網格接縫處才不會有明暗斷層）
        const all = new THREE.BufferGeometry();
        all.setAttribute("position", posAttr);
        all.setIndex([...idxIn, ...idxOut]);
        all.computeVertexNormals();
        normAttr = all.getAttribute("normal");
      }
      geo.setAttribute("normal", normAttr);
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
      if (mist) addMistLater.push(m);
      const mesh = new THREE.Mesh(geo, m);
      mesh.receiveShadow = !!Q.shadow;
      mesh.castShadow = !!Q.shadow && !mist;
      scene.add(mesh);
      terrainMeshes.push(mesh);
      if (!mist) groundIn = mesh;
    });
  } else {
    slab(C.boundary, 0.3, 0xb9d98f, -0.3);
  }
  // 操場、草坪：平鋪在平台上
  // 12/11 照空拍圖：跑道藍色、外圍深綠，中間是三面籃球場（藍綠球場、紅色禁區與中圈、紅色底）
  const AREA = { park: [0xa5cf7c, 0.12], track: [0x3d9ad6, 0.24], pitch: [0xc9706a, 0.36] };
  const centerOf = (poly) => { const p = openRing(poly); return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]; };
  C.areas.forEach((a) => {
    const [cx, cz] = centerOf(a.poly), y0 = T.gridH(cx, cz);
    if (a.kind === "track") flat(openRing(a.poly).map(([x, z]) => [cx + (x - cx) * 1.07, cz + (z - cz) * 1.07]), 0x2f7d5b, y0 + 0.18);
    flat(a.poly, AREA[a.kind]?.[0] ?? 0xa5cf7c, y0 + (AREA[a.kind]?.[1] ?? 0.1));
    if (a.kind === "pitch") courts(a.poly, y0 + 0.36);
  });
  // 籃球場：沿操場長邊排三面，球場長邊橫跨操場
  function courts(poly, y) {
    const p = openRing(poly), [cx, cz] = centerOf(poly);
    let sxx = 0, szz = 0, sxz = 0;
    p.forEach(([x, z]) => { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); });
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), L = [Math.cos(ang), Math.sin(ang)], S = [-L[1], L[0]];
    const span = (v) => { const d = p.map(([x, z]) => (x - cx) * v[0] + (z - cz) * v[1]); return Math.min(-Math.min(...d), Math.max(...d)); };
    const len = Math.min(28, span(S) * 1.6), wid = len * 0.54, gap = wid + 1.6;
    // 以 (a, b)＝(沿長邊, 沿短邊) 的偏移畫矩形／圓
    const rect = (oa, ob, ha, hb) => [[-ha, -hb], [ha, -hb], [ha, hb], [-ha, hb]].map(([a, b]) => [cx + L[0] * (oa + a) + S[0] * (ob + b), cz + L[1] * (oa + a) + S[1] * (ob + b)]);
    const disc = (oa, ob, r) => Array.from({ length: 24 }, (_, k) => { const t = (k / 24) * Math.PI * 2; return [cx + L[0] * (oa + Math.cos(t) * r) + S[0] * (ob + Math.sin(t) * r), cz + L[1] * (oa + Math.cos(t) * r) + S[1] * (ob + Math.sin(t) * r)]; });
    const LINE = 0xf4f4ee, RED = 0xc9564f;
    for (const k of [-1, 0, 1]) {
      const oa = k * gap;
      flat(rect(oa, 0, wid / 2, len / 2), 0x3fa7c4, y + 0.02);
      flat(disc(oa, 0, 1.9), RED, y + 0.04);
      for (const sg of [-1, 1]) flat(rect(oa, sg * (len / 2 - 2.9), 2.45, 2.9), RED, y + 0.04);
      // 白線：外框四邊＋中線
      flat(rect(oa, 0, wid / 2, 0.08), LINE, y + 0.06);
      for (const sg of [-1, 1]) {
        flat(rect(oa, sg * len / 2, wid / 2, 0.08), LINE, y + 0.06);
        flat(rect(oa + sg * wid / 2, 0, 0.08, len / 2), LINE, y + 0.06);
      }
    }
  }
  // 鋪面平台（中正堂門口廣場）：深灰柏油＋校徽（三個交疊的白圓圈、中間藍色三角形）
  (T.pads || []).filter((pd) => pd.paved).forEach((pd) => {
    flat(pd.poly, pd.paved, pd.h + 0.08);
    if (!pd.logo) return;
    const [lx, lz] = pd.logo, y = pd.h + 0.1;
    const ring = (x0, z0, r, w) => {
      const g = new THREE.RingGeometry(r - w, r, 48).rotateX(-Math.PI / 2);
      add(scene, g, 0xe9e7e0, x0, y, z0, false);
    };
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
      ring(lx + Math.cos(a) * 2.7, lz + Math.sin(a) * 2.7, 4.4, 0.32);
    }
    ring(lx, lz, 8, 0.3);
    flat([[lx, lz - 2.4], [lx + 2.4, lz + 1.6], [lx - 2.4, lz + 1.6]], 0x2f6fc0, y + 0.02);
  });

  // OSM 範圍內：道路、溪流、周邊建築（都貼著地形）
  const town = newBuf();
  const ROAD_W = { primary: 12, secondary: 10, tertiary: 9, residential: 6, service: 4, pedestrian: 4 };
  (C.roads || []).forEach(([kind, line]) => ribbon(town, line, ROAD_W[kind] || 6, 0.06, 0xb4b3ab));
  (C.water || []).forEach(([, line]) => ribbon(town, line, 6, 0.07, 0x9dbcc0));
  (C.context || []).forEach(([levels, poly]) => {
    const h = levels > 0 ? levels * 3.2 : 9 + Math.floor(rand2() * 4) * 3.2; // 沒標樓層的當 3～6 層
    const j = (rand2() - 0.5) * 0.06;
    const base = Math.min(...poly.map(([x, z]) => gh(x, z))) - 0.5;
    prism(town, poly, base, base + 0.5 + h, 0xe2ddd3, 0xcdc6ba, j);
  });
  // 校界：下面是擋土牆（從校外地面到校內地面，石牆色），上面再加 1 公尺的矮牆
  {
    const ring = openRing(C.boundary);
    ring.forEach(([x1, z1], i) => {
      const [x2, z2] = ring[(i + 1) % ring.length];
      const L = Math.hypot(x2 - x1, z2 - z1);
      if (L < 0.1) return;
      const ux = (x2 - x1) / L, uz = (z2 - z1) / L;
      let ox = uz, oz = -ux; // 往外的方向
      if (insidePoly((x1 + x2) / 2 + ox * 1.5, (z1 + z2) / 2 + oz * 1.5, C.boundary)) { ox = -ox; oz = -oz; }
      const n = Math.max(1, Math.ceil(L / 2));
      const pt = (k) => {
        const x = x1 + (x2 - x1) * (k / n), z = z1 + (z2 - z1) * (k / n);
        const hin = T.gridH(x - ox * 2.2, z - oz * 2.2), hout = T.gridH(x + ox * 2.2, z + oz * 2.2);
        return { x, z, lo: Math.min(hin, hout) - 0.4, mid: hin, hi: hin + 1.0 };
      };
      let p = pt(0);
      for (let k = 1; k <= n; k++) {
        const q = pt(k);
        if (p.mid - p.lo > 0.05 || q.mid - q.lo > 0.05) {
          tri(town, [p.x, p.lo, p.z], [q.x, q.lo, q.z], [q.x, q.mid, q.z], 0x9d9a8f);
          tri(town, [p.x, p.lo, p.z], [q.x, q.mid, q.z], [p.x, p.mid, p.z], 0x9d9a8f);
        }
        tri(town, [p.x, p.mid, p.z], [q.x, q.mid, q.z], [q.x, q.hi, q.z], 0xd8cdb9);
        tri(town, [p.x, p.mid, p.z], [q.x, q.hi, q.z], [p.x, p.hi, p.z], 0xd8cdb9);
        p = q;
      }
    });
  }
  const townMesh = bufMesh(town);
  townMesh.receiveShadow = !!Q.shadow;

  /* 圍牆外的霧：依「離圍牆多遠」決定多濃（不是離鏡頭多遠），
     所以不管從哪個角度看，校園外都像被一圈霧包住。
     圍牆外 MIST_D0 公尺內還隱約看得到街道，到 MIST_D1 公尺完全看不見；邊緣用正弦波打亂，不會是一條死板的線。 */
  // 地平線：帶一點藍的白霧色（霧、山腳、霧團都用這個色，才會跟天空接在一起）。
  // 不能太藍：地面上的霧太藍會看起來像湖或海。
  const SKY_HORIZON = 0xe2edf2;
  const MIST_D0 = 6, MIST_D1 = 70;
  const MIST_Y0 = T.far + 6; // 霧的高度加成從這個高度開始算（校外地面大約在 0～20 公尺）
  const mistColor = new THREE.Color(SKY_HORIZON);
  let wxFog = 1; // 天氣的霧距倍數（1＝晴天；陰天、下雨變小＝霧拉近），applyCam 會用到，所以放在前面
  const mistPoly = openRing(C.boundary).map(([x, z]) => new THREE.Vector2(x, z));
  const timeU = { value: 0 }; // 霧、雲共用的時間（秒），在主迴圈更新
  // 平滑雜訊（value noise ＋ 疊加），霧和雲都用它，讓形狀像真的雲霧而不是規則波紋
  const NOISE_GLSL = `
float nHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float nValue(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(nHash(i), nHash(i + vec2(1.0, 0.0)), u.x), mix(nHash(i + vec2(0.0, 1.0)), nHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * nValue(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s;
}`;
  function addMist(m) {
    m.onBeforeCompile = (s) => {
      s.uniforms.uMistPoly = { value: mistPoly };
      s.uniforms.uMistColor = { value: mistColor }; // 跟天氣一起變色（共用同一個顏色物件）
      s.uniforms.uTime = timeU;
      s.vertexShader = s.vertexShader
        .replace("void main() {", "varying vec3 vMistW;\nvoid main() {")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvMistW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("void main() {", `varying vec3 vMistW;
uniform vec2 uMistPoly[${mistPoly.length}];
uniform vec3 uMistColor;
uniform float uTime;
${NOISE_GLSL}
float mistDist(vec2 p) {
  float d = 1e9;
  for (int i = 0; i < ${mistPoly.length}; i++) {
    vec2 a = uMistPoly[i], b = uMistPoly[i == ${mistPoly.length - 1} ? 0 : i + 1];
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    d = min(d, length(p - a - ab * t));
  }
  return d;
}
void main() {`)
        .replace("#include <fog_fragment>", `{
  vec2 q = vMistW.xz;
  // 兩層往不同方向慢慢飄的雜訊：霧的邊緣會呼吸、流動，濃淡也一團一團的
  float n1 = fbm(q * 0.014 + vec2(uTime * 0.012, uTime * 0.005));
  float n2 = fbm(q * 0.035 - vec2(uTime * 0.008, -uTime * 0.011));
  float wob = (n1 - 0.5) * 55.0 + (n2 - 0.5) * 18.0;
  // 高的東西（樓房）霧比較濃；地形本身有高低，所以從 MIST_Y0 以上才算
  float m = smoothstep(${MIST_D0.toFixed(1)}, ${MIST_D1.toFixed(1)}, mistDist(q) + max(vMistW.y - ${MIST_Y0.toFixed(1)}, 0.0) * 0.6 + wob);
  // 霧本身也有明暗：厚的地方亮（被陽光照到的雲頂），薄的地方略帶藍灰
  vec3 mc = uMistColor * mix(0.93, 1.05, smoothstep(0.3, 0.75, n2 * 0.6 + n1 * 0.4));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mc, m);
}
#include <fog_fragment>`);
    };
    return m;
  }
  addMist(groundOut.material);
  addMist(townMesh.material);
  addMistLater.forEach(addMist);

  // 遠山：三層山稜剪影，從霧上方露出來。北邊（-z）是陽明山方向，山最高；南邊是盆地，只留低矮丘陵。
  // 不吃場景的霧，自己用越遠越淡、越偏藍灰的顏色做出空氣感。
  const ridgeH = (a, layer) => {
    const north = Math.max(0, Math.cos(a));            // a = 0 是正北
    const ne = Math.max(0, Math.cos(a - 0.9));          // 東北再一個山頭
    // 山城：四周都有山圍著（南邊也有一圈丘陵），北邊陽明山最高
    const base = 70 + 160 * Math.pow(north, 1.6) + 80 * Math.pow(ne, 3);
    const wig = Math.sin(a * 7 + layer * 2.1) * 0.18 + Math.sin(a * 17 + layer) * 0.08 + Math.sin(a * 3.3 + layer * 5) * 0.14;
    return base * (0.75 + layer * 0.12) * (1 + wig);
  };
  // 越遠越藍越淡（空氣透視），最近一層是看得出綠意的山
  const ridges = []; // 陰天、下雨時整片調暗
  [[2700, 0x9dbdd6, 2], [2250, 0x7eaea2, 1], [1800, 0x5f9a6c, 0]].forEach(([R, hex, layer]) => {
    const g = newBuf(), N = 120;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const h0 = ridgeH(a0, layer), h1 = ridgeH(a1, layer);
      const x0 = Math.sin(a0) * R, z0 = -Math.cos(a0) * R, x1 = Math.sin(a1) * R, z1 = -Math.cos(a1) * R;
      // 山腳是霧的顏色、往上才漸漸變成山色：山像從霧海裡浮出來
      const top = new THREE.Color(hex), foot = new THREE.Color(SKY_HORIZON);
      g.p.push(x0, -30, z0, x1, -30, z1, x1, h1, z1, x0, -30, z0, x1, h1, z1, x0, h0, z0);
      [foot, foot, top, foot, top, top].forEach((c) => g.c.push(c.r, c.g, c.b));
    }
    const m = bufMesh(g, { fog: false, basic: true });
    m.renderOrder = -1;
    ridges.push(m);
  });

  // 天空：上藍下淡的漸層＋會慢慢飄的雲層＋太陽光暈，全部在一個球的 shader 裡算（一次繪製、不用貼圖）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: timeU,
      uTop: { value: new THREE.Color(0x3f97de) },   // 天頂：飽和的天空藍
      uHorizon: { value: new THREE.Color(SKY_HORIZON) },
      uSun: { value: sun.position.clone().normalize() },
      uCover: { value: 0 },   // 天氣：0＝晴天的零散雲，1＝整片雲
      uGray: { value: 0 },    // 天氣：雲有多灰（下雨、雷雨比較暗）
    },
    vertexShader: `varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir;
uniform float uTime, uCover, uGray; uniform vec3 uTop, uHorizon, uSun;
${NOISE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.4));   // 離開地平線很快就轉成天空藍
  float sd = max(dot(d, uSun), 0.0);
  float sunVis = 1.0 - uCover * 0.85;                               // 雲越多，太陽光暈越淡
  col += vec3(1.0, 0.93, 0.8) * (pow(sd, 8.0) * 0.18 + pow(sd, 200.0) * 0.6) * sunVis;   // 太陽周圍的暖色光暈
  if (d.y > 0.0) {
    // 把視線投影到一層高空雲上：越靠地平線雲越扁、越密，有透視感
    vec2 uv = d.xz / (d.y + 0.08) * 0.9;
    vec2 wind = vec2(uTime * 0.006, uTime * 0.0025) * (1.0 + uGray);  // 壞天氣雲飄快一點
    float c = fbm(uv * 1.3 + wind) * 0.65 + fbm(uv * 3.1 - wind * 1.7) * 0.35;
    // 天氣越差，雲的門檻越低（雲越多），整片陰天時雲幾乎蓋滿、只剩濃淡
    float cover = smoothstep(0.48 - uCover * 0.42, 0.72 - uCover * 0.3, c);
    float shade = smoothstep(0.5 - uCover * 0.2, 0.85, c);          // 雲厚的地方底部略暗
    vec3 cloud = mix(vec3(1.0, 0.99, 0.97), vec3(0.80, 0.84, 0.88), shade * 0.7);
    cloud = mix(cloud, vec3(0.50, 0.55, 0.60) * (0.85 + shade * 0.15), uGray * (0.4 + shade * 0.6));   // 雨雲：灰、厚的地方更暗
    cloud += vec3(1.0, 0.9, 0.75) * pow(sd, 6.0) * 0.25 * sunVis;  // 靠近太陽的雲邊被照亮
    float fade = smoothstep(0.0, 0.18, d.y);                       // 地平線附近融進霧裡
    col = mix(col, cloud, cover * fade * (0.92 + uCover * 0.06));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);
  scene.fog.color.setHex(SKY_HORIZON);

  /* 低空霧團：圍牆外一圈柔軟的霧團，繞著校園慢慢漂、忽濃忽淡。
     全部用同一個 InstancedMesh（一次繪製），面向鏡頭的方片＋程式畫出的霧團貼圖。 */
  const puffTex = (() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    let s3 = 5;
    const r3 = () => ((s3 = (s3 * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      // 很多個柔邊圓疊成一團，偏下方的扁一點，像貼地的霧
      const x = 64 + (r3() - 0.5) * 70, y = 70 + (r3() - 0.5) * 34, r = 16 + r3() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,0.32)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // 圍牆在各個方向離中心多遠：用來讓霧團沿著校園外圍漂，不會飄進校園
  const RB_N = 72, rimR = new Float32Array(RB_N);
  for (let i = 0; i < RB_N; i++) {
    const a = (i / RB_N) * Math.PI * 2, dx = Math.sin(a), dz = -Math.cos(a);
    let best = 0;
    mistPoly.forEach((p, k) => {
      const q = mistPoly[(k + 1) % mistPoly.length];
      // 射線 (0,0)+t(dx,dz) 與線段 p→q 的交點
      const ex = q.x - p.x, ez = q.y - p.y, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) return;
      const t = (p.x * ez - p.y * ex) / den, u = (p.x * dz - p.y * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
    });
    rimR[i] = best || 130;
  }
  const rimAt = (a) => {
    const f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * RB_N, i = Math.floor(f) % RB_N;
    return rimR[i] + (rimR[(i + 1) % RB_N] - rimR[i]) * (f - Math.floor(f));
  };
  const PUFFS = quality < 2 ? 42 : 22;
  const puffs = [];
  for (let i = 0; i < PUFFS; i++) {
    puffs.push({
      a: (i / PUFFS) * Math.PI * 2 + rand2() * 0.2,
      off: 28 + rand2() * 70,                  // 在圍牆外多遠（霧團半寬大約 20～40 m，不會蓋進校園太多）
      size: 40 + rand2() * 45,
      y: 6 + rand2() * 26,
      spd: (0.004 + rand2() * 0.006) * (rand2() < 0.8 ? 1 : -1), // 大多順著同一個風向
      ph: rand2() * 6.28,
    });
  }
  const puffAlpha = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1);
  const puffGeo = new THREE.PlaneGeometry(1, 0.6);
  puffGeo.setAttribute("aAlpha", puffAlpha);
  const puffMesh = new THREE.InstancedMesh(puffGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: puffTex }, uTint: { value: new THREE.Color(SKY_HORIZON) } },
    vertexShader: `attribute float aAlpha;
varying vec2 vUv; varying float vA;
void main() {
  vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float s = length(instanceMatrix[0].xyz);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * s;                         // 永遠面向鏡頭
  vUv = uv;
  // 鏡頭太靠近時淡掉，免得整個畫面被一團白蓋住
  vA = aAlpha * smoothstep(12.0, 45.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint;
varying vec2 vUv; varying float vA;
void main() {
  float a = texture2D(uMap, vUv).a * vA;
  if (a < 0.01) discard;
  vec3 col = mix(uTint * 0.97, vec3(1.0), vUv.y);     // 上緣被陽光照亮，下緣略灰
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`,
  }), PUFFS);
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 2;
  scene.add(puffMesh);
  const puffM = new THREE.Matrix4();
  function updatePuffs(t, dt) {
    for (let i = 0; i < PUFFS; i++) {
      const p = puffs[i];
      p.a += p.spd * dt;
      const r = rimAt(p.a) + p.off;
      const k = 0.5 + 0.5 * Math.sin(t * 0.07 + p.ph);           // 忽濃忽淡
      const s = p.size * (0.85 + 0.3 * k);
      puffM.makeScale(s, s, s).setPosition(Math.sin(p.a) * r, T.far + p.y + s * 0.12, -Math.cos(p.a) * r);
      puffMesh.setMatrixAt(i, puffM);
      puffAlpha.array[i] = 0.45 + 0.5 * k;
    }
    puffMesh.instanceMatrix.needsUpdate = true;
    puffAlpha.needsUpdate = true;
  }
  updatePuffs(0, 0);

  /* ---------- 建築 ---------- */
  const bldgLabels = [];
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x7d7566, transparent: true, opacity: 0.5 });
  // 每棟牆面、屋頂顏色略有不同，避免整片同一種灰
  const WALLS = [0xf4efe6, 0xefe6d6, 0xe9ede5, 0xf2e8db, 0xebeae4];
  const ROOFS = [0xb7a38b, 0xa6b19e, 0xc2a98f, 0x9daeb1, 0xb6ab9a];
  // 窗戶：每層一排，全部合成一個網格（一次繪製）
  const winPos = [];
  const FLOOR = 3.6;
  function addWindows(poly, base, h) {
    let area = 0;
    poly.forEach(([x1, z1], i) => { const [x2, z2] = poly[(i + 1) % poly.length]; area += x1 * z2 - x2 * z1; });
    const sgn = Math.sign(area) || 1;
    const floors = Math.max(1, Math.floor((h - 0.6) / FLOOR));
    poly.forEach(([x1, z1], i) => {
      const [x2, z2] = poly[(i + 1) % poly.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 3) return;
      const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
      const nx = uz * sgn * 0.08, nz = -ux * sgn * 0.08; // 往牆外推一點點
      const n = Math.max(1, Math.floor((len - 1.2) / 3));  // 每扇窗 + 間隔約 3 公尺
      const step = (len - 1.2) / n, w = Math.min(2.1, step * 0.7);
      for (let f = 0; f < floors; f++) {
        const y0 = base + f * FLOOR + 1.1, y1 = y0 + 1.5;
        for (let k = 0; k < n; k++) {
          const c = 0.6 + step * (k + 0.5);
          const ax = x1 + ux * (c - w / 2) + nx, az = z1 + uz * (c - w / 2) + nz;
          const bx = x1 + ux * (c + w / 2) + nx, bz = z1 + uz * (c + w / 2) + nz;
          // 穿堂開口那一段一樓不畫窗（兩端都要檢查，窗戶才不會一半浮在空中）
          if (f === 0 && (T.inPassage(ax - nx * 20, az - nz * 20) || T.inPassage(bx - nx * 20, bz - nz * 20) || T.inPassage(ax, az) || T.inPassage(bx, bz))) continue;
          winPos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
        }
      }
    });
  }
  // 一塊從 y0 到 y1 的擠出體（含描邊）
  function block(poly, y0, y1, color) {
    if (y1 - y0 < 0.05 || poly.length < 3) return;
    const g = new THREE.ExtrudeGeometry(shapeOf(poly), { depth: y1 - y0, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    add(scene, g, color, 0, y0, 0);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edgeMat);
    edges.position.y = y0;
    scene.add(edges);
  }
  // 多邊形只留下 nx*x + nz*z >= c 的那一半（穿堂把一樓切成兩塊用）
  function clipHalf(poly, nx, nz, c) {
    const ring = openRing(poly), out = [];
    ring.forEach((P, i) => {
      const Q = ring[(i + 1) % ring.length];
      const dp = nx * P[0] + nz * P[1] - c, dq = nx * Q[0] + nz * Q[1] - c;
      if (dp >= 0) out.push(P);
      if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
    });
    return out;
  }
  const PLINTH = 0xb3ad9f; // 坡下那一側露出來的地基：石牆色
  C.buildings.forEach((b, i) => {
    const sty = BLDG_STYLE[b.name] || {};
    const wall = sty.wall ?? (b.kind === "dormitory" ? 0xf1e2cf : WALLS[i % WALLS.length]);
    // 地基：從腳下最低的地面蓋到一樓地面（山坡上的房子，坡下那一側會露出一截）
    const base = T.baseOf(b.poly) - 0.3;
    const pas = T.passages.find((p) => p.bldg === b.name);
    // 有穿堂的一定要蓋（地基頂面＝穿堂地板，略高於草地，才不會跟地形閃爍）
    if (pas || b.floor - base > 0.4) block(b.poly, base, b.floor + 0.04, PLINTH);
    if (pas) {
      // 穿堂：一樓切掉一條通道（左右兩塊），二樓以上整棟蓋在通道上面
      const nx = -pas.uz, nz = pas.ux, c0 = nx * pas.a[0] + nz * pas.a[1];
      block(clipHalf(b.poly, nx, nz, c0 + pas.w / 2), b.floor, b.floor + FLOOR, wall);
      block(clipHalf(b.poly, -nx, -nz, -(c0 - pas.w / 2)), b.floor, b.floor + FLOOR, wall);
      block(b.poly, b.floor + FLOOR, b.top, wall);
    } else block(b.poly, b.floor, b.top, wall);
    const roof = new THREE.ShapeGeometry(shapeOf(b.poly));
    roof.rotateX(-Math.PI / 2);
    add(scene, roof, sty.roof ?? (b.kind === "dormitory" ? 0xc49a7a : ROOFS[i % ROOFS.length]), 0, b.top + 0.05, 0, false);
    // 窗戶全部合成一個網格，很省；每種畫質都畫（12/11 使用者：Safari 看不到窗）
    if (sty.windows !== false) addWindows(b.poly, b.floor, b.top - b.floor);
    if (sty.label === false) return;
    const el = document.createElement("div");
    el.className = "bldg";
    el.textContent = b.name;
    const lab = new CSS2DObject(el);
    lab.position.set(b.c[0], b.top + 2, b.c[1]);
    scene.add(lab);
    bldgLabels.push(el);
  });

  /* ---------- 樓梯：一階一階疊起來（每階約 15 公分高），全部合成一個網格 ---------- */
  if (T.stairs.length) {
    const sg = newBuf();
    // 行政大樓前大階梯是彩虹馬賽克：每階的立面換一個顏色
    const RAINBOW = [0xe63946, 0xf4a261, 0xf6d55c, 0x6cc070, 0x3fa7d6, 0x7b6cd9];
    T.stairs.forEach((s) => {
      const rise = s.hb - s.ha, n = Math.max(2, Math.round(Math.abs(rise) / 0.15));
      const nx = -s.uz * (s.w / 2), nz = s.ux * (s.w / 2), bottom = Math.min(s.ha, s.hb) - 0.6;
      for (let k = 0; k < n; k++) {
        const t0 = (s.L * k) / n, t1 = (s.L * (k + 1)) / n;
        const ax = s.a[0] + s.ux * t0, az = s.a[1] + s.uz * t0, bx2 = s.a[0] + s.ux * t1, bz2 = s.a[1] + s.uz * t1;
        const top = s.ha + (rise * (k + 1)) / n;
        // 樓梯往高處那一端多鋪一點點，避免最上面一階跟地面之間有縫
        const side = s.rainbow ? RAINBOW[k % RAINBOW.length] : 0xd3cdc1;
        prism(sg, [[ax + nx, az + nz], [bx2 + nx, bz2 + nz], [bx2 - nx, bz2 - nz], [ax - nx, az - nz]], bottom, top, side, 0xe4dfd4, k % 2 ? 0.015 : 0);
      }
      // 雙樓梯中間的矮牆：跟著樓梯斜上去，高出階面 0.9 公尺
      if (s.mid) {
        const [[mx0, mz0], [mx1, mz1]] = s.mid, m = 12, w = 0.22;
        const L = Math.hypot(mx1 - mx0, mz1 - mz0), ux = (mx1 - mx0) / L, uz = (mz1 - mz0) / L;
        for (let k = 0; k < m; k++) {
          const t0 = k / m, t1 = (k + 1) / m;
          const ax = mx0 + (mx1 - mx0) * t0, az = mz0 + (mz1 - mz0) * t0, bx2 = mx0 + (mx1 - mx0) * t1, bz2 = mz0 + (mz1 - mz0) * t1;
          const top = s.ha + rise * t1 + 0.9;
          prism(sg, [[ax - uz * w, az + ux * w], [bx2 - uz * w, bz2 + ux * w], [bx2 + uz * w, bz2 - ux * w], [ax + uz * w, az - ux * w]], s.ha - 0.6, top, 0xc9c1b2, 0xdcd5c8);
        }
      }
    });
    const stairMesh = bufMesh(sg, { rough: 0.9 });
    stairMesh.castShadow = stairMesh.receiveShadow = !!Q.shadow;
  }
  // 建築特色第一批（landmarks.js）：中正堂、司令台、行政大樓雕塑、復興大樓、圖書館、藝術大樓、校門、東門
  addLandmarks({ scene, C, T, gh, quality });
  if (winPos.length) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(winPos, 3));
    wg.computeVertexNormals();
    scene.add(new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x6f8e9b, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide })));
  }

  /* ---------- 樹冠不要穿進建築：算樹到最近牆面的距離，太近就把模型縮小 ---------- */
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
  // 點 (x, y, z) 是否在某棟建築裡面（多留 0.6 公尺，鏡頭不要貼著牆）
  // 也算「鑽進山坡裡」：鏡頭低於地面就當成被擋住
  function inBuilding(x, y, z) {
    if (y < T.gridH(x, z) + 0.6) return true;
    for (const b of C.buildings) {
      if (y > b.top + 0.6) continue;
      if (!insidePoly(x, z, b.poly)) continue;
      if (y > b.floor && y < b.floor + FLOOR - 0.3 && T.inPassage(x, z)) continue; // 穿堂裡面是空的
      return true;
    }
    return false;
  }
  // 回傳 0.4～1 的縮放：crownR 是模型原本的樹冠半徑（公尺）
  const fitScale = (x, z, crownR) => Math.max(0.4, Math.min(1, (wallDistance(x, z) + 0.3) / crownR));

  /* ---------- 一般樹（InstancedMesh）---------- */
  const featuredIds = new Set(featured.map((f) => f.id));
  const others = trees.filter((t) => !featuredIds.has(t.id));
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3, 5).translate(0, 1.5, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.1, 0).translate(0, 4.4, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a5a3a, flatShading: true }), others.length);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 }), others.length);
  const tmp = new THREE.Object3D(), col = new THREE.Color();
  const baseColors = [];
  others.forEach((t, i) => {
    const palm = /椰|海棗|旅人蕉/.test(t.sp), conifer = /柏|松|杉/.test(t.sp), pink = /櫻|茶梅|桃/.test(t.sp);
    let s = 0.8 + rand() * 0.5;
    s *= fitScale(t.x, t.z, 2.1 * s * (conifer ? 0.6 : 1));
    tmp.position.set(t.x, gh(t.x, t.z), t.z);
    tmp.rotation.set(0, rand() * Math.PI, 0);
    tmp.scale.set(conifer ? s * 0.6 : s, conifer ? s * 1.5 : palm ? s * 1.6 : s, conifer ? s * 0.6 : s);
    tmp.updateMatrix();
    trunks.setMatrixAt(i, tmp.matrix);
    crowns.setMatrixAt(i, tmp.matrix);
    col.set(pink ? 0xd98aa0 : conifer ? 0x3f7a55 : palm ? 0x9bbd5a : 0x5f9a52).offsetHSL(0, 0, (rand() - 0.5) * 0.08);
    baseColors.push(col.clone());
    crowns.setColorAt(i, col);
  });
  [trunks, crowns].forEach((m) => { m.castShadow = m.receiveShadow = !!Q.shadow; scene.add(m); });

  // 近看時，擋在鏡頭和小人中間的樹冠先藏起來（只藏樹冠，樹幹留著）
  const crownMats = others.map((_, i) => { const m4 = new THREE.Matrix4(); crowns.getMatrixAt(i, m4); return m4; });
  const crownHidden = new Uint8Array(others.length);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function clearView(ax, az, bx, bz, near) {
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    let changed = false;
    for (let i = 0; i < others.length; i++) {
      let hide = 0;
      if (near) {
        const t = others[i];
        const u = Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.z - az) * dz) / L));
        // u < 0.95：小人身後的樹不用藏
        if (u < 0.95 && Math.hypot(t.x - ax - dx * u, t.z - az - dz * u) < 3.2) hide = 1;
      }
      if (hide !== crownHidden[i]) {
        crownHidden[i] = hide;
        crowns.setMatrixAt(i, hide ? ZERO : crownMats[i]);
        changed = true;
      }
    }
    if (changed) crowns.instanceMatrix.needsUpdate = true;
  }

  // 已解鎖的一般樹：頭上一片小葉子標記
  const leafGeo = new THREE.OctahedronGeometry(0.9, 0).scale(1, 0.45, 1);
  const leafMarks = new THREE.InstancedMesh(leafGeo, new THREE.MeshBasicMaterial({ color: 0x3fbf6a }), others.length);
  leafMarks.count = 0;
  scene.add(leafMarks);

  /* ---------- 主角樹 ---------- */
  const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
  function trunk(g, h, r, color = 0x7a5a3a) { add(g, new THREE.CylinderGeometry(r * 0.7, r, h, 6), color, 0, h / 2, 0); }
  function blob(g, r, x, y, z, color, sx = 1, sy = 1, sz = 1) { add(g, ico(r), color, x, y, z).scale.set(sx, sy, sz); }
  function dots(g, n, cy, r, colors, sy = 1, upper = false) {
    for (let i = 0; i < n; i++) {
      const u = rand() * Math.PI * 2, v = upper ? rand() * 0.5 : rand() * 0.85;
      const x = Math.cos(u) * Math.sin(v * Math.PI) * r, z = Math.sin(u) * Math.sin(v * Math.PI) * r, y = Math.cos(v * Math.PI) * r * sy;
      add(g, ico(0.38), colors[i % colors.length], x, cy + y, z, false);
    }
  }
  const BUILD = {
    round(g, f) {
      trunk(g, 4.5, 0.5);
      blob(g, 4, 0, 7.6, 0, f.leaf);
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; blob(g, 2.8, Math.cos(a) * 2.6, 6.4, Math.sin(a) * 2.6, f.leaf); }
      if (f.dots) dots(g, quality < 2 ? 30 : 12, 7.4, 4.1, f.dots);
    },
    banyan(g, f) {
      trunk(g, 4.2, 0.9, 0x8a6a4a);
      blob(g, 5, 0, 7.2, 0, f.leaf, 1.4, 0.65, 1.4);
      for (let i = 0; i < 5; i++) { const a = i * 1.26; blob(g, 3, Math.cos(a) * 4.5, 6.6, Math.sin(a) * 4.5, f.leaf, 1, 0.7, 1); }
      for (let i = 0; i < 10; i++) {
        const a = rand() * Math.PI * 2, r = 2 + rand() * 3.5, h = 3 + rand() * 3;
        add(g, new THREE.CylinderGeometry(0.06, 0.1, h, 4), 0x9a7a58, Math.cos(a) * r, 6.2 - h / 2, Math.sin(a) * r);
      }
    },
    umbrella(g, f) {
      trunk(g, 5, 0.55);
      for (const a of [0.6, 2.6, 4.4]) {
        const b = add(g, new THREE.CylinderGeometry(0.18, 0.28, 4, 5), 0x7a5a3a, Math.cos(a) * 1.3, 6, Math.sin(a) * 1.3);
        b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
      }
      blob(g, 5, 0, 8, 0, f.leaf, 1.5, 0.42, 1.5);
      if (f.dots) dots(g, quality < 2 ? 46 : 16, 8, 6.6, f.dots, 0.32, true);
    },
    kapok(g, f) {
      add(g, new THREE.CylinderGeometry(0.3, 0.65, 13, 6), 0x8b7a68, 0, 6.5, 0);
      [[5.5, 3.2], [8.5, 2.5], [11.3, 1.7]].forEach(([y, len], k) => {
        for (let i = 0; i < 4; i++) {
          const a = i * 1.57 + k * 0.6;
          const br = add(g, new THREE.CylinderGeometry(0.1, 0.16, len, 5), 0x8b7a68, Math.cos(a) * len / 2, y, Math.sin(a) * len / 2);
          br.rotation.set(Math.sin(a) * Math.PI / 2, 0, -Math.cos(a) * Math.PI / 2);
          blob(g, 0.9, Math.cos(a) * len, y + 0.4, Math.sin(a) * len, f.leaf, 1, 0.6, 1);
          for (let j = 0; j < 3; j++) add(g, ico(0.42), f.dots[0], Math.cos(a) * (len - j * 0.7), y + 0.6, Math.sin(a) * (len - j * 0.7), false);
        }
      });
      blob(g, 1.1, 0, 13.4, 0, f.leaf);
    },
    bottle(g, f) {
      const prof = [[0, 0], [0.9, 0], [1.35, 1.6], [1.4, 3], [1.0, 4.8], [0.55, 6.5], [0.45, 8.2]].map(([r, y]) => new THREE.Vector2(r, y));
      add(g, new THREE.LatheGeometry(prof, 8), 0x7f9e5e);
      for (let i = 0; i < 14; i++) {
        const a = rand() * Math.PI * 2, y = 0.8 + rand() * 4, r = 1.25 - Math.abs(y - 2.4) * 0.12;
        const sp = add(g, new THREE.ConeGeometry(0.08, 0.35, 4), 0x5a6e44, Math.cos(a) * r, y, Math.sin(a) * r, false);
        sp.rotation.set(Math.sin(a) * Math.PI / 2, 0, -Math.cos(a) * Math.PI / 2);
      }
      blob(g, 3.6, 0, 10, 0, f.leaf, 1.2, 0.8, 1.2);
      if (f.dots) dots(g, quality < 2 ? 40 : 14, 10, 4.2, f.dots, 0.8);
    },
    weeping(g, f) {
      trunk(g, 4.5, 0.45, 0x6e5a45);
      blob(g, 2.6, 0, 7.2, 0, f.leaf);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, r = 2.3 + (i % 2) * 0.6;
        const c = add(g, new THREE.ConeGeometry(0.9, 4.2, 5), f.leaf, Math.cos(a) * r, 5.4, Math.sin(a) * r);
        c.rotation.x = Math.PI;
      }
    },
    blossom(g, f) {
      trunk(g, 3.2, 0.35, 0x6b4a3a);
      blob(g, 2.7, 0, 5.4, 0, f.leaf);
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.8; blob(g, 1.8, Math.cos(a) * 2, 4.8, Math.sin(a) * 2, f.leaf); }
    },
  };

  const featuredViews = new Map();
  // 主角樹暫時不在地圖上標出來（2026-12-05 使用者決定）：不顯示名牌與地上的光圈，樹模型照樣有、點了照樣能看資料。
  // 之後要恢復，把這裡改成 true 即可。
  const SHOW_FEATURED = false;
  const pickables = [crowns, trunks];
  const ringGeo = new THREE.RingGeometry(5.2, 6.4, 36).rotateX(-Math.PI / 2);
  featured.forEach((f) => {
    const g = new THREE.Group();
    (BUILD[f.model] || BUILD.round)(g, f);
    let s = 1.45 * (f.size || 1);
    const r0 = new THREE.Box3().setFromObject(g).getSize(new V3());
    s *= fitScale(f.x, f.z, (Math.max(r0.x, r0.z) / 2) * s);
    g.scale.setScalar(s);
    g.position.set(f.x, gh(f.x, f.z), f.z);
    g.rotation.y = rand() * Math.PI;
    g.traverse((o) => { if (o.isMesh) { o.userData.tid = f.id; pickables.push(o); } });
    scene.add(g);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.position.set(f.x, gh(f.x, f.z) + 0.5, f.z);
    ring.visible = SHOW_FEATURED;
    scene.add(ring);
    const box = new THREE.Box3().setFromObject(g);
    const el = document.createElement("button");
    el.type = "button";
    el.className = "pin";
    // 標記不放編號：圓形小圖示（未解鎖是葉子、解鎖後變勾勾）＋樹名；拉遠時只剩圖示
    el.innerHTML = `<span class="mk" aria-hidden="true"><svg class="leaf" viewBox="0 0 16 16"><path d="M13.5 2.5C7 2.5 3 5.5 3 10.2c0 1.2.4 2.2 1 3l-1.5 1.3.8.8L4.8 14c.8.6 1.9 1 3 1 4.7 0 7.2-4.4 5.7-12.5zM6 12.3c1.5-2.4 3.4-4.3 5.6-5.8-1.7 2-3.4 3.9-5 6.3z"/></svg><svg class="ok" viewBox="0 0 16 16"><path d="M6.4 11.6 3 8.2l1.2-1.2 2.2 2.2 5.4-5.4L13 5z"/></svg></span><span class="nm">${esc(f.sp.split("/")[0])}</span>`;
    el.setAttribute("aria-label", `主角樹 ${f.sp.split("/")[0]}`);
    el.addEventListener("click", (e) => { e.stopPropagation(); onTapTree?.(f.id); });
    const pin = new CSS2DObject(el);
    pin.position.set(f.x, box.max.y + 3, f.z);
    if (SHOW_FEATURED) scene.add(pin);
    featuredViews.set(f.id, { group: g, ring, pin: el, pinObj: pin, name: f.sp.split("/")[0], baseScale: s, k: 0 });
  });

  /* ---------- 小人（和角色頁共用 buildAvatar）---------- */
  const A = buildAvatar(!!Q.shadow);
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
  const youEl = document.createElement("div");
  youEl.className = "you";
  youEl.textContent = "你";
  const youTag = new CSS2DObject(youEl);
  scene.add(youTag);

  const setAvatar = (cfg) => A.set(cfg);

  const me = { x: 0, z: 0, y: 0, heading: 0, path: null, onArrive: null, walkT: 0 };
  function placeAvatar() {
    const y = gh(me.x, me.z);
    me.y = y;
    avatar.position.set(me.x, y, me.z);
    marker.position.set(me.x, y + 0.12, me.z);
    // 「你」標籤：近看時在頭頂上方，遠看時抬高一點，避免被樹冠擋住
    youTag.position.set(me.x, y + 2.3 + Math.max(0, cam.d - 40) * 0.03, me.z);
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
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
    // 霧跟著鏡頭遠近走：校園保持清楚，外圍街廓慢慢淡掉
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
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit) {
      if (hit.object === crowns || hit.object === trunks) return onTapTree?.(others[hit.instanceId].id);
      if (hit.object.userData.tid) return onTapTree?.(hit.object.userData.tid);
    }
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
      const t = others[i];
      tmp.position.set(t.x, gh(t.x, t.z) + 8.2, t.z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix();
      leafMarks.setMatrixAt(n++, tmp.matrix);
    });
    leafMarks.count = n;
    leafMarks.instanceMatrix.needsUpdate = true;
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
  }
  function featuredPos(id) { const v = featuredViews.get(id); return v ? { x: v.group.position.x, z: v.group.position.z } : null; }
  let selectedId = null;
  function select(id) {
    selectedId = id;
    featuredViews.forEach((v, fid) => v.pin.classList.toggle("active", fid === id));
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
    sunny:    [0x3f97de, 0xe2edf2, 0.00, 0.00, 1.80, 1.15, 0xffffff, 0xffffff, 1.00, 0],
    cloudy:   [0x5c9bd0, 0xdfe7eb, 0.45, 0.10, 1.25, 1.18, 0xf4f7fa, 0xeef1f3, 0.92, 0],
    overcast: [0x97a4ae, 0xd2d8dc, 1.00, 0.35, 0.55, 1.30, 0xe6eaee, 0xc9cfd4, 0.78, 0],
    rain:     [0x7d8a95, 0xbec6cc, 1.00, 0.60, 0.38, 1.22, 0xd8dee3, 0xaeb6bd, 0.62, 1],
    storm:    [0x5a6570, 0xa3acb4, 1.00, 0.85, 0.25, 1.08, 0xc8cfd6, 0x8f99a2, 0.52, 1.5],
  };
  const wxState = (k) => {
    const p = WX[k] || WX.sunny;
    return { top: new THREE.Color(p[0]), hor: new THREE.Color(p[1]), cover: p[2], gray: p[3], sun: p[4], hemi: p[5], hemiSky: new THREE.Color(p[6]), ridge: new THREE.Color(p[7]), fog: p[8], rain: p[9] };
  };
  const wxNow = wxState("sunny");
  let wxGoal = null, wxKind = "sunny";
  function setFog() {
    scene.fog.near = cam.d + 140 * wxFog;
    scene.fog.far = cam.d + 900 * wxFog;
  }
  function applyWx() {
    const s = wxNow, u = sky.material.uniforms;
    u.uTop.value.copy(s.top); u.uHorizon.value.copy(s.hor); u.uCover.value = s.cover; u.uGray.value = s.gray;
    scene.fog.color.copy(s.hor); mistColor.copy(s.hor); puffMesh.material.uniforms.uTint.value.copy(s.hor);
    sun.intensity = s.sun; hemi.intensity = s.hemi; hemi.color.copy(s.hemiSky);
    ridges.forEach((m) => m.material.color.copy(s.ridge));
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
      hemi.intensity = wxNow.hemi + f * 1.1;
    }
  }

  let active = true, raf = 0;
  const clock = new THREE.Clock();
  function frame() {
    raf = 0;
    if (!active) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    // 霧和雲：偏好減少動態的使用者，讓它們幾乎靜止
    const tw = reduced ? 0 : t;
    timeU.value = tw;
    if (!reduced) updatePuffs(tw, dt);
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
      v.k += ((on ? 1 : 0) - v.k) * Math.min(1, dt * 8);
      v.group.scale.setScalar(v.baseScale * (1 + v.k * 0.1));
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
    labelRenderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function setActive(on) {
    active = on;
    labelRenderer.domElement.style.display = on ? "" : "none";
    if (on && !raf) { clock.getDelta(); resize(); raf = requestAnimationFrame(frame); }
  }

  /* ---------- 對外 ---------- */
  cam.d = homeDistance();
  applyCam();
  renderer.compile(scene, camera);
  raf = requestAnimationFrame(frame);

  return {
    renderer,
    get me() { return { x: me.x, z: me.z }; },
    setAvatar, setUnlocked, setDaily, featuredPos, select, walk, stop, teleport, focus, setActive, setWeather,
    get weather() { return wxKind; },
    place(x, z) { me.x = x; me.z = z; placeAvatar(); },
    // 看全校、指北針、回到小人：角度都回到自動
    home() { cam.tilt = null; focus(0, 10, homeDistance(), false, 0); },
    northUp() {
      // 以畫面中心為準轉回正北、角度回到自動，不改位置與遠近
      cam.tilt = null;
      const g = cam.goal;
      focus(g ? g.tx : cam.tx, g ? g.tz : cam.tz, g ? g.d : cam.d, reduced, 0);
    },
    get yaw() { return cam.yaw; },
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
