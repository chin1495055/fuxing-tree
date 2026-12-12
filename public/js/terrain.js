// 校園地形（2026-12-10 第一版）：復興高中蓋在山坡上，西北高、往東南的小南門一路往下。
// 高度單位公尺，以「小南門＝0」為基準；1 層樓約 3.5 公尺、1 階約 15 公分。
// 資料來源：使用者現場確認（12/10 對話）＋照片推估。要調高度，改下面的 PADS／BLDG／STAIRS／DROPS 即可。
//
// 做法：
//   1. 平台（PADS）、建築（BLDG）、樓梯（STAIRS）的格子固定成指定高度。
//   2. 其他格子用「拉普拉斯內插」補起來：像一塊布繃在這些固定點上，平台之間自然變成斜坡。
//      兩塊高度不同的平台靠得很近時，中間就是陡坡＝擋土牆（地圖上畫成石牆色、不能走）。
//   3. 校外：沿著校界外一圈比校內低 DROPS 指定的公尺數（校園四周是擋土牆），再往外慢慢接到 H_FAR。
import { pointInPoly } from "./path.js";

export const FLOOR_H = 3.6;   // 一層樓高（建築、窗戶共用）
const CELL = 2;               // 地形格子 2 公尺
const MARGIN = 60;            // 校界外多做 60 公尺的地形（再外面是平的遠景地面）
const H_FAR = 8;              // 地形最外圈的高度（接遠景地面）
const STEEP = 0.5;            // 坡度超過 0.5（約 27°）而且不是樓梯＝走不過去

/* ---------- 平台：一整塊同高的地面 ---------- */
export const GATE_PAD = [[-19.4, -52.5], [-20.8, -50.1], [-19.9, -49.6], [-29.1, -33.7], [-30, -34.2], [-31.4, -31.8], [-41, -37.8], [-37.6, -47.6], [-33.2, -57.2], [-29.5, -60.5], [-22.5, -55]];
export const STONE_PAD = [[-15, -50.6], [-7.8, -47.2], [-1, -44], [-5.5, -42.2], [-10.4, -33.5], [-15.3, -24.8], [-26, -25.5], [-27, -29.3]];
// 圖書館正面（朝行政大樓廣場那一面）：s＝沿牆往東南走幾公尺、d＝離牆幾公尺
const LIB = { a: [-19.4, -56.4], u: [0.888, 0.459], n: [-0.459, 0.888] };
export const libAt = (s, d) => [+(LIB.a[0] + LIB.u[0] * s + LIB.n[0] * d).toFixed(2), +(LIB.a[1] + LIB.u[1] * s + LIB.n[1] * d).toFixed(2)];
// 12/12 對空拍圖：灰色樓梯在圖書館和行政大樓北角之間的空隙（s 約 20.5），爬上去是圖書館前平台，右轉（往東）接中正堂廣場；
// 平台靠東那段一路鋪到行政大樓後牆，行政大樓廣場只能走樓梯上來
export const LIB_STAIR_S = 12.9;   // 12/12 照片：樓梯在圖書館招牌正下方，右邊還有一段石牆才到行政大樓
export const LIB_TERRACE = [libAt(8, -0.5), libAt(38.5, -0.5), libAt(38.5, 12), libAt(24, 12), libAt(24, 4.5), libAt(8, 4.5)];
// 12/12 照片：敬業樓和男生宿舍之間的通道（s＝從男生宿舍東南角沿東牆往北走、d＝離男生宿舍東牆幾公尺）。
// 靠男生宿舍是石板步道、旁邊柏油路、靠敬業樓一條草地；盡頭上幾階藍色樓梯到後面的棚子
const LANE = { a: [58.6, -90.4], u: [0.5, -0.866], n: [0.866, 0.5] };
export const laneAt = (s, d) => [+(LANE.a[0] + LANE.u[0] * s + LANE.n[0] * d).toFixed(2), +(LANE.a[1] + LANE.u[1] * s + LANE.n[1] * d).toFixed(2)];
export const LANE_END = 21;
const PADS = [
  // 北緣包到司令台旁邊雙樓梯的底
  { name: "操場與球場", h: 10, poly: [[24, -8], [60, 20], [48, 32], [25, 67], [-13, 107], [-21, 104], [-33, 93], [-43, 77], [-43, 64], [-10, 15], [2, 8], [7, 0], [12, -3], [20, -6]] },
  // 12/11：中正堂門口廣場（深色鋪面、畫校徽），位置照空拍圖；行政大樓西移後空出來的地方也算進來。不能有路。
  // 12/12 坡度修正：中正堂廣場＝復興大樓穿堂入口＝圖書館前平台（比校門高約 3.8 m），復興坡在這裡才變平
  { name: "中正堂門口廣場", h: 18.5, poly: [[44.5, -43.5], [49, -40], [40, -24], [27, -15.5], [21, -13.6], [4, -13.2], [9, -31], [12, -40], [13.1, -39.6], [24.1, -60.7], [30.6, -59.4], [40.2, -54.9], [47, -50]] },
  { name: "中正堂門口台階前", h: 18.5, poly: [[21.6, -17.2], [41.6, -50.7], [52.8, -44], [32.7, -10.5]] },
  // 12/12 照片「圖書館與圖書館樓梯」：行政大樓廣場走第一段灰色樓梯上來、右轉就到中正堂廣場（第二段白色樓梯才進圖書館）
  // 行政大樓靠復興坡那一側整片跟廣場同高（廣場比勤學樓高），靠路邊是擋土牆。
  // 12/12 使用者：之前做的「復興坡往行政大樓長樓梯」位置錯了，先拿掉，等照片再做
  { name: "行政大樓西側", h: 17, poly: [[-17.3, -12.6], [-21.4, -13.6], [-24.5, -24.6], [-15.5, -24.8], [-12.3, -20], [2.5, -12.3], [-5.9, -10.9], [-10.9, -9.9], [-13.5, -6.2]] },
  // 行政大樓北角跟圖書館之間的空隙：灰色樓梯底下那塊，跟行政大樓廣場同高
  { name: "行政大樓北角", h: 17, poly: [libAt(18, 4.5), libAt(24, 4.5), libAt(24, 12), libAt(18, 12)] },
  // 鐵樹（復興坡裝置藝術）站在路邊一小塊鋪面上，隔著欄杆往下看操場上的籃球場（中心＝SCULPTURE）
  { name: "鐵樹觀景平台", h: 13.1, poly: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [-16 + 2.6 * Math.cos(i * 0.785), 9.1 + 2.6 * Math.sin(i * 0.785)]) },
  // 12/11 照照片「校門口」「校門與圖書館」：一進校門是柏油地面，往上走彩色大階梯，上面才是石板廣場（白色拱形雕塑、行政大樓門廊、圖書館台階）
  { name: "校門口柏油地面", h: 14.9, poly: GATE_PAD },
  { name: "校門石板廣場", h: 17, poly: STONE_PAD },
  // 大階梯上下兩端各留一條平地，階梯才會跟地面接平
  { name: "大階梯底", h: 14.9, poly: [[-20.9, -51.1], [-30.9, -33.8], [-34.4, -35.8], [-24.4, -53.1]] },
  { name: "大階梯頂", h: 17, poly: [[-12.6, -46.3], [-22.6, -29], [-26.5, -31.2], [-16.5, -48.6]] },
  // 圖書館前平台放在校門石板廣場後面，石板廣場才不會蓋掉平台（樓梯往西移後兩塊重疊）
  { name: "圖書館前平台", h: 18.5, poly: LIB_TERRACE },
  // 12/12 照片「穿堂到敬業樓」：穿堂北口跟復興大樓一樓同高，出去要再爬一段樓梯才到中庭
  { name: "行政大樓門廊", h: 18, poly: [[-14.66, -26.28], [-8.74, -36.72], [-10.65, -37.8], [-16.57, -27.36]] },
  { name: "穿堂北口", h: 20.1, poly: [[38.2, -66.5], [45.6, -63.2], [46.9, -71.3], [39.5, -74.4]] },
  { name: "敬業樓男宿通道", h: 22.2, poly: [laneAt(-2, -0.5), laneAt(LANE_END, -0.5), laneAt(LANE_END, 11), laneAt(-2, 11)] },
  { name: "男宿後方棚子", h: 23.5, poly: [laneAt(LANE_END + 2.3, -0.5), laneAt(LANE_END + 9, -0.5), laneAt(LANE_END + 9, 11), laneAt(LANE_END + 2.3, 11)] },
  { name: "小南門", h: 0, poly: [[22, 122], [36, 122], [35, 128], [24, 128]] },
];
const PARK_H = 22.2;          // 復興大樓與敬業樓之間的中庭草坪（C.areas 的 park），比復興大樓一樓高 13 階（12/12 跟著穿堂南口 10 階一起抬高 1.7）

/* ---------- 建築：floor＝一樓入口的地面高度；levels＝樓層數；top＝直接指定屋頂高度 ---------- */
const BLDG = {
  復興大樓: { floor: 20.1, levels: 4 },     // 12/12 使用者：從中正堂廣場（18.5）上約 10 階進穿堂
  實踐樓: { floor: 22.2, top: 38.2 },
  敬業樓: { floor: 22.2, levels: 4 },
  樂群樓: { floor: 22.2, levels: 4 },
  男生宿舍: { floor: 22.2, levels: 4 },
  圖書館: { floor: 19.8, levels: 3 },      // 12/12：圖書館前平台（18.5）再上第二段白色樓梯才進館內（約 +1.3）
  行政大樓: { floor: 18, levels: 3 },     // 12/12 照片：門口 6 階、約跟雨遮同寬（石板廣場 17）
  中正堂: { floor: 10, top: 25.5, topRef: 18.5 },    // 南端一樓接操場，正門在西北側中正堂廣場那一層（12/12 廣場抬高 1.5，屋頂跟著抬，正面比例不變）
  司令台: { floor: 10, top: 14.2 },    // 操場北端跑道邊（layout-fix.js 加進來的）
  勤學樓: { floor: 14.9, levels: 3 },   // 12/12 使用者：校門口和勤學樓一樣高
  篤行樓: { floor: 12.5, levels: 4 },   // 入口比復興坡高 5～6 階，上坡那頭跟路差不多平
  自強樓: { floor: 10, levels: 4 },
  女生宿舍: { floor: 6.5, levels: 4 },
  莊敬樓: { floor: 10, levels: 3 },
  科學館: { floor: 6.5, levels: 5 },    // 比操場低一層
  藝術大樓: { floor: 8, levels: 7 },
};

/* ---------- 樓梯：a＝低的那一端、b＝高的那一端（中心線），w＝寬度 ---------- */
const STAIRS = [
  // 12/11 使用者：往校門移、依照片。從校門柏油地面走上石板廣場（rainbow＝彩色馬賽克），在白色拱形雕塑下方
  { name: "校門大階梯", a: [-26.3, -42.7], b: [-21.2, -39.75], ha: 14.9, hb: 17, w: 15, rainbow: true, n: 13, land: { k: 7, len: 1.3 } },
  // 12/11 司令台左端一路直上到中正堂門口廣場：兩道並排、中間隔矮牆（空拍影片）
  // 12/12 使用者照片（從操場往上拍）：一整道約 5 m 寬的磚紅色樓梯，中間一道淺藍色扶手分成左右兩半，階面有淺藍雲朵
  { name: "司令台旁長樓梯", a: [9.8, -0.5], b: [21.7, -16.6], ha: 10, hb: 18.5, w: 5.2, n: 60, lands: [{ k: 20, len: 1.2 }, { k: 40, len: 1.2 }], brick: true, clouds: true, railMid: 0x7cc3d6, brickWall: true,
    // 12/12 使用者：樓梯上的樹約 7 棵平均排在中正堂那一側（右手邊），其他在復興坡那一側
    treesR: ["507798", "507828", "507836", "507846", "507853", "507866", "507872"] },
  // 12/12 照片「圖書館與圖書館樓梯」＋空拍圖：第一段灰色樓梯（約 10 階、兩側石牆）在圖書館與行政大樓北角之間，上到圖書館前平台
  { name: "圖書館灰色樓梯", a: libAt(LIB_STAIR_S, 8), b: libAt(LIB_STAIR_S, 4.5), ha: 17, hb: 18.5, w: 4, n: 10 },
  // 第二段白色樓梯進圖書館（正對灰色樓梯）
  { name: "圖書館入口", a: libAt(LIB_STAIR_S, 3.1), b: libAt(LIB_STAIR_S, 0.3), ha: 18.5, hb: 19.8, w: 3.2, n: 8 },
  // 12/12 照片「穿堂到敬業樓」：7 階＋平台＋6 階，爬上中庭草坪
  { name: "穿堂北口往中庭", a: [42.7, -72.1], b: [44.5, -76.3], ha: 20.1, hb: 22.2, w: 7, n: 13, land: { k: 7, len: 1 } },
  // 12/12 使用者照片：從中正堂廣場上約 10 階進復興大樓穿堂（右側一道扶手、階面淺藍雲朵）
  { name: "復興大樓穿堂南口", a: [34.99, -53.54], b: [36.2, -56.5], ha: 18.5, hb: 20.1, w: 9, n: 10, clouds: true, railR: true },
  { name: "敬業樓男宿通道藍色樓梯", a: laneAt(LANE_END, 3), b: laneAt(LANE_END + 2.3, 3), ha: 22.2, hb: 23.5, w: 6, n: 8, blue: true },
  { name: "行政大樓門口", a: [-15.18, -33.47], b: [-13.61, -32.58], ha: 17, hb: 18, w: 12, n: 6, noRail: true },
  // 12/12 照片「圖書館側面」：靠行政大樓那一側的側門
  { name: "圖書館側門", a: [19.5, -44.2], b: [16.8, -45.6], ha: 18.5, hb: 19.8, w: 2.6 },
];

/* ---------- 坡道：沿折線一路升降的柏油路（[x, z, 高度]，w＝寬度）---------- */
// 12/12 使用者照片與說明：復興坡從停車場轉角（最低）往上，依序經過女生宿舍、自強樓、篤行樓（最陡）、勤學樓，
// 一路上到中正堂門口廣場才變平。各棟都在整平的台地上，用石砌擋土牆和幾階樓梯接到坡道。
const RAMPS = [
  { name: "復興坡", w: 6, pts: [[11, -14, 18.5], [10, -11, 18.2], [-10, -6, 15.2], [-20, 9, 12.8], [-43, 43, 8], [-45, 54, 6.6], [-45, 59, 6]] },
];

/* ---------- 穿堂：一樓挖空、可以走過去（a→b 橫穿整棟，w＝寬度）---------- */
const PASSAGES = [
  { bldg: "復興大樓", a: [36, -56], b: [43.5, -74], w: 7 },
];

/* ---------- 繞過去的東西（水塔、雕塑…）：[x, z, 半徑] ---------- */
export const WATER_TOWER = [34.5, -92];   // 實踐樓、復興大樓、男生宿舍的夾角（12/12 使用者指定）
export const SCULPTURE = [-16, 9.1];      // 復興坡裝置藝術：靠操場那一側、路邊樹列的空隙裡（12/12 使用者：鐵樹那裡留空，不要有樹）
export const GUARD = [-27.2, -55.2];      // 校門警衛亭
const SOLID = [[...WATER_TOWER, 2.6], [...SCULPTURE, 0.9], [...GUARD, 1.8]];

/** 樓梯中間的平台：land（一個）或 lands（好幾個），k＝第幾階之後、len＝平台長 */
const landsOf = (s) => s.lands || (s.land ? [s.land] : []);
/** 第 k 階之前一共經過幾公尺的平台 */
export const landBefore = (s, k) => landsOf(s).reduce((t, l) => t + (k >= l.k ? l.len : 0), 0);
/** 樓梯走到 t 公尺時爬了多少（0～1）；中間有平台的樓梯，平台那段是平的 */
export function stairFrac(s, t) {
  const L = landsOf(s);
  if (!L.length) return Math.max(0, Math.min(1, t / s.L));
  const run = (s.L - landBefore(s, Infinity)) / s.n;
  let e = t;
  for (const l of L) { const m = l.k * run + landBefore(s, l.k - 1); if (t > m) e -= Math.min(l.len, t - m); }
  return Math.max(0, Math.min(1, e / run / s.n));
}

/* ---------- 全校坡度（12/12）：司令台旁長樓梯 60 階、每階約 17.5 cm，操場到中正堂廣場約 10.5 m。
   原本各處高度是照 8.5 m 定的，操場（10）以上的高度一律照比例拉高，復興坡跟著變陡；操場以下不變 ---------- */
const LIFT_K = 10.5 / 8.5;
export const lift = (h) => (h > 10 ? +(10 + (h - 10) * LIFT_K).toFixed(3) : h);

/* ---------- 校界外比校內低多少（公尺）：[x, z, 落差]，中間用距離加權內插 ---------- */
const DROPS = [
  [-38, -48, 0.3],                   // 校門口（大門跟馬路差不多平）
  [-12, -88, 3.5], [10, -115, 3.5],  // 西北：復興四路（實踐樓、復興大樓外面的高擋土牆）
  [40, -136, 2.5], [100, -90, 2.5],  // 北、東北
  [98, -30, 1.5], [83, -12, 0],      // 東門
  [94, 40, 1.5], [80, 110, 2],       // 東側：復興二路
  [30, 128, 0],                      // 小南門
  [5, 125, 4], [-25, 112, 7],        // 南側：操場下面的地下停車場，從外面看約兩層樓高
  [-80, 85, 2.5], [-120, 50, 2.5], [-90, 0, 2.5], [-60, -34, 2], // 西側
];

/* ================================================================ */
const rectOf = (a, b, w) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  const ux = dx / L, uz = dz / L, nx = -uz * (w / 2), nz = ux * (w / 2);
  return { ux, uz, L, poly: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] };
};

function dropAt(x, z) {
  let s = 0, wsum = 0;
  for (const [px, pz, d] of DROPS) {
    const r2 = (x - px) ** 2 + (z - pz) ** 2;
    if (r2 < 1) return d;
    const w = 1 / r2;
    s += w * d; wsum += w;
  }
  return s / wsum;
}

// 鬆弛法（SOR）：沒固定的格子一直往四周平均值靠
function relax(nx, nz, H, fix, mask, iters, w = 1.8) {
  for (let it = 0; it < iters; it++) {
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!mask[k] || fix[k]) continue;
        let s = 0, c = 0;
        if (i > 0 && mask[k - 1]) { s += H[k - 1]; c++; }
        if (i < nx - 1 && mask[k + 1]) { s += H[k + 1]; c++; }
        if (j > 0 && mask[k - nx]) { s += H[k - nx]; c++; }
        if (j < nz - 1 && mask[k + nx]) { s += H[k + nx]; c++; }
        if (c) H[k] += w * (s / c - H[k]);
      }
    }
  }
}

// 多層網格：先在粗格子上解（收斂快），再一層層放大、細修
function solve(nx, nz, H, fix, mask) {
  const levels = [{ nx, nz, H, fix, mask }];
  while (levels.length < 4) {
    const f = levels[levels.length - 1];
    if (f.nx < 30 || f.nz < 30) break;
    const cnx = Math.ceil(f.nx / 2), cnz = Math.ceil(f.nz / 2), cn = cnx * cnz;
    const c = { nx: cnx, nz: cnz, H: new Float32Array(cn), fix: new Uint8Array(cn), mask: new Uint8Array(cn) };
    const cnt = new Uint16Array(cn);
    for (let j = 0; j < f.nz; j++) for (let i = 0; i < f.nx; i++) {
      const k = j * f.nx + i, ck = (j >> 1) * cnx + (i >> 1);
      if (!f.mask[k]) continue;
      c.mask[ck] = 1;
      if (f.fix[k]) { c.H[ck] += f.H[k]; cnt[ck]++; }
    }
    let mean = 0, mn = 0;
    for (let k = 0; k < cn; k++) if (cnt[k]) { c.H[k] /= cnt[k]; c.fix[k] = 1; mean += c.H[k]; mn++; }
    mean = mn ? mean / mn : 0;
    for (let k = 0; k < cn; k++) if (!cnt[k]) c.H[k] = mean;
    levels.push(c);
  }
  const ITERS = [80, 120, 200, 500];
  for (let L = levels.length - 1; L >= 0; L--) {
    const g = levels[L];
    if (L < levels.length - 1) {
      // 從粗一層雙線性放大，當作起始值
      const c = levels[L + 1];
      for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
        const k = j * g.nx + i;
        if (g.fix[k] || !g.mask[k]) continue;
        const fx = Math.min(i / 2, c.nx - 1.001), fz = Math.min(j / 2, c.nz - 1.001);
        const ci = Math.floor(fx), cj = Math.floor(fz), tx = fx - ci, tz = fz - cj;
        const q = cj * c.nx + ci;
        g.H[k] = (c.H[q] * (1 - tx) + c.H[q + 1] * tx) * (1 - tz) + (c.H[q + c.nx] * (1 - tx) + c.H[q + c.nx + 1] * tx) * tz;
      }
    }
    relax(g.nx, g.nz, g.H, g.fix, g.mask, ITERS[L] ?? 100);
  }
}

export function createTerrain(C) {
  const B = C.boundary;
  const bxs = B.map((p) => p[0]), bzs = B.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...bxs)) - MARGIN, z0 = Math.floor(Math.min(...bzs)) - MARGIN;
  const nx = Math.ceil((Math.max(...bxs) + MARGIN - x0) / CELL) + 1;
  const nz = Math.ceil((Math.max(...bzs) + MARGIN - z0) / CELL) + 1;
  const N = nx * nz;
  const H = new Float32Array(N), fix = new Uint8Array(N), inside = new Uint8Array(N);
  const px = (i) => x0 + i * CELL, pz = (j) => z0 + j * CELL;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) inside[j * nx + i] = pointInPoly(px(i), pz(j), B) ? 1 : 0;

  function raster(poly, fn) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((Math.max(...xs) - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - z0) / CELL)), j1 = Math.min(nz - 1, Math.ceil((Math.max(...zs) - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = px(i), z = pz(j);
      if (pointInPoly(x, z, poly)) fn(j * nx + i, x, z);
    }
  }
  const setPad = (poly, h) => raster(poly, (k) => { H[k] = h; fix[k] = 1; });

  // 建築的一樓高度、屋頂高度
  C.buildings.forEach((b) => {
    const o = BLDG[b.name] || {};
    b.floor = lift(o.floor ?? 10);
    // 直接指定屋頂高度的：屋頂跟著入口那一層（topRef，預設一樓）一起抬
    if (o.top) b.h = o.top + (lift(o.topRef ?? o.floor ?? 10) - (o.topRef ?? o.floor ?? 10)) - b.floor;
    else if (o.levels) b.h = o.levels * FLOOR_H;
    b.top = b.floor + b.h;
  });

  // 順序：草坪 → 坡道 → 平台 → 建築 → 樓梯（後面的蓋過前面的）
  (C.areas || []).filter((a) => a.kind === "park").forEach((a) => setPad(a.poly, lift(PARK_H)));
  RAMPS.forEach((r) => {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az, ha0] = r.pts[i], [bx, bz, hb0] = r.pts[i + 1], ha = lift(ha0), hb = lift(hb0), q = rectOf([ax, az], [bx, bz], r.w);
      // 兩端各多鋪半個路寬，轉彎處才不會缺一角
      const ext = rectOf([ax - q.ux * r.w / 2, az - q.uz * r.w / 2], [bx + q.ux * r.w / 2, bz + q.uz * r.w / 2], r.w);
      raster(ext.poly, (k, x, z) => { const t = Math.max(0, Math.min(1, ((x - ax) * q.ux + (z - az) * q.uz) / q.L)); H[k] = ha + (hb - ha) * t; fix[k] = 1; });
    }
  });
  PADS.forEach((p) => setPad(p.poly, lift(p.h)));
  C.buildings.forEach((b) => setPad(b.poly, b.floor));
  const stairs = STAIRS.map((s) => {
    const r = rectOf(s.a, s.b, s.w);
    const st = { ...s, ...r, ha: lift(s.ha), hb: lift(s.hb) };
    raster(r.poly, (k, x, z) => { H[k] = stairH(st, x, z); fix[k] = 1; });
    return st;
  });
  function stairH(s, x, z) {
    return s.ha + (s.hb - s.ha) * stairFrac(s, (x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz);
  }

  // 第一輪：只解校園裡面（校界當作不透水的邊）
  const mask1 = new Uint8Array(N);
  for (let k = 0; k < N; k++) mask1[k] = inside[k] || fix[k];
  solve(nx, nz, H, fix, mask1);

  // 第二輪：校界外一圈＝裡面最近的高度減去落差；最外圈＝H_FAR；中間再解一次
  const fix2 = new Uint8Array(N);
  for (let k = 0; k < N; k++) fix2[k] = mask1[k];
  const R = 2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (mask1[k]) continue;
    let best = Infinity, hb = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const q = jj * nx + ii;
      if (!mask1[q]) continue;
      const d = di * di + dj * dj;
      if (d < best) { best = d; hb = H[q]; }
    }
    if (best <= 2) { H[k] = hb - dropAt(px(i), pz(j)); fix2[k] = 1; }
    else if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) { H[k] = H_FAR; fix2[k] = 1; }
    else H[k] = H_FAR;
  }
  solve(nx, nz, H, fix2, new Uint8Array(N).fill(1));

  // 建築底下改用外面的地面高度往內補：不然坡下的低樓層（例如中正堂）會把牆邊的地面往下拉，走到牆邊腳會陷下去。穿堂裡要走人，維持原高度。
  const passages = PASSAGES.map((p) => ({ ...p, ...rectOf(p.a, p.b, p.w) }));
  const inPassage = (x, z) => passages.some((p) => pointInPoly(x, z, p.poly));
  {
    const known = new Uint8Array(N).fill(1);
    C.buildings.forEach((b) => raster(b.poly, (k, x, z) => { if (!inPassage(x, z)) known[k] = 0; }));
    for (let it = 0; it < 14; it++) {
      const add = [];
      for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (known[k]) continue;
        let s = 0, n = 0;
        for (const q of [k - 1, k + 1, k - nx, k + nx, k - nx - 1, k - nx + 1, k + nx - 1, k + nx + 1]) if (known[q]) { s += H[q]; n++; }
        if (n) add.push([k, s / n]);
      }
      add.forEach(([k, h]) => { H[k] = h; known[k] = 1; });
    }
  }

  // 格子 2 公尺一格，樓梯上面的高格點會把旁邊的地面往上拉、從階梯腳或穿堂牆邊冒出來：把這幾格壓低（樓梯上走路用 stairH，不受影響）
  passages.forEach((p) => {
    const b = C.buildings.find((q) => q.name === p.bldg);
    raster(rectOf(p.a, p.b, p.w + 7).poly, (k, x, z) => { if (pointInPoly(x, z, b.poly)) H[k] = b.floor; });
  });
  stairs.forEach((s) => {
    const at = (t) => [s.a[0] + s.ux * t, s.a[1] + s.uz * t];
    raster(rectOf(at(-2.4), at(0.8), s.w + 5).poly, (k) => { H[k] = Math.min(H[k], s.ha); });
    raster(s.poly, (k, x, z) => { H[k] = Math.min(H[k], Math.max(s.ha - 0.05, stairH(s, x, z) - ((x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz < s.L / 2 ? 0.8 : 0.1))); });
  });

  /* ---------- 查詢 ---------- */
  const onStair = (x, z, pad = 0) => {
    for (const s of stairs) {
      const t = (x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz;
      const n = Math.abs(-(x - s.a[0]) * s.uz + (z - s.a[1]) * s.ux);
      if (t >= -pad && t <= s.L + pad && n <= s.w / 2 + pad) return s;
    }
    return null;
  };
  function gridH(x, z) {
    const fx = (x - x0) / CELL, fz = (z - z0) / CELL;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return H_FAR;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * nx + i;
    return (H[k] * (1 - tx) + H[k + 1] * tx) * (1 - tz) + (H[k + nx] * (1 - tx) + H[k + nx + 1] * tx) * tz;
  }
  /** 地面高度（公尺）；在樓梯上用樓梯的斜面，走樓梯時腳不會陷進去 */
  function h(x, z) {
    const s = onStair(x, z);
    return s ? stairH(s, x, z) : gridH(x, z);
  }
  function slope(x, z) {
    const gx = (gridH(x + 1, z) - gridH(x - 1, z)) / 2, gz = (gridH(x, z + 1) - gridH(x, z - 1)) / 2;
    return Math.hypot(gx, gz);
  }
  /** 太陡（擋土牆、邊坡）走不過去；樓梯上不算 */
  const steep = (x, z) => SOLID.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || !onStair(x, z, 0.6) && slope(x, z) > STEEP;
  /** 多邊形範圍內地面最低點（建築的地基從這裡蓋起） */
  function baseOf(poly) {
    let m = Infinity;
    poly.forEach(([x, z]) => { m = Math.min(m, gridH(x, z)); });
    raster(poly, (k) => { m = Math.min(m, H[k]); });
    return m;
  }

  return { h, gridH, slope, steep, onStair, baseOf, stairs, passages, pads: PADS, inPassage, far: H_FAR, grid: { x0, z0, cell: CELL, nx, nz, H, inside } };
}
