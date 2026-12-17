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
// 12/14 影片 IMG_7089：平台比中正堂廣場低 6 階，平台右邊沿圖書館的小路走到底（s≈35）上 6 階才到廣場
// 12/14 使用者：第二段樓梯底往館內縮到 d＝2（頂端伸進入口內凹處），跟第一段樓梯頂之間留約 3 m 走道；第二段樓梯左右都是走道，左邊一直到圖書館西角（s＝0）切齊，放桌椅
export const LIB_TERRACE = [libAt(0, -0.5), libAt(35, -0.5), libAt(35, 12), libAt(24, 12), libAt(24, 5), libAt(0, 5)];
// 12/14 影片：中正堂朝操場那一面（長方形大廳的短邊）s＝從西角往東南、d＝往操場離牆；莊敬樓正面（朝操場）同樣寫法；紅樓梯 t＝往上、w＝往右手邊
const frameAt = (a, u, n) => (s, d) => [+(a[0] + u[0] * s + n[0] * d).toFixed(2), +(a[1] + u[1] * s + n[1] * d).toFixed(2)];
export const hallAt = frameAt([21.3, -0.2], [0.858, 0.514], [-0.514, 0.858]);
export const zjAt = frameAt([47.1, 18.3], [-0.417, 0.909], [-0.909, -0.417]);
// 12/16 對空照圖：整道樓梯往廣場移約 7 m、再斜一點，頂端在中正堂白塔靠廣場那側；行政大樓在遊戲裡離中正堂近 4 m，離牆距離照比例收一點
export const rsAt = frameAt([12.05, -7.73], [0.711, -0.703], [0.703, 0.711]);
export const RED_LAND = [3.4, 4.8];   // 第一個平台（右轉進司令台後方小路）在樓梯上的位置
// 12/14 使用者：復興大樓南面（入口塔東邊）牆前一條花台，高度同第一棵榕樹，外緣擋土牆，牆外是走道；花台：走道＝1：2。s＝沿牆往東、d＝離牆往中正堂
export const fxAt = frameAt([42.9, -58.9], [0.9, 0.437], [-0.437, 0.9]);
// 12/14 影片 IMG_7085：篤行樓東北角（進樓樓梯）沿復興坡往上，再左轉穿過篤行、勤學之間，接進勤學樓東翼一樓走廊的南口
export const COVERWAY = [[-29.17, 15.42], [-24.72, 6.18], [-30.85, 4.2], [-28.3, -0.1]];
export const QX_CORRIDOR_END = [-27.62, -1.28]; // 勤學樓東翼一樓走廊南口（風雨走廊接這裡）
export const FX_PLANTER_D = 3.4, FX_WALK_D = 9.8, FX_END = 53.5, FX_PLANTER_H = 19.45;
export const FX_PLANTER = [fxAt(0.5, 0), fxAt(FX_END, 0), fxAt(FX_END, FX_PLANTER_D), fxAt(0.5, FX_PLANTER_D)];
export const FX_WALK = [fxAt(0.5, FX_PLANTER_D), fxAt(FX_END, FX_PLANTER_D), fxAt(FX_END, 12.3), fxAt(46, 11.8), fxAt(38, FX_WALK_D), fxAt(0.5, FX_WALK_D)];
// 12/16 東側門（使用者照片＋空照圖）：走道口的鐵門、往藝術大樓那條路的伸縮門、舞者牆都面對同一片柏油空地，高度一樣。hkAt：中正堂背面 s＝往復興大樓、o＝離牆
export const hkAt = frameAt([66.77, -4.14], [0.514, -0.858], [0.858, 0.514]);
export const SIDE_H = 16;
// 使用者更正：伸縮門、石柱、鐵門、四片牌子是連在一起的同一面（都在 fxAt 的 s＝54 這條線上），牌子右邊的高牆才往外轉。d 由右到左：牌子牆 0.9～7、鐵門 7～11、石柱欄杆到 AR、伸縮門到 AL
export const SIDE = { W0: fxAt(54, 0.9), GR: fxAt(54, 7), GL: fxAt(54, 11), AR: fxAt(54, 13.6), AL: [88, -16.5], wall: [fxAt(54, 0.9), fxAt(62, 2.2), [101.5, -28.4], [104.2, -29.2], [105.6, -30.3], [106.2, -31.7]], fence: [[91, -12], [92, -7.1]], nook: [fxAt(43, 3.4), fxAt(53.8, 7), fxAt(53.8, 3.4)] };
export const SIDE_PAD = [SIDE.W0, SIDE.GR, fxAt(52.5, 7), fxAt(52.5, 12.4), hkAt(25.8, 0.8), hkAt(22, 0.8), hkAt(20.5, 7), hkAt(20.5, 11), SIDE.AL, [92, -14.5], [101, -17.2], [104, -25], [104.6, -29], [104.2, -29.2], [101.5, -28.4], fxAt(62, 2.2)];
const RED_H = 17.9;    // 12/16 樓梯頂，再一小段緩坡就是中正堂廣場（18.9）
const P_RED = 12.03;   // 紅樓梯第一段（14 階）上去的平台、司令台後方小路、往藝術大樓那一路（操場上方約 2.5 m）
// 中正堂門口廣場（12/14 抬高到 18.9）。西南角讓給復興坡：坡從紅樓梯頂往北爬上廣場
export const PLAZA = [[44.5, -43.5], [49, -40], [40, -24], [29.5, -19.5], [24.7, -24.6], [17, -28.5], [9, -31], [12, -40], [13.1, -39.6], [24.1, -60.7], [30.6, -59.4], [40.2, -54.9], [47, -50]];
// 小路與平台（地面另外畫鋪面，所以匯出）
export const RED_LANDING = [rsAt(3.4, -2.6), rsAt(4.8, -2.6), rsAt(4.8, 4.2), rsAt(3.4, 4.2)];
export const RED_TOP = [rsAt(15.2, -3.2), rsAt(17, -3.2), rsAt(17, 3.4), rsAt(15.2, 3.4)];
// 12/15 使用者紅框：中正堂廣場到紅樓梯頂、左到復興坡、右到中正堂牆腳，整片柏油
export const RED_ASPHALT = [[12.5, -30.5], [17, -29], [26, -25.5], [31, -19.5], [29.9, -14.4], rsAt(15.6, 4.7), rsAt(15.6, -5.2), rsAt(4, -4.4), [8.4, -14.2], [10.3, -17.5]];
export const RED_BED = [rsAt(15.6, -3.1), rsAt(15.6, -5.2), rsAt(4, -4.4), rsAt(0, -4.6), rsAt(0, -3.1)] /* 樓梯靠復興坡那側的長花臺 */;
export const HEX_PATH = [rsAt(4.8, 2.4), hallAt(-4, -2.5), hallAt(-0.5, 0.6), hallAt(31, 0.9), hallAt(31, 3.7), hallAt(10, 4.5), hallAt(-9, 4.3), rsAt(0.1, 4.8), rsAt(3.4, 4.7), rsAt(3.4, 2.4)];
export const RED_WALL = [rsAt(0, 4.75), [11.54, -1.26]];   // 樓梯腳右邊到司令台的石砌擋土牆（上面是小路平地）
export const HEX_PATH2 = [[46.5, 16.9], [53.4, 18.9], [60, 20.6], [66.5, 23], [65.3, 26.2], [59, 24], [52.5, 22.6], [46.2, 19.4]];
export const ZJ_FRONT = [zjAt(8.6, -0.3), zjAt(53, -0.3), zjAt(53, 3.4), zjAt(8.6, 3.4)];
export const ZJ_YARD = [zjAt(30, -0.3), zjAt(38, -0.3), zjAt(38, 7), zjAt(30, 7)];
// 12/15 使用者空拍圖淺藍框＋照片＋影片 IMG_7095：升旗台在跑道北側、莊敬樓和科學館交界前（只有旗桿，國旗在司令台）
// fgAt(s, d)：s 沿跑道往北（0＝靠莊敬樓那端），d 從跑道邊往後（往兩棟樓）；前段 22 m 寬、5.5 m 深，後段中間再往後凸一塊
export const fgAt = frameAt([18.33, 56.62], [-0.513, 0.859], [0.859, 0.513]);
export const FLAG_PAD = [fgAt(0, 1.8), fgAt(22, 1.8), fgAt(22, 5.5), fgAt(17.8, 5.5), fgAt(17.8, 10.2), fgAt(4.8, 10.2), fgAt(4.8, 5.5), fgAt(0, 5.5)];
// 12/15 使用者截圖黃線：小路靠操場那側、轉過樓梯口、再沿莊敬樓前到升旗台，整條擋起來，要下莊敬樓只能走樓梯
export const ZJ_FENCE = [[27.5, 9], hallAt(28.3, 4.4), zjAt(1.4, 3.4), zjAt(28.8, 3.8), zjAt(29.2, 7.4), zjAt(38.8, 7.4), zjAt(39.2, 3.9), zjAt(43, 4.1), fgAt(0, 5.5)];
// 12/15 使用者截圖紅框＋影片 7247 截圖：復興坡底往女生宿舍旁、再沿校界到科學館後面和宿舍後面，全是柏油路，比操場低約 2.9 m
// dmAt(s, d)：沿女生宿舍靠操場那面牆往校界走 s、離牆 d；bdAt(t, d)：沿校界往科學館走 t、離校界 d
export const dmAt = frameAt([-53.3, 63.92], [-0.476, 0.879], [0.879, 0.476]);
export const bdAt = frameAt([-68, 91.2], [0.902, 0.431], [0.431, -0.902]);
export const LOW_H = 7.1;
// 操場邊的擋土牆：第一點接復興坡花台外緣的圍欄（SLOPE_DN），沿宿舍旁、校界到科學館（白磁磚、上面綠色圍網）
export const LOW_WALL = [[-44.2, 59.6], dmAt(-4, 5.3), dmAt(24.1, 5.3), bdAt(62, 6.5), [-2.9, 111.4]];
// 篤行樓門口、復興坡進操場的入口（照片 3 張＋清冊：這一段正好沒有樹）。slAt(t, d)：沿復興坡往下走 t、離路中心 d（操場那一側）
export const slAt = frameAt([-24.5, 18.33], [-0.5605, 0.8282], [0.8282, 0.5605]);
// 12/16 使用者照片：復興坡一路往下，到公佈欄那裡（t 約 10）柏油已經跟操場差不多高；台階旁的柏油小路跟路面同高，台階越往下越矮
export const GATE_LOW = 10.1;
export const gateS = (t) => lift(11.6 - ((11.6 - GATE_LOW) * Math.max(0, Math.min(10, t))) / 10); // 小路（＝路面）在 t 的高度
const gateH = (x, z) => { const dx = x + 24.5, dz = z - 18.33, t = dx * -0.5605 + dz * 0.8282, d = dx * 0.8282 + dz * 0.5605, lo = lift(10); return lo + (gateS(t) - lo) * Math.max(0, Math.min(1, (6.9 - d) / 1.6)); };
export const GATE_T = [2.6, 17.7];
// 花台外緣的擋土牆＋圍欄（使用者紅線）：上段從紅樓梯旁到入口、下段從入口到女宿旁的擋土牆
export const SLOPE_UP = [rsAt(0, -3.05), [2.5, -3], [-4.1, -1.75], [-13.4, 12.2], slAt(GATE_T[0], 7.2)];
export const SLOPE_DN = [slAt(GATE_T[1], 7.2), [-36.3, 46.9], [-39.6, 52], [-42.2, 56.2], [-44.2, 59.6]];
const LOW_REST = [dmAt(-4, 5.35), dmAt(24.1, 5.35), bdAt(62, 6.6), [-2.7, 111.4], bdAt(72, 7), bdAt(72, 0), [-68, 91.2], [-97.7, 75.2], [-93.84, 65.57], [-63.1, 82.02], dmAt(0, 0), dmAt(0, -6), dmAt(-3.2, -6)];
export const LOW_ROAD = [[-53, 57.8], [-50.6, 56.4], [-48.7, 52.6], [-44, 52.6], [-43, 56.4], [-44.3, 59.6], ...LOW_REST]; // 鋪面：從坡道寬度慢慢張開接到宿舍前
const LOW_PAD = [[-53, 59], [-44.5, 59], [-44.3, 59.6], ...LOW_REST]; // 平的部分：坡道結束（z＝59）才開始
export const DORM_WALL = [[dmAt(-3.2, -2.3), dmAt(-3.2, -5.6)]]; // 12/15 使用者：女宿只保留門口柵欄，旁邊不要
export const MEET_PIT = [rsAt(-7, -5.6), rsAt(-3.8, -5.6), rsAt(-3.8, -2.6), rsAt(-7, -2.6)];
// 12/16 使用者截圖紅線：勤學樓前的擋土牆是一條順順的弧線，沒有稜角（彩虹大樓梯旁 → 人字梯 → 復興坡）；綠線：人字梯緊貼牆面
// 用幾個控制點、每個轉角換成二次曲線；[x, z, 轉角前後各留幾公尺]
export const QX_CURVE = (() => {
  const V = [[-29.4, -35.5], [-27.6, -29.5, 3, 3], [-25.9, -21.2, 4.8, 3.2], [-15.2, -13.6, 3.2, 4.2], [-11.6, -5.3]], out = [V[0]];
  const to = (a, b, d) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + ((b[0] - a[0]) * d) / L, a[1] + ((b[1] - a[1]) * d) / L]; };
  const add = (q) => { const p = out[out.length - 1], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.7)); for (let k = 1; k <= n; k++) out.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); };
  for (let i = 1; i < V.length - 1; i++) { const v = V[i], p = to(v, V[i - 1], v[2]), q = to(v, V[i + 1], v[3]); add(p); for (let k = 1; k <= 10; k++) { const s = k / 10; out.push([0, 1].map((c) => (1 - s) * (1 - s) * p[c] + 2 * s * (1 - s) * v[c] + s * s * q[c])); } }
  add(V[V.length - 1]); return out.map((p) => p.map((v) => +v.toFixed(2)));
})();
// qxAt(s, d)：沿人字梯那段直牆往復興坡走 s、離牆 d（往車道那一側）；QX_TOP＝人字梯頂端平台的範圍
export const qxAt = frameAt([-25.9, -21.2], [0.8153, 0.5791], [-0.5791, 0.8153]);
export const QX_TOP = [5.6, 7.5];
const qxPart = (z0, z1) => QX_CURVE.filter((p) => p[1] > z0 && p[1] < z1);
// 12/15 使用者在空拍圖上標：車道沿勤學樓北面往東，繞過勤學樓東北角，緩降接上復興坡；靠行政大樓那側是一道緩升石砌擋土牆
export const QX_DRIVE = [...qxPart(-34, -10), [-21.0, -10.0], [-21.16, -10.37], [-26.5, -13.5], [-31, -20], [-40, -24.5], [-41, -31], [-31.5, -32]];
// 12/15 使用者：勤學樓前面整片都是柏油（第一層），從圍牆、車道一路到勤學樓牆腳，沒有草地
export const QX_FRONT = [...qxPart(-34, -10), [-21.3, -10.1], [-27, -13.1], [-33, -17], [-31.1, -20.6], [-40.4, -25], [-42.8, -21.8], [-54.9, -27.6], [-60.3, -19.2], [-62, -22], [-57.9, -36], [-56, -37.2], [-41, -37.8], [-31.4, -31.8]];
// 12/15 使用者空拍圖紅框：車道一路平到行政大樓東北角外（跟校門口同高），最後一小段才接上復興坡；勤學樓西端外面到圍牆那塊也是平的柏油
export const QX_LINK = [[-17.8, -11, 14.9], [-18.4, -4.5, 14.9], [-18.3, -1.5, 14.9], [-18.2, 1.5, 14.3]];
export const QX_WEST = [[-54.9, -27.6], [-57.9, -36], [-64.3, -30], [-69, -23.5], [-72.4, -13.1], [-69, -9.6], [-62, -13], [-60.3, -19.2]];
// 12/15 使用者空拍圖紫線：擋土牆從人字形樓梯繼續沿車道到彩虹大樓梯旁；牆後是跟行政大樓門口同高的花台（寬約 3 m），那排榕樹和龍柏種在裡面
export const QX_WALL2 = qxPart(-36, qxAt(QX_TOP[0] - 0.35, 0)[1]).reverse(); // 花台那一段：從人字梯頂平台往彩虹大樓梯
export const QX_BED_IN = [qxAt(QX_TOP[0] - 0.4, -1.8), [-21, -21], [-21.8, -24.2], [-23.8, -28.6], [-24.8, -33]]; // 花台靠廣場那一邊
export const QX_BED = [...QX_WALL2, ...QX_BED_IN.slice().reverse()];
// 12/16 使用者照片：彩虹大樓梯旁的石牆一開始很矮，花台的土跟著往裡面斜上去，大約過一半才跟上面的石板廣場同高（只看 z：-35.5 是樓梯腳、越大越往勤學樓裡面）
export const qxBedH = (z) => { const K = [[0, 0.2], [1.6, 0.3], [4, 0.58], [7, 0.86], [10, 1]], s = Math.max(0, Math.min(10, z + 35.5)), i = Math.min(K.length - 2, K.findIndex((k, j) => j === K.length - 1 || s <= K[j + 1][0])), [a, b] = [K[i], K[i + 1]], f = a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]); return lift(14.9) + (lift(17) - lift(14.9)) * f; };
// 12/16 使用者照片：兩個花台。rim＝外緣的弧線（兩端靠牆），inner＝靠牆那幾個角，h＝花台面比地面高多少，trees＝[清冊編號, 位置, 大小]
const bend = (P) => P.slice(1).flatMap((q, i) => { const a = P[Math.max(0, i - 1)], p = P[i], b = P[Math.min(P.length - 1, i + 2)]; return [0, 0.25, 0.5, 0.75].map((t) => [0, 1].map((k) => 0.5 * (2 * p[k] + (q[k] - a[k]) * t + (2 * a[k] - 5 * p[k] + 4 * q[k] - b[k]) * t * t + (3 * p[k] - a[k] - 3 * q[k] + b[k]) * t * t * t))); }).concat([P[P.length - 1]]);
const hbAt = frameAt([48.78, -46.11], [-0.514, 0.858], [-0.858, -0.514]); // 中正堂靠廣場的牆角，往白塔走、離牆
const qbAt = frameAt([-33, -17], [0.838, 0.545], [0.545, -0.838]);        // 勤學樓入口塔旁的內角，沿牆往東、離牆
const qwAt = frameAt([-42.8, -21.8], [-0.902, -0.432], [0.432, -0.902]);  // 勤學樓入口塔另一側的內角，沿牆往西、離牆（入口塔正面在 d＝5）
export const PLANTERS = [
  { name: "中正堂側面花台", kind: "brick", h: 0.42, rim: bend([hbAt(-0.25, 0.05), hbAt(-0.5, 1.2), hbAt(-0.2, 2.6), hbAt(0.8, 3.6), hbAt(2.4, 4), hbAt(4, 3.8), hbAt(5.2, 3.1), hbAt(5.6, 1.95)]), inner: [hbAt(4.7, 1.95), hbAt(4.7, 0.05)],
    trees: [["507644", hbAt(0.9, 2.3), 0.95], ["507634", hbAt(2.5, 1.2), 0.85], ["507637", hbAt(3.2, 2.9), 0.9], ["507630", hbAt(4.6, 2.75), 0.8]] },
  { name: "勤學樓門口花台", kind: "block", h: 0.2, rim: bend([qbAt(-0.28, 3.3), qbAt(1.4, 3.8), qbAt(3.4, 3.9), qbAt(5.2, 3.5), qbAt(6.7, 2.5), qbAt(7.6, 0.65)]), inner: [qbAt(0.05, 0.05)],
    roots: true, trees: [["507298", qbAt(3.3, 2.1), 1.3]] },
  // 12/16 使用者：勤學樓門口另一側也是同樣的花台；清冊上門口這 7 棵都種進去
  { name: "勤學樓門口花台（另一側）", kind: "block", h: 0.2, rim: bend([qwAt(-3.2, 5.1), qwAt(-3.1, 6.3), qwAt(-1.3, 6.75), qwAt(0.8, 6.4), qwAt(2.7, 5.5), qwAt(4.5, 4.1), qwAt(5.8, 2.4), qwAt(6.3, 0.65)]), inner: [qwAt(0.05, 0.05), qwAt(-0.75, 5.05)],
    trees: [["507438", qwAt(0.9, 4.6), 0.95], ["507428", qwAt(4.2, 2.4), 0.85], ["507468", qwAt(0.8, 2), 0.75], ["507487", qwAt(2.5, 1.9), 0.7], ["507458", qwAt(2.7, 4.2), 0.75], ["507450", qwAt(-0.8, 5.95), 0.7], ["507525", qwAt(-2.3, 5.85), 0.65]] },
];
export const planterOf = (x, z) => PLANTERS.find((p) => pointInPoly(x, z, [...p.rim, ...p.inner]));
export const QX_BED_TREES = ["507318", "507323", "507327", "507331", "507333", "507338", "507342", "507343"]; // 從人字形樓梯往校門排
export const QX_BED_LINE = [[-23, -20.8], [-23, -23.6], [-25.1, -28.4], [-26.3, -33], [-27.6, -34]];
export const XZ_RAMP = [[-10.6, -6.2, 15.2], [-14.4, -17, 17]];   // 黃線：復興坡上行政大樓的緩坡
// 12/15 使用者紅框：緩坡一帶、樓梯頂上都是跟行政大樓門口一樣的石板磚；勤學樓東北角到復興坡一整片柏油
export const XZ_PAVE = [...qxPart(-15, 0), [-10.6, -5.6], [-8.4, -9.2], [-12.4, -18.4], [-13.6, -18.8], [-15.6, -17]];
export const XZ_FRONT = [...qxPart(-25, -14), [-14.9, -17], [-13.6, -18.8], [-12.3, -20], [-15.5, -24.8]];
export const QX_ASPHALT = [[-21.04, -9.95], [-14.3, -10.4], [-12.6, -8.6], [-8.0, -7.2], [-12.5, 1.0], [-16.0, 4.0], [-22.5, 1.2], [-25.1, -3.06]];
// 12/12 照片：敬業樓和男生宿舍之間的通道（s＝從男生宿舍東南角沿東牆往北走、d＝離男生宿舍東牆幾公尺）。
// 12/16 使用者照片：從中庭往後是一條微微上坡的石板路，夾在兩棟之間上 6 階藍色樓梯到後面的棚子；右邊石砌花台，花台和敬業樓之間是低一截的空地
const LANE = { a: [58.6, -90.4], u: [0.5, -0.866], n: [0.866, 0.5] };
export const laneAt = (s, d) => [+(LANE.a[0] + LANE.u[0] * s + LANE.n[0] * d).toFixed(2), +(LANE.a[1] + LANE.u[1] * s + LANE.n[1] * d).toFixed(2)];
export const nxAt = frameAt([17.4, -83.7], [0.894, 0.448], [0.448, -0.894]); // 復興大樓北牆（朝中庭）：s＝沿牆往東、d＝離牆往中庭
// 12/16 使用者紅框：穿堂北口樓梯東西兩側、沿北牆各有一條低地花臺，地面和復興大樓一樓同高（比草坪低 13 階），草坪那側是擋土牆加矮牆，只能看不能走
export const NX_BED = { s0: 35.4, s1: 80.5, w: 3.4, west: [-6.4, 24.4] }; // west：往水塔、到實踐樓牆角那一段
export const LANE_FOOT = 1.2, LANE_TOP = 3.4; // 藍色樓梯的底、頂（s）
export const LANE_BED = [laneAt(-4.2, 4.95), laneAt(3.4, 4.95), laneAt(3.4, 6.35), laneAt(-4.2, 6.35)]; // 樓梯右邊的石砌花台
// 12/16 照片：藍色樓梯右邊的石砌花台（map-buildings 另外畫）；清冊的孔雀椰子就在這個位置
PLANTERS.push({ name: "藍色樓梯旁花台", kind: "stone", h: 0.75, rim: LANE_BED, inner: [], trees: [["507876", laneAt(-0.6, 5.65), 0.7]] });
// 12/16 使用者三張照片：從石板廣場往水塔的石板路，兩旁各一個鋪樹皮的矮緣花臺，種的是水塔旁那幾棵大樹（要大到從石板路看過去幾乎遮住水塔）
// twAt(a, b)：a＝往宿舍那側、b＝沿石板路往水塔（水塔在 a 0、b 14）；石板路寬 2.6 m
export const twAt = frameAt([45.85, -83.8], [0.586, -0.811], [-0.811, -0.586]);
PLANTERS.push(
  { name: "水塔石板路花臺（宿舍側）", kind: "mulch", h: 0.05, rim: [twAt(6.2, -0.1), twAt(1.3, 0), twAt(1.3, 6.5), twAt(3, 7), twAt(4.5, 7.9), twAt(5.9, 9.2)], inner: [twAt(6.6, 2.4), twAt(6.05, 1.9)],
    trees: [["507893", twAt(3, 1.8), 1.85], ["507897", twAt(2.9, 5.3), 2.65]] },
  { name: "水塔石板路花臺（復興大樓側）", kind: "mulch", h: 0.05, rim: [twAt(-6.6, 0.4), twAt(-1.3, 0), twAt(-1.3, 6.5), twAt(-3, 7), twAt(-4.7, 7.95), twAt(-10.3, 6.8)], inner: [twAt(-9.3, 0.9), twAt(-8, 1)],
    trees: [["507950", twAt(-4.8, 2.6), 1.95]] },
);
const PADS = [
  // 北緣包到司令台旁邊雙樓梯的底
  { name: "操場與球場", h: 10, poly: [[24, -8], [60, 20], [48, 32], [25, 67], [-13, 107], [-21, 104], [-33, 93], [-43, 77], [-43, 64], [-10, 15], [2, 8], [2.6, -2.8], [6.4, -6.5], rsAt(0.3, -2.9), rsAt(0.3, 4.6), [20, -6]] },
  // 12/11：中正堂門口廣場（深色鋪面、畫校徽），位置照空拍圖；行政大樓西移後空出來的地方也算進來。不能有路。
  // 12/12 坡度修正：中正堂廣場＝復興大樓穿堂入口＝圖書館前平台（比校門高約 3.8 m），復興坡在這裡才變平
  { name: "中正堂門口廣場", h: 18.9, poly: PLAZA },
  { name: "復興大樓前花台", h: FX_PLANTER_H, poly: FX_PLANTER },
  { name: "側門前柏油空地", h: SIDE_H, poly: SIDE_PAD },
  { name: "舞者牆後面的草地", h: 17.8, poly: [fxAt(62.2, -6), fxAt(62.2, 1.5), [101.5, -29.2], [104, -30.2], [104.8, -32]] },
  { name: "中正堂門口台階前", h: 18.9, poly: [[29.5, -19.5], [28, -21], [41.6, -50.7], [52.8, -44], [35.8, -15.7], hallAt(1, -16.4), hallAt(-4.4, -16.9)] },
  // 12/12 照片「圖書館與圖書館樓梯」：行政大樓廣場走第一段灰色樓梯上來、右轉就到中正堂廣場（第二段白色樓梯才進圖書館）
  // 行政大樓靠復興坡那一側整片跟廣場同高（廣場比勤學樓高），靠路邊是擋土牆。
  // 12/12 使用者：之前做的「復興坡往行政大樓長樓梯」位置錯了，先拿掉，等照片再做
  // 12/14 影片 IMG_7086：進校門沿勤學樓停一排車的柏油車道，內側是擋土牆，樓梯貼著牆爬上行政大樓前的石板地
  { name: "勤學樓前車道", h: 14.9, poly: QX_DRIVE },
  // 12/15 使用者截圖紅框：校門口、勤學樓前車道、沿圍牆往停車格那一段全是平地，跟校門口同高（第一層）；彩虹大樓梯上去的石板廣場才是第二層
  { name: "勤學樓前整片柏油（第一層）", h: 14.9, poly: QX_FRONT },
  { name: "勤學樓西端外柏油（第一層）", h: 14.9, poly: QX_WEST },
  // 圍牆邊多墊一格（格子 2 m，邊緣會被牆外較低的馬路拉下去）
  { name: "第一層圍牆邊（西端）", h: 14.9, poly: [[-57, -34], [-60, -36.5], [-67, -32], [-73, -24], [-77, -13], [-71.5, -7], [-65, -7.5], [-62, -13], [-66, -24]] },
  { name: "第一層圍牆邊（校門）", h: 14.9, poly: [[-31, -56], [-32.5, -60], [-40.5, -48.5], [-45, -38.8], [-58, -36.5], [-57, -34], [-41, -35.5], [-36.5, -47]] },
  { name: "校門到停車格柏油（第一層）", h: 14.9, poly: [[-39.3, -40.2], [-41.7, -30.1], [-45.4, -25.8], [-57.9, -36], [-56, -37.2]] },
  // 12/15 拆成兩塊：樓梯上去的石板地（擋土牆北邊）、坡道東邊到行政大樓的花圃；中間留給車道和坡道
  { name: "行政大樓西側", h: 17, poly: XZ_FRONT },
  { name: "行政大樓坡道旁花圃", h: 17, poly: [[-12.3, -20], [2.5, -12.3], [-5.9, -10.9], [-8.4, -9.2], [-12.4, -18.4]] },
  // 行政大樓北角跟圖書館之間的空隙：灰色樓梯底下那塊，跟行政大樓廣場同高
  { name: "行政大樓北角", h: 17, poly: [libAt(18, 4.5), libAt(24, 4.5), libAt(24, 12), libAt(18, 12)] },
  // 鐵樹（復興坡裝置藝術）站在路邊一小塊鋪面上，隔著欄杆往下看操場上的籃球場（中心＝SCULPTURE）
  { name: "鐵樹觀景平台", h: 13.1, poly: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [-16 + 2.6 * Math.cos(i * 0.785), 9.1 + 2.6 * Math.sin(i * 0.785)]) },
  // 12/11 照照片「校門口」「校門與圖書館」：一進校門是柏油地面，往上走彩色大階梯，上面才是石板廣場（白色拱形雕塑、行政大樓門廊、圖書館台階）
  { name: "校門口柏油地面", h: 14.9, poly: GATE_PAD },
  { name: "校門石板廣場", h: 17, poly: STONE_PAD },
  // 花台：地形格子 2 m，往牆內縮 1 m 才不會在車道那側鼓出土坡；花台表面另外畫一片平的
  { name: "紫線擋土牆後花台", h: 17, hAt: (x, z) => qxBedH(z) - (z < -25.5 ? 0.9 : 0), poly: QX_BED }, // 斜的那段地形壓低一點，花台表面另外畫
  // 大階梯上下兩端各留一條平地，階梯才會跟地面接平
  { name: "大階梯底", h: 14.9, poly: [[-20.9, -51.1], [-30.9, -33.8], [-34.4, -35.8], [-24.4, -53.1]] },
  { name: "大階梯頂", h: 17, poly: [[-12.6, -46.3], [-22.6, -29], [-26.5, -31.2], [-16.5, -48.6]] },
  // 圖書館前平台放在校門石板廣場後面，石板廣場才不會蓋掉平台（樓梯往西移後兩塊重疊）
  { name: "圖書館前平台", h: 18.2, poly: LIB_TERRACE },
  // 12/14 影片 IMG_7082／7084／7094：紅樓梯第一段上去的平台、往右（東）繞到司令台背面、沿中正堂朝操場那一面一路平的到藝術大樓前的路
  { name: "紅樓梯第一平台", h: P_RED, poly: RED_LANDING },
  { name: "紅樓梯頂", h: RED_H, poly: RED_TOP },
  { name: "司令台後方小路", h: P_RED, poly: HEX_PATH, final: true },
  // 12/15 使用者：要能從紅樓梯平台直接轉進小路——平台東端到中正堂牆角這一段補平
  { name: "紅樓梯平台轉小路", h: P_RED, final: true, poly: [rsAt(3.4, 2.7), rsAt(5, 2.7), rsAt(5.6, 4.8), hallAt(0, -6), hallAt(2, 0.5), hallAt(2, 4.6), hallAt(-9, 4.4), rsAt(0, 4.8), rsAt(3.4, 4.7)] },
  // 12/15 使用者：小路要整平、人走得進去——從小路一路平到司令台背牆，不留往下掉的溝
  { name: "司令台後方平地", h: P_RED, poly: [[12.6, -2.6], [18, -2], [33.2, 9.9], [30.2, 10.3], [27.5, 9], [11.54, -1.26]], final: true },
  { name: "司令台後方小路加寬", h: P_RED, final: true, poly: [hallAt(-4, 0.5), hallAt(31, 0.7), hallAt(31, 5.8), hallAt(10, 5.8), hallAt(10, 4.6), hallAt(-4, 4.6)] }, // 地形格子 2 m，路要比畫出來的寬一點才會整條都平
  { name: "中正堂南角往藝術大樓", h: P_RED, poly: HEX_PATH2 },
  // 小路往操場那一側下樓梯到莊敬樓前門（比跑道低約 1 m），再沿樓前走到升旗台（跑道上方 3～4 階，面對篤行樓）
  { name: "莊敬樓前", h: 9, poly: ZJ_FRONT },
  { name: "莊敬樓前小廣場", h: 9, poly: ZJ_YARD },
  { name: "升旗台", h: 10.9, poly: FLAG_PAD },
  { name: "操場西側角落到擋土牆邊", h: 10, poly: [[-35.9, 47.3], [-39.3, 52.4], [-41.9, 56.6], [-44, 60], dmAt(-4, 5.4), dmAt(24, 5.4), bdAt(61.5, 6.6), [-13, 105], [-33, 90], [-41, 78], [-36, 66], [-31, 50]] },
  { name: "復興坡進操場的入口", h: 10, poly: [slAt(GATE_T[0], 4.5), slAt(GATE_T[1], 4.5), slAt(GATE_T[1], 9.5), slAt(GATE_T[0], 9.5)] },
  { name: "女生宿舍旁到科學館後面（低地柏油路）", h: LOW_H, poly: LOW_PAD },
  { name: "低地柏油路校界邊", h: LOW_H, poly: [bdAt(72, 1.5), bdAt(72, -2.5), bdAt(-1, -2.5), [-99, 77.7], [-97, 74], bdAt(0, 1.5)] },
  { name: "女生宿舍西端", h: LOW_H, poly: [[-100.5, 76.5], [-95.5, 64], [-91.5, 65], [-94, 77]] },
  { name: "司令台裡面", h: 10, final: true, poly: [[11.54, -1.26], [27.5, 9], [23.72, 14.88], [7.76, 4.62]] }, // 後面小路的高度不要鼓進台子裡
  { name: "跑道靠復興坡上段的一角", h: 10, final: true, poly: [slAt(2.7, 7.3), [-13, 12.8], [-8, 5.2], [-4, -0.9], [2.6, -2], [6.2, -5.4], rsAt(-0.4, -2.7), rsAt(-0.4, 4.2), [10.6, -1.2], [7.2, 4.4], [5, 10], [1, 11], [-8, 22], slAt(2.7, 12)] },
  { name: "升旗台地基", h: 10.9, final: true, poly: [fgAt(-0.4, 1.8), fgAt(22.4, 1.8), fgAt(22.4, 6.8), fgAt(19, 6.8), fgAt(19, 11.8), fgAt(4.6, 11.8), fgAt(4.6, 6.8), fgAt(2.9, 6.8), fgAt(2.9, 5.9), fgAt(-0.4, 5.9)] }, // 格子 2 m：背面往下掉，平台要多壓一圈才會整片平
  // 紅樓梯紅磚牆那一側往下通到地下會議室（只做外觀）
  // 12/12 照片「穿堂到敬業樓」：穿堂北口跟復興大樓一樓同高，出去要再爬一段樓梯才到中庭
  { name: "行政大樓門廊", h: 18, poly: [[-14.66, -26.28], [-8.74, -36.72], [-10.65, -37.8], [-16.57, -27.36]] },
  { name: "復興大樓北牆花臺西側", h: 20.1, final: true, poly: [nxAt(-7, -3), nxAt(24.4, -3), nxAt(24.4, NX_BED.w), nxAt(-7, NX_BED.w)] },
  { name: "復興大樓與水塔之間石板邊", h: 22.2, final: true, poly: [nxAt(-7, NX_BED.w), nxAt(24.4, NX_BED.w), nxAt(24.4, 8), nxAt(-7, 8)] },
  { name: "復興大樓北牆花臺", h: 20.1, final: true, poly: [nxAt(NX_BED.s0, -3), nxAt(82, -3), nxAt(82, NX_BED.w), nxAt(NX_BED.s0, NX_BED.w)] },
  { name: "復興大樓與敬業樓之間草坪邊", h: 22.2, final: true, poly: [nxAt(NX_BED.s0, NX_BED.w), nxAt(80, NX_BED.w), nxAt(80, 8), nxAt(NX_BED.s0, 8)] },
  { name: "穿堂北口", h: 20.1, poly: [nxAt(24.7, -6), nxAt(35.1, -6), nxAt(35.1, 1.6), nxAt(24.7, 1.6)] },
  { name: "敬業樓西端低地", h: 22.2, poly: [laneAt(-8, 4.7), laneAt(2.6, 4.7), laneAt(2.6, 9.5), laneAt(-8, 9.5)] },
  { name: "男宿後方棚子", h: 23.2, poly: [laneAt(LANE_TOP, -0.5), laneAt(30, -0.5), laneAt(30, 9), laneAt(LANE_TOP, 9)] },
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
  圖書館: { floor: 19.8, levels: 3 },      // 12/14 影片：平台（18.2）再上第二段 13 階才進館內
  行政大樓: { floor: 18, levels: 3 },     // 12/12 照片：門口 6 階、約跟雨遮同寬（石板廣場 17）
  中正堂: { floor: 10, top: 25.9, topRef: 18.9 },    // 南端一樓接操場，正門在西北側中正堂廣場那一層（12/12 廣場抬高 1.5，屋頂跟著抬，正面比例不變）
  司令台: { floor: 10, top: 14.2 },    // 操場北端跑道邊（layout-fix.js 加進來的）
  勤學樓: { floor: 15.35, levels: 3 },  // 12/14：入口塔門口比車道高 3 階（進樓樓梯當定位點）
  篤行樓: { floor: 12.6, levels: 4 },   // 北側走廊東端比人行道高 6 階
  自強樓: { floor: 10, levels: 4 },
  女生宿舍: { floor: 7.1, levels: 4 },
  莊敬樓: { floor: 9, levels: 3 },      // 12/14 影片 IMG_7094：前門比跑道低
  科學館: { floor: 6.5, levels: 5 },    // 比操場低一層
  藝術大樓: { floor: 8, levels: 7 },
};

/* ---------- 樓梯：a＝低的那一端、b＝高的那一端（中心線），w＝寬度 ---------- */
const STAIRS = [
  // 12/11 使用者：往校門移、依照片。從校門柏油地面走上石板廣場（rainbow＝彩色馬賽克），在白色拱形雕塑下方
  { name: "校門大階梯", a: [-26.3, -42.7], b: [-21.2, -39.75], ha: 14.9, hb: 17, w: 15, rainbow: true, n: 13, land: { k: 7, len: 1.3 } },
  // 12/11 司令台左端一路直上到中正堂門口廣場：兩道並排、中間隔矮牆（空拍影片）
  // 12/12 使用者照片（從操場往上拍）：一整道約 5 m 寬的磚紅色樓梯，中間一道淺藍色扶手分成左右兩半，階面有淺藍雲朵
  // 12/14 影片 IMG_7082：其實是 3 段、每段 14 階（每階約 18 cm），頂端接復興坡，再走一段坡上中正堂廣場；紅磚牆從第一個平台往上才有（下面那段旁邊是往地下會議室的樓梯）
  { name: "司令台旁長樓梯", a: rsAt(0, 0), b: rsAt(15.7, 0), ha: 10, hb: RED_H, w: 5.2, n: 42, lands: [{ k: 11, len: 1.4 }, { k: 27, len: 1.4 }], brick: true, clouds: true, railMid: 0x7cc3d6, brickWall: true,
    // 12/12 使用者：樓梯上的樹約 7 棵平均排在中正堂那一側（右手邊），其他在復興坡那一側
    treesR: ["507798", "507828", "507836", "507846", "507853", "507866", "507872"] },
  // 12/12 照片「圖書館與圖書館樓梯」＋空拍圖：第一段灰色樓梯（約 10 階、兩側石牆）在圖書館與行政大樓北角之間，上到圖書館前平台
  { name: "圖書館灰色樓梯", a: libAt(LIB_STAIR_S, 8.6), b: libAt(LIB_STAIR_S, 5.1), ha: 17, hb: 18.2, w: 4, n: 10 },
  // 第二段白色樓梯進圖書館（正對灰色樓梯）
  { name: "圖書館入口", a: libAt(LIB_STAIR_S, 2), b: libAt(LIB_STAIR_S, -1), ha: 18.2, hb: 19.8, w: 3.2, n: 13 },
  { name: "圖書館旁小路往中正堂廣場", a: libAt(35, 1.8), b: libAt(38.2, 1.8), ha: 18.2, hb: 18.9, w: 3, n: 6 },
  // 12/12 照片「穿堂到敬業樓」：7 階＋平台＋6 階，爬上中庭（12/16 使用者綠線：往右移、垂直牆面、跟正門樓梯一樣寬）
  { name: "穿堂北口往中庭", a: nxAt(29.9, 1.2), b: nxAt(29.9, 5.9), ha: 20.1, hb: 22.2, w: 9.8, n: 13, land: { k: 8, len: 1 } },  // 照片：排水溝那階＋7 階、平台、5 階
  // 12/12 使用者照片：從中正堂廣場上約 10 階進復興大樓穿堂（右側一道扶手、階面淺藍雲朵）
  // 12/14 使用者＋照片「復興大樓正面」：約 8 階，對正入口塔，兩側切齊入口塔牆面（寬 9.8 m）
  { name: "復興大樓穿堂南口", a: [34.21, -54.61], b: [35.32, -56.97], ha: 18.9, hb: 20.1, w: 9.8, n: 8, clouds: true, railR: true },
  { name: "敬業樓男宿通道藍色樓梯", a: laneAt(LANE_FOOT, 2.35), b: laneAt(LANE_TOP, 2.35), ha: 22.45, hb: 23.2, w: 4.4, n: 6, blue: true, noRail: true },
  { name: "藍色樓梯頂平面", a: laneAt(LANE_TOP - 0.02, 2.35), b: laneAt(LANE_TOP + 1, 2.35), ha: 23.2, hb: 23.2, w: 4.4, n: 1, hidden: true, flat: true, flush: true }, // 只用來走路（最上階和平台交接處）
  { name: "行政大樓門口", a: [-15.18, -33.47], b: [-13.61, -32.58], ha: 17, hb: 18, w: 12, n: 6, noRail: true },
  // 12/12 照片「圖書館側面」：靠行政大樓那一側的側門
  { name: "圖書館側門", a: [17.85, -45.06], b: [14.07, -47], ha: 18.9, hb: 19.3, w: 2.6, n: 3, land: { k: 3, len: 3.07 }, balustrade: true },  // 12/14 使用者：側門口只比中正堂廣場高 3 階；上去平平走進騎樓到門口
  // 12/14 影片 IMG_7086：勤學樓前車道貼擋土牆往北爬上行政大樓前石板地，只有靠車道那側一道金屬扶手
  // 12/15 使用者照片：貼著擋土牆的「人」字形樓梯，左右兩段各從車道往中間爬，中間頂端一小塊平台接行政大樓前石板地；外側各一道扶手
  { name: "勤學樓旁擋土牆樓梯", a: qxAt(QX_TOP[0] - 3.1, 1.15), b: qxAt(QX_TOP[0], 1.15), ha: 14.9, hb: 17, w: 1.8, n: 9, flat: true, flush: true, terrazzo: true, noRail: true }, // 12/15 照片：灰色磨石子、沒有欄杆
  { name: "人字形樓梯頂平台", a: qxAt(QX_TOP[0] - 0.05, 0.22), b: qxAt(QX_TOP[1] + 0.05, 0.22), ha: 17, hb: 17, w: 3.66, n: 1, hidden: true, flat: true, flush: true }, // 只用來走路（頂端那塊方形平面在 map-buildings 畫）
  { name: "勤學樓旁擋土牆樓梯（右段）", a: qxAt(QX_TOP[1] + 3.1, 1.15), b: qxAt(QX_TOP[1], 1.15), ha: 14.9, hb: 17, w: 1.8, n: 9, flat: true, flush: true, terrazzo: true, noRail: true },
  // 12/15 使用者：紅樓梯旁那道往地下會議室的窄樓梯是多做的，刪除
  { name: "小路往莊敬樓前門", a: zjAt(9.2, 1.6), b: zjAt(0.8, 1.6), ha: 9, hb: P_RED, w: 2.6, n: 20, land: { k: 10, len: 1.2 } },
  { name: "升旗台前長台階", a: fgAt(11, 0), b: fgAt(11, 1.8), ha: 10, hb: 10.9, w: 22, n: 5, noRail: true }, // 照片：整排灰綠色台階從跑道上去
  // 12/15 使用者截圖紅框：從平台後段左邊橫著往莊敬樓那頭下去（跟跑道平行，貼在前段背面）
  { name: "升旗台側樓梯", a: fgAt(0.5, 6.6), b: fgAt(4.8, 6.6), ha: 9, hb: 10.9, w: 1.8, n: 10, pink: true, noRail: true },
  // 平台上走路用的平面（不畫）：樓梯旁的格點壓低了，平台靠那一角要自己撐平
  // 篤行樓門口的入口：5 階灰色方磚台階，上面一塊平地接復興坡（路是斜的，平地是平的）
  { name: "復興坡進操場台階", a: slAt(6.25, 6.9), b: slAt(6.25, 5.3), ha: 10, hb: 10.7, w: 6.7, n: 5, noRail: true, flat: true, hidden: true, warp: gateH },
  { name: "復興坡入口柏油小路", a: slAt(2.4, 3.85), b: slAt(9.7, 3.85), ha: 10.7, hb: 10.7, w: 2.9, n: 1, hidden: true, flat: true, warp: gateH },
  { name: "紅樓梯平台轉小路平面", a: rsAt(4.1, 2.55), b: rsAt(4.1, 6), ha: P_RED, hb: P_RED, w: 1.8, n: 1, hidden: true, flat: true, flush: true }, // 地形格子 2 m 在樓梯邊會凹下去，走路用這片平面
  { name: "小路平面", a: hallAt(10.4, 2.45), b: hallAt(30, 2.45), ha: P_RED, hb: P_RED, w: 3.9, n: 1, hidden: true },
  { name: "升旗台前段", a: fgAt(0.1, 3.65), b: fgAt(21.9, 3.65), ha: 10.9, hb: 10.9, w: 3.6, n: 1, hidden: true },
  { name: "升旗台後段", a: fgAt(4.9, 7.8), b: fgAt(7.2, 7.8), ha: 10.9, hb: 10.9, w: 4.7, n: 1, hidden: true },
  // 12/14 使用者：進樓的樓梯當學生找樹的定位點（只做自強、篤行、勤學）
  // 12/14 對空拍圖：兩棟的走廊都在北側；樓梯從人行道沿走廊方向往西爬，上去就是一樓走廊東端
  { name: "自強樓入口", a: [-42.88, 37.74], b: [-45.76, 36.13], ha: 8.8, hb: 10, w: 2.2, n: 8, rails2: true, entry: "自強樓", corridor: true },
  { name: "篤行樓入口", a: [-28.14, 15.73], b: [-29.71, 14.86], ha: 11.7, hb: 12.6, w: 2.2, n: 6, rails2: true, canopy: true, entry: "篤行樓", corridor: true },
  { name: "勤學樓東翼走廊口", a: [-28.6, 0.42], b: [-27.75, -1.05], ha: 14.7, hb: 15.35, w: 2.4, n: 3, noRail: true }, // 12/14 影片：風雨走廊盡頭上 3 階進勤學樓東翼一樓走廊
  { name: "勤學樓入口", a: [-34.79, -24.83], b: [-35.22, -23.93], ha: 14.9, hb: 15.35, w: 3.6, n: 3, noRail: true, entry: "勤學樓" },
];

/* ---------- 坡道：沿折線一路升降的柏油路（[x, z, 高度]，w＝寬度）---------- */
// 12/12 使用者照片與說明：復興坡從停車場轉角（最低）往上，依序經過女生宿舍、自強樓、篤行樓（最陡）、勤學樓，
// 一路上到中正堂門口廣場才變平。各棟都在整平的台地上，用石砌擋土牆和幾階樓梯接到坡道。
const RAMPS = [
  // 12/14：紅樓梯頂（16.1）接在坡上，再往北爬一段才上中正堂廣場（18.9）
  { name: "勤學樓車道接復興坡", w: 6.5, pts: QX_LINK },
  { name: "行政大樓無障礙坡道", w: 3, pts: XZ_RAMP },
  { name: "男宿旁石板坡道", w: 4.8, pts: [[...laneAt(-12, 2.35), 22.2], [...laneAt(LANE_FOOT + 0.6, 2.35), 22.45]] },
  { name: "敬業樓後面往樂群樓", w: 4, pts: [[...laneAt(9, 7), 23.2], [...laneAt(9.8, 24), 22.2]] },
  { name: "復興坡", w: 6, pts: [[12.5, -29, 18.9], [10.3, -16.1, 16.9], [0, -9.8, 15.6], [-10, -6, 15.2], [-20, 9, 12.8], [-24.5, 18.33, 11.6], [...slAt(10, 0), GATE_LOW], [...slAt(16, 0), 9.92], [...slAt(24, 0), 9.05], [-41.75, 43.83, 8.39], [-44.2, 49, 7.9], [-46.3, 53.5, 7.51], [-47.3, 56.3, 7.28], [-48, 59, LOW_H]] },  // 12/14 篤行、自強這段往操場側移 1.5 m（對空拍圖）
  // 12/14 使用者：中正堂和復興大樓之間的路要讓角色走得過去：從中正堂廣場平平出去，再一路緩坡下到東邊（原本貼著中正堂牆腳、側邊很陡）
  { name: "中正堂與復興大樓之間", w: FX_WALK_D - FX_PLANTER_D, pts: [[...fxAt(-2, 6.6), 18.9], [...fxAt(8, 6.6), 18.9], [...fxAt(40, 6.6), 16.9], [...fxAt(54, 9), SIDE_H]] },
  // 12/14 影片 IMG_7084：側門往藝術大樓前是一條斜坡路，跟紅樓梯小路接的地方一樣高
  { name: "藝術大樓前坡道", w: 6, pts: [[...hkAt(23.7, 9.1), SIDE_H], [...hkAt(20, 8.8), SIDE_H], [79.6, -8.1, 14.5], [66.9, 24, P_RED], [62.9, 32.2, 12], [55, 53, 10.5], [48, 71, 9.2], [41, 89.8, 7.1], [35, 110, 5.26], [30.2, 127.4, 0]] },
];

// 12/14 影片 IMG_7078：復興坡靠操場那一側是跟路面同高的石板人行道＋花台，樹種在花台裡（從 (0,-9.8) 往下）
export const SLOPE_PTS = RAMPS.find((r) => r.name === "復興坡").pts.slice(2, -2); // 花台、人行道只到女宿路口前
export const PLANTER_OFF = 5;   // 花台中心離路中心幾公尺（操場那一側）
export function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], dx = q1[0] - q0[0], dz = q1[1] - q0[1], L = Math.hypot(dx, dz) || 1;
    return [+(p[0] + (dz / L) * d).toFixed(2), +(p[1] - (dx / L) * d).toFixed(2), ...p.slice(2)];
  });
}
RAMPS.push({ name: "復興坡花台", w: 4, pts: offsetLine([...SLOPE_PTS.slice(0, -1), [-45.4, 51.5, 7.7]], PLANTER_OFF) });

/* ---------- 穿堂：一樓挖空、可以走過去（a→b 橫穿整棟，w＝寬度）---------- */
const PASSAGES = [
  // 12/14 使用者：穿堂要對正入口塔（入口塔一樓整個打開、兩邊各一根 1.2 m 柱子），原本偏右約 1 m
  { bldg: "復興大樓", a: [35.06, -56.44], b: nxAt(29.9, 3), w: 8 },
];

/* ---------- 繞過去的東西（水塔、雕塑…）：[x, z, 半徑] ---------- */
export const WATER_TOWER = [34.5, -92];   // 實踐樓、復興大樓、男生宿舍的夾角（12/12 使用者指定）
export const SCULPTURE = [-16, 9.1];      // 復興坡裝置藝術：靠操場那一側、路邊樹列的空隙裡（12/12 使用者：鐵樹那裡留空，不要有樹）
export const GUARD = [-27.2, -55.2];      // 校門警衛亭
export const ARCH = [-20.1, -33.6]; // 行政大樓前的白色拱形裝置藝術（12/16 使用者：面對行政大樓往左移，讓出往人字梯的通道）
const SOLID = [[...WATER_TOWER, 2.6], [...ARCH, 1.8], [...SCULPTURE, 0.9], [...GUARD, 1.8]];
// 走不過去的長條（多邊形）：人字形樓梯朝車道那面是實心三角牆，只能從兩端的第一階上去
const stripOf = (p, q, w = 0.6) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], g = (s, d) => [p[0] + u[0] * s - u[1] * d, p[1] + u[1] * s + u[0] * d]; return [g(0, -w), g(L, -w), g(L, w), g(0, w)]; };
const WALLS = [...SIDE.wall.slice(1).map((q, i) => stripOf(SIDE.wall[i], q)), stripOf(SIDE.W0, SIDE.GR), SIDE.nook, stripOf(SIDE.nook[0], SIDE.nook[1], 0.4), stripOf(fxAt(54, 11.3), SIDE.AR), stripOf(SIDE.AR, SIDE.AL), stripOf(SIDE.AL, SIDE.fence[0]), stripOf(...SIDE.fence), // 東側門：高牆、牌子牆、花台、石柱、伸縮門、鐵欄杆
  [qxAt(QX_TOP[0] - 2.4, 1.95), qxAt(QX_TOP[1] + 2.4, 1.95), qxAt(QX_TOP[1] + 2.4, 3.1), qxAt(QX_TOP[0] - 2.4, 3.1)], QX_BED, ...PLANTERS.map((p) => [...p.rim, ...p.inner]),
  // 弧形擋土牆本身：只有人字梯頂平台那個開口能過（最後接復興坡、高低差變小的地方不擋）
  ...QX_CURVE.slice(1).flatMap((q, i) => { const p = QX_CURVE[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], s = ((p[0] + q[0]) / 2 + 25.9) * 0.8153 + ((p[1] + q[1]) / 2 + 21.2) * 0.5791, g = (a, d) => [p[0] + u[0] * a - u[1] * d, p[1] + u[1] * a + u[0] * d]; return p[1] > -22 && s > 2.4 && s < 10.8 ? [] : [[g(-0.1, -1.1), g(L + 0.1, -1.1), g(L + 0.1, 0.25), g(-0.1, 0.25)]]; }),
  ...[[2.4, QX_TOP[0] - 0.1], [QX_TOP[1] + 0.1, 10.8]].map(([a, b]) => [qxAt(a, -1.2), qxAt(b, -1.2), qxAt(b, 0.22), qxAt(a, 0.22)]),
  ...[-2.4, 2.4].map((d) => stripOf(libAt(LIB_STAIR_S + d, 8), libAt(LIB_STAIR_S + d, 5), 0.6)), // 圖書館灰色樓梯兩側石牆：不能從旁邊跨上去
  // 12/16 使用者：大紅樓梯兩側擋起來，只能從上下兩端走；靠中正堂那側第一個平台留開口（轉進司令台後方小路）
  [rsAt(-0.2, -4), rsAt(15.9, -4), rsAt(15.9, -2.65), rsAt(-0.2, -2.65)],
  [rsAt(-0.2, 2.65), rsAt(3.1, 2.65), rsAt(3.1, 4.9), rsAt(-0.2, 4.9)], [rsAt(5, 2.65), rsAt(15.9, 2.65), rsAt(15.9, 4.9), rsAt(5, 4.9)],
  [rsAt(0.4, 4), rsAt(0.4, 5.5), [12.2, -0.9], [11, -1.8]], // 樓梯腳右邊的石牆
  ...[[23.9, 25.05], [34.75, 35.9]].map(([a, b]) => [nxAt(a, -0.5), nxAt(b, -0.5), nxAt(b, 5.3), nxAt(a, 5.3)]), // 穿堂北口樓梯兩側擋土牆
  [nxAt(35, -0.5), nxAt(81, -0.5), nxAt(81, NX_BED.w + 0.6), nxAt(35, NX_BED.w + 0.6)], // 北牆低地花臺
  [nxAt(-7.5, -0.5), nxAt(24.8, -0.5), nxAt(24.8, NX_BED.w + 0.6), nxAt(-7.5, NX_BED.w + 0.6)], // 西側
  // 12/16 藍色樓梯旁：花台和敬業樓之間的低地、平台邊的石牆、男宿圍牆、棚子的木格柵
  [laneAt(-4.2, 4.8), laneAt(4.1, 4.8), laneAt(4.1, 9), laneAt(-4.2, 9)], [laneAt(1, 4.4), laneAt(4.9, 4.4), laneAt(4.9, 9), laneAt(1, 9)], [laneAt(-6.8, 0.25), laneAt(0, 0.25), laneAt(2.2, -16.95), laneAt(-5.4, -16.95), laneAt(-5.4, -9.4), laneAt(-6.1, -9.4), laneAt(-6.1, -4.75), laneAt(-6.8, -4.75)] /* 男宿圍牆內（外賓止步） */, [laneAt(6, -0.6), laneAt(7.3, -0.6), laneAt(7.3, 3.9), laneAt(6, 3.9)],
  // 升旗台：前段背牆、左端、後段左牆（只留側樓梯的口）
  [fgAt(-0.6, 4.5), fgAt(4.4, 4.5), fgAt(4.4, 5.8), fgAt(-0.6, 5.8)], [fgAt(-0.9, 1.6), fgAt(0.5, 1.6), fgAt(0.5, 5.8), fgAt(-0.9, 5.8)], [fgAt(4, 7.6), fgAt(5.4, 7.6), fgAt(5.4, 10.8), fgAt(4, 10.8)],
  [fgAt(17.4, 4.7), fgAt(22.9, 4.7), fgAt(22.9, 6.1), fgAt(17.4, 6.1)], [fgAt(21.5, 1.6), fgAt(22.9, 1.6), fgAt(22.9, 6.1), fgAt(21.5, 6.1)], // 前段右端
  // 黃線圍欄：每段 1.5 m 寬的長條（導航一格 1 m，太窄會從對角穿過去）
  ...[ZJ_FENCE, LOW_WALL, SLOPE_UP, SLOPE_DN, ...DORM_WALL, [slAt(9.9, 5.6), slAt(12.6, 5.6)], [slAt(18, 6.2), slAt(19.6, 6.2)], [slAt(2.5, 4.9), slAt(2.5, 7)]].flatMap((line) => line.slice(1).map((q, i) => { const p = line[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], g = (s, d) => [p[0] + u[0] * s - u[1] * d, p[1] + u[1] * s + u[0] * d]; return [g(-0.4, -0.75), g(L + 0.4, -0.75), g(L + 0.4, 0.75), g(-0.4, 0.75)]; }))];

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
  [105, -29, 3], [95, -19, 0.1], [88, -13, 0], // 東側門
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
  // 路面高度＝整條中心線上最近那一點的高度：轉折處才不會一階一階
  const rampH = (pts, x, z) => {
    let b = Infinity, h = 0;
    for (let i = 0; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))), d = Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t); if (d < b) { b = d; h = lift(p[2]) + (lift(q[2]) - lift(p[2])) * t; } }
    return h;
  };
  RAMPS.forEach((r) => {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], q = rectOf([ax, az], [bx, bz], r.w);
      // 兩端各多鋪半個路寬，轉彎處才不會缺一角
      const ext = rectOf([ax - q.ux * r.w / 2, az - q.uz * r.w / 2], [bx + q.ux * r.w / 2, bz + q.uz * r.w / 2], r.w);
      raster(ext.poly, (k, x, z) => { H[k] = rampH(r.pts, x, z); fix[k] = 1; });
    }
  });
  PADS.forEach((p) => (p.hAt ? raster(p.poly, (k, x, z) => { H[k] = p.hAt(x, z); fix[k] = 1; }) : setPad(p.poly, lift(p.h))));
  C.buildings.forEach((b) => setPad(b.poly, b.floor));
  const stairs = STAIRS.map((s) => {
    const r = rectOf(s.a, s.b, s.w);
    const st = { ...s, ...r, ha: lift(s.ha), hb: lift(s.hb) };
    raster(r.poly, (k, x, z) => { H[k] = stairH(st, x, z); fix[k] = 1; });
    return st;
  });
  function stairH(s, x, z) {
    if (s.warp) return s.warp(x, z);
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
  stairs.filter((s) => !s.flat).forEach((s) => {
    const at = (t) => [s.a[0] + s.ux * t, s.a[1] + s.uz * t];
    raster(rectOf(at(-2.4), at(0.8), s.w + 5).poly, (k) => { H[k] = Math.min(H[k], s.ha); });
    raster(s.poly, (k, x, z) => { H[k] = Math.min(H[k], Math.max(s.ha - 0.05, stairH(s, x, z) - ((x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz < s.L / 2 ? 0.8 : 0.1))); });
  });
  // 磨石子人字形樓梯正面是實心三角牆：樓梯底下的格點壓回車道高度，不然 2 m 格子會在車道上鼓一個包、把三角牆埋掉
  stairs.filter((s) => s.terrazzo).forEach((s) => raster(s.poly, (k) => { H[k] = Math.min(H[k], s.ha); }));
  raster([qxAt(-1, 0.1), qxAt(14, 0.1), qxAt(14, 4.5), qxAt(-1, 4.5)], (k) => { H[k] = Math.min(H[k], lift(14.9)); }); // 人字梯頂平台底下也是
  // 勤學樓入口 3 階：台階底下和門內的格點也壓回車道高度，入口塔牆腳的柏油才不會鼓起來（台階上走路用 stairH，不受影響）
  stairs.filter((s) => s.entry === "勤學樓").forEach((s) => raster(rectOf([s.a[0] - s.ux, s.a[1] - s.uz], [s.a[0] + s.ux * 3.5, s.a[1] + s.uz * 3.5], s.w + 4).poly, (k) => { H[k] = Math.min(H[k], s.ha); }));
  // final 的平台最後再壓一次：不被樓梯腳下壓低、中正堂牆邊補高度蓋掉（司令台後方小路要一路平）
  PADS.filter((p) => p.final).forEach((p) => raster(p.poly, (k) => { H[k] = lift(p.h); }));
  // 升旗台側樓梯底下和旁邊的格點壓回莊敬樓前的高度，地形才不會從階梯冒出來（平台那一角另外畫一片平的）
  raster([fgAt(-1.8, 3.6), fgAt(4.3, 3.6), fgAt(4.3, 10.6), fgAt(-1.8, 8.6)], (k) => { H[k] = Math.min(H[k], lift(9)); });
  // 小路圍欄外面壓平到操場高度（高低差由圍欄底下的牆擋住），跑道角落才不會翹起來
  raster([hallAt(11, 2.7), hallAt(27.6, 2.7), hallAt(26.6, 5), hallAt(24, 10), hallAt(11, 10)], (k) => { H[k] = Math.min(H[k], lift(10)); });
  raster([slAt(2.4, 4.9), slAt(10, 4.9), slAt(10, 9.5), slAt(2.4, 9.5)], (k) => { H[k] = Math.min(H[k], lift(10)); }); // 入口台階底下
  // 前長台階底下和平台前緣的格點壓回跑道高度，跑道才不會從台階腳冒出來
  raster([fgAt(-1, -0.5), fgAt(23, -0.5), fgAt(23, 3.4), fgAt(-1, 3.4)], (k) => { H[k] = Math.min(H[k], lift(10)); });

  /* ---------- 查詢 ---------- */
  const onStair = (x, z, pad = 0) => {
    for (const s of stairs) {
      const t = (x - s.a[0]) * s.ux + (z - s.a[1]) * s.uz;
      const n = Math.abs(-(x - s.a[0]) * s.uz + (z - s.a[1]) * s.ux);
      if (t >= -pad && t <= s.L + pad && n <= s.w / 2 + pad) return s;
    }
    return null;
  };
  /* 沿擋土牆把地形切一刀：格子 2 m 一格，牆兩側的高低差會糊成斜坡（牆腳鼓起、牆後凹陷）。
     離牆 3.4 m 以內改用「往自己那一側退 3.4 m」的高度，兩側就各自平平地貼到牆邊。 */
  const CUTS = [[...SLOPE_DN, ...LOW_WALL.slice(1, 4)], [rsAt(15.6, -2.95), rsAt(0, -2.95), ...SLOPE_UP.slice(1, -1), slAt(2.5, 7.2), slAt(2.5, 4.5)], Object.assign(QX_CURVE.slice(), { band: 2.4 }), Object.assign([...QX_BED_IN.slice(2), QX_CURVE[0]], { band: 1.7 }), Object.assign(RED_WALL.slice(), { band: 2.4 }), Object.assign([[11.54, -1.26], [27.5, 9]], { band: 3.2 }) /* 司令台背牆：後面的小路不要鼓進台子裡 */, Object.assign([fxAt(0.5, FX_PLANTER_D), fxAt(FX_END, FX_PLANTER_D), fxAt(FX_END, 0)], { band: 2.4 }), [laneAt(3.92, -0.6), laneAt(3.92, 9)], [nxAt(35.15, NX_BED.w), nxAt(82, NX_BED.w)], [nxAt(-8, NX_BED.w), nxAt(24.65, NX_BED.w)], ...[24.65, 35.15].map((s) => Object.assign([nxAt(s, -3.6), nxAt(s, 6.1)], { band: 2.4 }))], BAND = 3.4, cutCell = new Uint8Array(N);
  const cutFind = (x, z) => {
    let b = null;
    CUTS.forEach((L) => { for (let i = 0; i < L.length - 1; i++) {
      const p = L[i], q = L[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), t0 = ((x - p[0]) * dx + (z - p[1]) * dz) / (len * len);
      if ((i === 0 && t0 < 0) || (i === L.length - 2 && t0 > 1)) continue; // 兩端以外不切
      const t = Math.max(0, Math.min(1, t0)), c = [p[0] + dx * t, p[1] + dz * t], d = Math.hypot(x - c[0], z - c[1]), pr = ((x - p[0]) * -dz + (z - p[1]) * dx) / len;
      if (!b || d < b.d - 1e-4 || (d < b.d + 1e-4 && Math.abs(pr) > Math.abs(b.pr))) b = { d, pr, c, n: [-dz / len, dx / len], band: L.band || BAND };
    } });
    return b;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const b = cutFind(px(i) + 1, pz(j) + 1); if (b && b.d < BAND + 1.5) cutCell[j * nx + i] = 1; }
  const cutAt = (x, z) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL); return i >= 0 && j >= 0 && i < nx && j < nz && cutCell[j * nx + i] ? cutFind(x, z) : null; };
  /** 靠牆某一側（s＝1 或 -1）的高度 */
  const cutH = (b, x, z, s) => { const same = Math.sign(b.pr) === s && b.d > 0.15, n = same ? [(x - b.c[0]) / b.d, (z - b.c[1]) / b.d] : [b.n[0] * s, b.n[1] * s]; return rawH(b.c[0] + n[0] * b.band, b.c[1] + n[1] * b.band); };
  function gridH(x, z) {
    const b = cutAt(x, z);
    return b && b.d < b.band ? cutH(b, x, z, b.pr >= 0 ? 1 : -1) : rawH(x, z);
  }
  function rawH(x, z) {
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
  const steep = (x, z) => SOLID.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || WALLS.some((p) => pointInPoly(x, z, p)) || !onStair(x, z, 0.6) && slope(x, z) > STEEP;
  /** 多邊形範圍內地面最低點（建築的地基從這裡蓋起） */
  function baseOf(poly) {
    let m = Infinity;
    poly.forEach(([x, z]) => { m = Math.min(m, gridH(x, z)); });
    raster(poly, (k) => { m = Math.min(m, H[k]); });
    return m;
  }

  return { cutAt, cutH, h, gridH, slope, steep, onStair, baseOf, stairs, passages, pads: PADS, inPassage, yards: [SIDE_PAD], far: H_FAR, grid: { x0, z0, cell: CELL, nx, nz, H, inside } };
}
