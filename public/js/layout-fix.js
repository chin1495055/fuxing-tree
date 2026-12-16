// 校園配置修正（2026-12-11）：OSM 資料跟實際不一樣的地方，在這裡改，不動 campus-data.js（那是資料管線產生的）。
// 依據：使用者在手機截圖上的標註、115 學年度鳥瞰圖、空拍正射圖、空拍影片。座標：公尺，x 東、z 南。

// 行政大樓往西移，貼齊空拍圖上的實際屋頂（12/11 使用者：照空拍圖的位置），中正堂門口空出廣場
import { SIDE, hkAt, fxAt } from "./terrain.js";

export const ADMIN_SHIFT = [-5.8, 0];

// 司令台：操場北端跑道邊的一層白色小平台（中正堂在它後面高一層的坡上）
// 12/16 對空照圖：往大紅樓梯那邊移約 9 m、加長到 19 m（原本整座躲在中正堂後面）
const STAGE = { c: [17.63, 6.81], u: [0.84, 0.54], len: 19, depth: 7 };

export function applyLayoutFixes(C) {
  const admin = C.buildings.find((b) => b.name === "行政大樓");
  if (admin) admin.poly = admin.poly.map(([x, z]) => [x + ADMIN_SHIFT[0], z + ADMIN_SHIFT[1]]);

  // 12/12 使用者：圖書館和復興大樓之間有桌椅的走道加寬一點：圖書館背面往前收 1 m
  const lib = C.buildings.find((b) => b.name === "圖書館");
  if (lib) lib.poly = lib.poly.map(([x, z]) => (Math.abs(x + 8.4) < 0.1 && Math.abs(z + 77.5) < 0.1) || (Math.abs(x - 24.1) < 0.1 && Math.abs(z + 60.7) < 0.1) ? [+(x - 0.459).toFixed(2), +(z + 0.888).toFixed(2)] : [x, z]);

  // 12/12 使用者：敬業樓和復興大樓在東端是連在一起的（OSM 中間空了約 6 m）：敬業樓往南補一段接到復興大樓北牆
  const jy = C.buildings.find((b) => b.name === "敬業樓");
  if (jy) { const i = jy.poly.findIndex(([x, z]) => Math.abs(x - 103.6) < 0.1 && Math.abs(z + 47.1) < 0.1); if (i >= 0) jy.poly.splice(i + 1, 0, [103.3, -40.6], [96.1, -44.2]); }
  // 12/16 照片：敬業樓和男生宿舍之間要放得下石板坡道、藍色樓梯和花台（OSM 最窄只有 2.5 m）：敬業樓西端往內收 5.5 m
  if (jy) jy.poly = jy.poly.map(([x, z]) => [[63.9, -94.5], [61.5, -88.8], [58.8, -84.1]].some(([a, b]) => Math.abs(x - a) < 0.1 && Math.abs(z - b) < 0.1) ? [+(x + 4.86).toFixed(2), +(z + 2.57).toFixed(2)] : [x, z]);

  // 12/14 影片：中正堂南角跟莊敬樓北端之間有一條小路通到藝術大樓前，莊敬樓北端往南收 1.4 m 讓出路
  const zj = C.buildings.find((b) => b.name === "莊敬樓");
  if (zj) zj.poly = zj.poly.map(([x, z]) => (Math.abs(x - 47.1) < 0.1 && Math.abs(z - 18.3) < 0.1) || (Math.abs(x - 52.3) < 0.1 && Math.abs(z - 20.7) < 0.1) ? [+(x - 0.58).toFixed(2), +(z + 1.27).toFixed(2)] : [x, z]);

  // 12/14 對空拍圖：篤行樓靠復興坡那一頭多了約 2 m，往回縮（沿長邊往西）
  const dx = C.buildings.find((b) => b.name === "篤行樓");
  if (dx) dx.poly = dx.poly.map(([x, z]) => (Math.abs(x + 33.2) < 0.1 && Math.abs(z - 25.2) < 0.1) || (Math.abs(x + 27.5) < 0.1 && Math.abs(z - 15) < 0.1) ? [+(x - 1.75).toFixed(2), +(z - 0.97).toFixed(2)] : [x, z]);

  // 12/15 使用者：女生宿舍往左（遠離操場）推一點，讓出路和擋土牆，不要壓到跑道
  const gd = C.buildings.find((b) => b.name === "女生宿舍");
  if (gd) gd.poly = gd.poly.map(([x, z]) => [+(x - 2.64).toFixed(2), +(z - 1.43).toFixed(2)]);
  // 西端已經貼近圍牆，不能再整棟推：靠跑道那一端再往內縮 2 m（跑道優先）
  if (gd) gd.poly = gd.poly.map(([x, z]) => (x > -62 ? [+(x - 1.76).toFixed(2), +(z - 0.95).toFixed(2)] : [x, z]));

  // 司令台當成一棟小建築（導航會繞過去、地圖上有名字）；細節在 map-buildings.js
  const { c, u, len, depth } = STAGE, n = [-u[1], u[0]];
  const P = (a, b) => [+(c[0] + u[0] * a + n[0] * b).toFixed(2), +(c[1] + u[1] * a + n[1] * b).toFixed(2)];
  C.buildings.push({
    name: "司令台", kind: "stage", levels: 1,
    poly: [P(-len / 2, -depth / 2), P(len / 2, -depth / 2), P(len / 2, depth / 2), P(-len / 2, depth / 2), P(-len / 2, -depth / 2)],
    front: n, // 朝操場那一面
  });

  // 中正堂門口廣場上不能有路：把穿過廣場的那段拿掉，東門那段、廣場往下到操場西側那段留著
  const roads = [];
  (C.roads || []).forEach(([kind, line]) => {
    const i = line.findIndex(([x, z]) => Math.abs(x - 38.9) < 0.2 && Math.abs(z + 49.8) < 0.2);
    const k = line.findIndex(([x, z]) => Math.abs(x - 9.5) < 0.2 && Math.abs(z + 10.6) < 0.2);
    if (i < 0 || k < 0) { roads.push([kind, line]); return; }
    roads.push([kind, line.slice(0, i + 1)]);
    roads.push([kind, [[12.5, -29], [10.3, -16.1], ...line.slice(k + 1)]]); // 12/14：復興坡從廣場西南角往南下到紅樓梯頂，再往西下坡
  });
  // 12/14 對空拍圖：復興坡在篤行、自強這一段往操場那側移 1.5 m，對齊實際柏油路，路跟大樓之間留人行道
  roads.forEach(([, l]) => { const i = l.findIndex(([x, z]) => Math.abs(x + 43.2) < 0.1 && Math.abs(z - 42.5) < 0.1); if (i > 0 && Math.abs(l[i - 1][0] + 20.5) < 0.1) { l[i] = [-41.95, 43.33]; l.splice(i, 0, [-24.93, 17.91]); } });
  // 12/15：復興坡底原本最後一點往上衝進操場（操場比路高約 2.9 m、中間有擋土牆），拿掉；接下去的柏油路見 terrain.js 的 LOW_ROAD
  roads.forEach(([, l]) => { const q = l[l.length - 1]; if (Math.abs(q[0] + 40.8) < 0.1 && Math.abs(q[1] - 61.8) < 0.1) l.pop(); });
  // 12/15 使用者：自強樓到女生宿舍這段要順、離跑道遠一點——坡底慢慢往西彎
  roads.forEach(([, l]) => { const i = l.findIndex(([x, z]) => Math.abs(x + 44.6) < 0.1 && Math.abs(z - 53.8) < 0.1); if (i > 0) l.splice(i, l.length - i, [-44.2, 49], [-46.3, 53.5], [-47.3, 56.3], [-48, 59]); });
  // 12/16 東側門（照片＋空照圖）：校界改成沿著鐵門、伸縮門、舞者牆走；外面兩條路在門前的柏油空地會合
  const near = (p, x, z) => Math.abs(p[0] - x) < 0.1 && Math.abs(p[1] - z) < 0.1;
  { const B = C.boundary, i = B.findIndex((p) => near(p, 92, -7.1)), k = B.findIndex((p) => near(p, 106.2, -31.7)); if (i >= 0 && k > i) B.splice(i + 1, k - i - 1, SIDE.fence[0], SIDE.AL, SIDE.AR, ...SIDE.wall.slice(0, -1)); }
  roads.forEach(([, l]) => {
    const i = l.findIndex((p) => near(p, 84.2, -11.9)); if (i > 0) l.splice(i - 2, 3, [95, -20.5], hkAt(23.7, 9.1), hkAt(20, 8.8), [79.6, -8.1]);
    const k = l.findIndex((p) => near(p, 90.3, -26.4)); if (k > 0) l.splice(k - 1, 2, [95, -20.5], fxAt(54, 9), fxAt(40, 6.6));
  });
  C.roads = roads;

  // 清冊座標落在中正堂屋裡的 4 棵樹（3 棵小葉南洋杉、1 棵側柏）：移到正門口兩旁（12/11 使用者同意）。
  // 12/16 大門跟著空照圖往操場方向移 9.4 m，門口的樹一起移；507314 在大紅樓梯頂、靠復興坡那側的花臺。
  // 這裡改的是樹的座標本身，所以地圖上的位置、走過去、定位解鎖 5 公尺的判斷都一起跟著移。
  const door = (along, out) => [+(50.9 + 0.514 * along + 0.858 * out).toFixed(1), +(-13.65 - 0.858 * along + 0.514 * out).toFixed(1)];
  const MOVE = { 507300: door(4, -24), 507305: door(5.6, -23.7), /* 12/16 照片：兩棵緊靠在一起，就在門口台階左邊 */ 507309: door(-10.4, -21.6), 507314: [19.9, -21.5] };
  C.trees.forEach((t) => { if (MOVE[t[0]]) [t[4], t[5]] = MOVE[t[0]]; });
  return C;
}
