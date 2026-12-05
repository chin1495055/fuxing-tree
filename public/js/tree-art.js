// 圖鑑的 Q 版樹插圖：依每種樹的外型特徵，用程式畫成 SVG（2026-12-05）。
// 風格跟地圖一致：粗黑描邊、高彩度、樹有表情（醒著＝已認識、睡著＝還沒認識）。
// 之後若改用 AI 生圖，只要讓 treeArt() 對有圖檔的樹種回傳 <img> 即可，其他地方不用改。
//
// ⚠ 特徵是依一般圖鑑的描述整理，請生物老師核對（尤其花色、果實、葉形）。

const INK = "#222";

/* ---------- 每種樹的外型特徵 ----------
   s：樹形（見下方 SHAPES）
   leaf：葉色；crown：樹冠整體換色（開花滿樹時用）
   fl：花 [樣式, 顏色, 數量]；fr：果 [樣式, 顏色, 數量]
   樣式：dot 小花、tiny 細碎小花、bell 朝下鐘形花、big 五瓣大花、trumpet 喇叭花、spray 花簇、slender 細長花瓣、
         starleaf 星形紅葉、leafred 轉紅的葉、ball 圓果、mango 芒果、cluster 成串小果、lantern 燈籠蒴果、starfruit 楊桃、podo 羅漢松果 */
export const TRAITS = {
  "七里香/月橘": { s: "shrub", leaf: "#4fbf5a", fl: ["dot", "#ffffff", 8], fr: ["ball", "#ff5a3c", 3], note: "白色小花很香，果實紅色" },
  "大王椰子": { s: "palm", leaf: "#6fcf5a", trunk: "#d9d4c8", shaft: true, note: "灰白樹幹中段膨大，頂端有一段綠色葉鞘" },
  "大葉桉/尤加利樹": { s: "euc", leaf: "#8fc4a0", note: "高大、樹皮片狀剝落，葉偏灰綠" },
  "小葉南洋杉": { s: "araucaria", leaf: "#2f9a5a", note: "枝條一層層水平輪生，像寶塔" },
  "山黃梔/梔子花": { s: "shrub", leaf: "#3fae55", fl: ["big", "#ffffff", 4], fr: ["ball", "#ff9a2a", 2], note: "白色大花很香，果實橙色" },
  "山櫻花": { s: "round", leaf: "#7fd45a", crown: "#ffa8c4", fl: ["bell", "#ff3f7f", 10], note: "桃紅色鐘形花朝下開" },
  "木棉": { s: "tiers", leaf: "#86c95a", fl: ["big", "#ff6a2a", 7], note: "枝條水平分層，橙紅色大花" },
  "木賊葉木麻黃": { s: "casuarina", leaf: "#6f9f6a", note: "細長下垂的枝條像松針" },
  "水柳": { s: "weeping", leaf: "#9cd46a", note: "枝條柔軟下垂" },
  "白玉蘭/玉蘭花": { s: "oval", leaf: "#5fc45a", fl: ["slender", "#ffffff", 6], note: "白色細長花瓣，很香" },
  "芒果/芒果樹": { s: "dome", leaf: "#3fa64f", fr: ["mango", "#ffc23d", 5], note: "樹冠濃密，夏天結芒果" },
  "亞歷山大椰子": { s: "palm", leaf: "#7fd45a", trunk: "#cfc9bb", shaft: true, fr: ["cluster", "#e8402a", 2], note: "樹幹有環紋，果實紅色成串" },
  "垂榕": { s: "round", leaf: "#3fae4f", droop: true, note: "小枝下垂、葉子小而亮" },
  "柚子": { s: "round", leaf: "#3fa64f", fr: ["ball", "#d8e65a", 3], fruitR: 7, note: "大大的黃綠色柚子" },
  "美人樹": { s: "bottle", leaf: "#7fcf5a", fl: ["big", "#ff8fc0", 6], note: "綠色樹幹中段膨大、有瘤刺，粉紅花" },
  "茄冬/重陽木": { s: "dome", leaf: "#4fb45a", fr: ["cluster", "#b07a4a", 4], note: "三出複葉，褐色小果成串" },
  "旅人蕉": { s: "fan", leaf: "#6fcf6a", note: "大葉片排成一面扇子" },
  "桂花": { s: "oval", leaf: "#3f9f55", fl: ["tiny", "#fff3b0", 14], note: "細碎的淡黃白小花，很香" },
  "烏桕": { s: "round", leaf: "#7fd45a", fl: ["leafred", "#ff5a3c", 6], fr: ["ball", "#ffffff", 5], fruitR: 2.4, note: "菱形葉秋冬轉紅，種子白色" },
  "馬拉巴栗": { s: "pachira", leaf: "#4fbf5a", note: "掌狀複葉，樹幹常被編成辮子" },
  "側柏": { s: "cone", leaf: "#3f9f6a", note: "鱗片狀小葉，樹形像圓錐" },
  "黃椰子": { s: "palmclump", leaf: "#b5dc5a", trunk: "#e8d36a", note: "叢生，莖和葉柄偏黃" },
  "提琴葉榕": { s: "bigleaf", leaf: "#3fa64f", note: "大葉片形狀像小提琴" },
  "黑板樹": { s: "tiers", leaf: "#3fae55", tall: true, note: "高大，枝條一層層輪生" },
  "楊桃": { s: "round", leaf: "#5fc45a", fr: ["starfruit", "#ffd23f", 4], note: "果實切開是星形" },
  "楓香": { s: "oval", leaf: "#7fd45a", fl: ["starleaf", "#ff7a3c", 6], note: "葉子像星星，秋冬轉紅黃" },
  "榕樹": { s: "banyan", leaf: "#3fae4f", note: "垂下氣生根" },
  "構樹": { s: "round", leaf: "#6fcf5a", fr: ["ball", "#ff6a2a", 5], fruitR: 3.6, note: "橘紅色毛球狀果實" },
  "臺灣朴樹/石朴": { s: "dome", leaf: "#6fc45a", fr: ["ball", "#ff9a3c", 6], fruitR: 2.4, note: "小小的橙色核果" },
  "臺灣欒樹": { s: "round", leaf: "#7fcf5a", fl: ["dot", "#ffd23f", 8], fr: ["lantern", "#ff6f8a", 5], note: "黃花之後結出紅色燈籠般的蒴果" },
  "鳳凰木": { s: "umbrella", leaf: "#7fd45a", fl: ["spray", "#ff3b2a", 9], note: "樹冠像大傘，初夏滿樹紅花" },
  "樟樹": { s: "dome", leaf: "#7fd45a", note: "樹冠寬大，葉揉碎有樟腦香" },
  "龍柏": { s: "flame", leaf: "#2f8f5a", note: "樹形扭轉向上，像一團火焰" },
  "龍眼": { s: "dome", leaf: "#3f9a4f", fr: ["cluster", "#c99a5a", 4], note: "夏天結一串串褐色龍眼" },
  "濕地松": { s: "pine", leaf: "#3f8f55", note: "長長的針葉一簇簇長在枝端" },
  "叢立孔雀椰子": { s: "palmclump", leaf: "#4fbf5a", trunk: "#b9b39f", fishtail: true, note: "叢生，小葉像魚尾" },
  "羅比親王海棗": { s: "phoenix", leaf: "#6fcf5a", note: "樹幹矮，羽狀葉細緻下垂" },
  "欖仁樹": { s: "tiers", leaf: "#4fbf5a", fl: ["leafred", "#ff5a3c", 5], note: "枝條分層像寶塔，大葉冬天轉紅" },
  "大葉釣樟/大香葉樹": { s: "oval", leaf: "#4fae55", note: "常綠喬木，葉子有香氣" },
  "大葉羅漢松/羅漢松": { s: "cone", leaf: "#3f9f55", fr: ["podo", "#a05ac8", 3], note: "種子下有紫紅色的「羅漢」肚子" },
  "山茶花": { s: "shrub", leaf: "#2f9a4f", fl: ["big", "#ff3b5c", 5], note: "冬春開紅色大花" },
  "血桐": { s: "roundleaf", leaf: "#6fcf5a", note: "大大的圓葉，葉柄長在葉片中間" },
  "香龍血樹/巴西鐵樹": { s: "dracaena", leaf: "#7fd45a", stripe: "#e8e65a", note: "長條葉一叢叢長在莖頂，葉有黃色條紋" },
  "桃樹/桃子": { s: "round", leaf: "#7fd45a", crown: "#ffc2d6", fl: ["big", "#ff8fb0", 6], note: "春天開粉紅花" },
  "琉球女貞/日本女貞": { s: "oval", leaf: "#3f9f55", fl: ["tiny", "#ffffff", 12], note: "白色小花成簇" },
  "茶梅": { s: "shrub", leaf: "#2f9a4f", fl: ["big", "#ff6fa0", 5], note: "秋冬開粉紅花" },
  "檸檬": { s: "shrub", leaf: "#4fbf5a", fr: ["mango", "#ffe14a", 4], note: "黃色橢圓果實" },
  "風鈴木": { s: "round", leaf: "#7fd45a", crown: "#ffd84a", fl: ["trumpet", "#ffb81a", 8], note: "春天滿樹黃色喇叭花" },
  "金桔/金橘": { s: "shrub", leaf: "#3fae55", fr: ["ball", "#ff9a1a", 7], fruitR: 2.8, note: "小小的橙色果實" },
  "金露花": { s: "shrub", leaf: "#6fcf5a", fl: ["dot", "#8a6fe0", 8], fr: ["ball", "#ffc23d", 5], fruitR: 2.2, note: "紫色小花，金黃色小果" },
};

/* ---------- 小工具 ---------- */
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const n1 = (v) => Math.round(v * 10) / 10;

// 一團圓球：先畫大一圈的黑球、再畫彩色球，重疊處不會有黑線，整團只有外框
function bubbles(list, fill, hl = true) {
  const black = list.map(([x, y, r]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r + 3)}"/>`).join("");
  const color = list.map(([x, y, r]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}"/>`).join("");
  let s = `<g fill="${INK}">${black}</g><g fill="${fill}">${color}</g>`;
  if (hl) {
    const [x, y, r] = list[0];
    s += `<path d="M${n1(x - r * 0.62)} ${n1(y - r * 0.2)}Q${n1(x - r * 0.45)} ${n1(y - r * 0.7)} ${n1(x + r * 0.05)} ${n1(y - r * 0.78)}" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".75"/>`;
  }
  return s;
}
function trunk(x, y1, y2, w1, w2, color = "#c98a5a") {
  return `<path d="M${n1(x - w2 / 2)} ${y2}L${n1(x - w1 / 2)} ${y1}L${n1(x + w1 / 2)} ${y1}L${n1(x + w2 / 2)} ${y2}Z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
}
// 粗線條（先黑後彩，看起來像描邊的粗線）
function fatLine(d, color, w = 5) {
  return `<path d="${d}" stroke="${INK}" stroke-width="${w + 3.5}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
}
const ground = `<ellipse cx="60" cy="106" rx="36" ry="6" fill="#9fe07a" stroke="${INK}" stroke-width="3"/>`;
// 在幾顆圓球裡隨機挑點（避開臉的位置），用來放花和果
function pointsIn(list, n, r, face) {
  const out = [];
  for (let k = 0; out.length < n && k < n * 40; k++) {
    const [x, y, R] = list[Math.floor(r() * list.length)];
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (R - 3);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (face && Math.abs(px - face[0]) < 17 * face[2] && Math.abs(py - face[1]) < 12 * face[2]) continue;
    if (out.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 7)) continue;
    out.push([px, py]);
  }
  return out;
}

/* ---------- 花、果 ---------- */
function deco(kind, color, x, y, r, size) {
  const X = n1(x), Y = n1(y);
  const st = `stroke="${INK}" stroke-width="1.6"`;
  switch (kind) {
    case "dot": return `<circle cx="${X}" cy="${Y}" r="2.6" fill="${color}" ${st}/>`;
    case "tiny": return `<circle cx="${X}" cy="${Y}" r="1.7" fill="${color}" stroke="${INK}" stroke-width="1"/>`;
    case "bell": return `<path d="M${X} ${n1(y - 4)}V${Y}" stroke="#6b4a3a" stroke-width="1.4"/><path d="M${n1(x - 3)} ${Y}Q${X} ${n1(y - 2)} ${n1(x + 3)} ${Y}L${n1(x + 4)} ${n1(y + 5)}Q${X} ${n1(y + 7)} ${n1(x - 4)} ${n1(y + 5)}Z" fill="${color}" ${st} stroke-linejoin="round"/>`;
    case "big": {
      let s = "";
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; s += `<circle cx="${n1(x + Math.cos(a) * 2.8)}" cy="${n1(y + Math.sin(a) * 2.8)}" r="2.7"/>`; }
      return `<g fill="${color}" ${st}>${s}</g><circle cx="${X}" cy="${Y}" r="1.6" fill="#ffd23f"/>`;
    }
    case "trumpet": { const a = n1(r() * 60 - 30); return `<g transform="translate(${X} ${Y}) rotate(${a})"><path d="M0 -5L-1.5 1Q-4 4 0 5Q4 4 1.5 1Z" fill="${color}" ${st} stroke-linejoin="round"/></g>`; }
    case "spray": return `<g fill="${color}" ${st}><circle cx="${n1(x - 2.5)}" cy="${n1(y + 1)}" r="2.3"/><circle cx="${n1(x + 2.5)}" cy="${n1(y + 1)}" r="2.3"/><circle cx="${X}" cy="${n1(y - 2.2)}" r="2.3"/></g>`;
    case "slender": return `<g fill="${color}" ${st}>${[-35, 0, 35].map((d) => `<ellipse cx="${X}" cy="${n1(y - 3)}" rx="1.4" ry="4" transform="rotate(${d} ${X} ${Y})"/>`).join("")}</g>`;
    case "starleaf": {
      let d = "";
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 2 : 4.6; d += `${i ? "L" : "M"}${n1(x + Math.cos(a) * rr)} ${n1(y + Math.sin(a) * rr)}`; }
      return `<path d="${d}Z" fill="${color}" ${st} stroke-linejoin="round"/>`;
    }
    case "leafred": return `<ellipse cx="${X}" cy="${Y}" rx="2.4" ry="4" fill="${color}" ${st} transform="rotate(${n1(r() * 90 - 45)} ${X} ${Y})"/>`;
    case "ball": return `<circle cx="${X}" cy="${Y}" r="${size}" fill="${color}" ${st}/><circle cx="${n1(x - size * 0.35)}" cy="${n1(y - size * 0.35)}" r="${n1(size * 0.28)}" fill="#fff" opacity=".7"/>`;
    case "mango": return `<ellipse cx="${X}" cy="${Y}" rx="3" ry="4.4" fill="${color}" ${st} transform="rotate(${n1(r() * 40 - 20)} ${X} ${Y})"/>`;
    case "cluster": return `<g fill="${color}" ${st}><circle cx="${n1(x - 2.4)}" cy="${Y}" r="2.2"/><circle cx="${n1(x + 2.4)}" cy="${Y}" r="2.2"/><circle cx="${X}" cy="${n1(y + 3.4)}" r="2.2"/></g>`;
    case "lantern": return `<path d="M${X} ${n1(y - 4.5)}Q${n1(x + 5)} ${n1(y - 1)} ${n1(x + 3)} ${n1(y + 3.5)}Q${X} ${n1(y + 5)} ${n1(x - 3)} ${n1(y + 3.5)}Q${n1(x - 5)} ${n1(y - 1)} ${X} ${n1(y - 4.5)}Z" fill="${color}" ${st} stroke-linejoin="round"/>`;
    case "starfruit": {
      let d = "";
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 2.4 : 4.4; d += `${i ? "L" : "M"}${n1(x + Math.cos(a) * rr)} ${n1(y + Math.sin(a) * rr)}`; }
      return `<path d="${d}Z" fill="${color}" ${st} stroke-linejoin="round"/>`;
    }
    case "podo": return `<circle cx="${X}" cy="${n1(y + 2)}" r="2.8" fill="${color}" ${st}/><circle cx="${X}" cy="${n1(y - 2.6)}" r="2.2" fill="#7fcf5a" ${st}/>`;
    default: return "";
  }
}

/* ---------- 表情 ----------
   醒著 4 種（微笑、張嘴笑、瞇眼笑、眨眼）；睡著 2 種（閉眼、閉眼＋zz）。跟地圖上的樹臉一致。 */
function face(x, y, s, awake, k, narrow = false) {
  // narrow：臉長在細樹幹上，眼睛和腮紅往中間靠
  const ex = narrow ? 5.2 : 8, bx = narrow ? 8.5 : 13;
  const e = (ex) => `<ellipse cx="${n1(ex)}" cy="${n1(y)}" rx="${n1(2.4 * s)}" ry="${n1(3.3 * s)}" fill="${INK}"/><circle cx="${n1(ex + 0.9 * s)}" cy="${n1(y - 1.3 * s)}" r="${n1(1 * s)}" fill="#fff"/>`;
  const happy = (ex) => `<path d="M${n1(ex - 3 * s)} ${n1(y + 1 * s)}Q${n1(ex)} ${n1(y - 3.2 * s)} ${n1(ex + 3 * s)} ${n1(y + 1 * s)}" stroke="${INK}" stroke-width="${n1(2 * s)}" fill="none" stroke-linecap="round"/>`;
  const sleep = (ex) => `<path d="M${n1(ex - 3 * s)} ${n1(y - 1 * s)}Q${n1(ex)} ${n1(y + 2.6 * s)} ${n1(ex + 3 * s)} ${n1(y - 1 * s)}" stroke="${INK}" stroke-width="${n1(1.9 * s)}" fill="none" stroke-linecap="round"/>`;
  const L = x - ex * s, R = x + ex * s;
  const blush = (o) => `<ellipse cx="${n1(x - bx * s)}" cy="${n1(y + 4 * s)}" rx="${n1((narrow ? 2.4 : 3.2) * s)}" ry="${n1(2 * s)}" fill="#ff8fa8" opacity="${o}"/><ellipse cx="${n1(x + bx * s)}" cy="${n1(y + 4 * s)}" rx="${n1((narrow ? 2.4 : 3.2) * s)}" ry="${n1(2 * s)}" fill="#ff8fa8" opacity="${o}"/>`;
  if (!awake) {
    let z = "";
    if (k % 2) z = `<g font-family="sans-serif" font-weight="700" fill="#fff" stroke="${INK}" stroke-width="${n1(1.2 * s)}" paint-order="stroke"><text x="${n1(x + 12 * s)}" y="${n1(y - 7 * s)}" font-size="${n1(7 * s)}">z</text><text x="${n1(x + 17 * s)}" y="${n1(y - 13 * s)}" font-size="${n1(9 * s)}">z</text></g>`;
    return sleep(L) + sleep(R) + blush(0.5) + `<ellipse cx="${n1(x)}" cy="${n1(y + 6 * s)}" rx="${n1(1.5 * s)}" ry="${n1(1.8 * s)}" fill="${INK}"/>` + z;
  }
  const eyes = k === 2 ? happy(L) + happy(R) : k === 3 ? e(L) + happy(R) : e(L) + e(R);
  const mouth = k === 1
    ? `<path d="M${n1(x - 4 * s)} ${n1(y + 4 * s)}Q${n1(x)} ${n1(y + 11 * s)} ${n1(x + 4 * s)} ${n1(y + 4 * s)}Z" fill="#8a2a2a" stroke="${INK}" stroke-width="${n1(1.6 * s)}" stroke-linejoin="round"/>`
    : `<path d="M${n1(x - 3.5 * s)} ${n1(y + 4.5 * s)}Q${n1(x)} ${n1(y + 8 * s)} ${n1(x + 3.5 * s)} ${n1(y + 4.5 * s)}" stroke="${INK}" stroke-width="${n1(2 * s)}" fill="none" stroke-linecap="round"/>`;
  return eyes + blush(0.85) + mouth;
}

/* ---------- 樹形 ----------
   每個回傳 { back：樹幹等畫在後面的部分, crown：樹冠圓球清單, front：畫在樹冠上面的部分, face：[x, y, 大小] } */
const SHAPES = {
  round(t, r) {
    const crown = [[60, 40, 24], [40, 52, 18], [80, 52, 18], [60, 60, 20]];
    let front = "";
    if (t.droop) for (let i = 0; i < 6; i++) { const x = 34 + i * 10.4; front += fatLine(`M${x} 62Q${x + 2} 74 ${x - 1} ${80 + (i % 2) * 6}`, t.leaf, 3); }
    return { back: trunk(60, 66, 106, 10, 14), crown, front, face: [60, 52, 1] };
  },
  oval: () => ({ back: trunk(60, 66, 106, 9, 13), crown: [[60, 30, 18], [60, 52, 22], [46, 42, 14], [74, 42, 14]], face: [60, 48, 1] }),
  dome: () => ({ back: trunk(60, 64, 106, 14, 20), crown: [[60, 40, 22], [36, 50, 17], [84, 50, 17], [48, 58, 17], [72, 58, 17]], face: [60, 50, 1] }),
  banyan(t) {
    let back = trunk(60, 64, 106, 16, 24, "#b5835a");
    [32, 41, 79, 88].forEach((x, i) => { back += fatLine(`M${x} 58Q${x + (i < 2 ? -2 : 2)} 82 ${x} ${100 + (i % 2) * 3}`, "#c99a6a", 2); });
    return { back, crown: [[60, 38, 22], [34, 48, 18], [86, 48, 18], [47, 56, 17], [73, 56, 17]], face: [60, 48, 1] };
  },
  weeping(t) {
    let front = "";
    for (let i = 0; i < 8; i++) { const x = 30 + i * 8.6; front += fatLine(`M${x} ${44 + Math.abs(i - 3.5) * 2}Q${x + 3} 66 ${x - 2} ${84 + (i % 3) * 4}`, t.leaf, 4); }
    return { back: trunk(60, 56, 106, 8, 12, "#b08660"), crown: [[60, 36, 20], [44, 44, 14], [76, 44, 14]], front, face: [60, 40, 0.85] };
  },
  shrub: () => ({ back: "", crown: [[60, 70, 19], [43, 82, 14], [77, 82, 14], [60, 88, 15]], face: [60, 78, 0.95] }),
  cone: () => ({ back: trunk(60, 90, 106, 6, 9), crown: [[60, 24, 10], [60, 40, 15], [60, 60, 19], [60, 78, 19]], face: [60, 62, 0.9] }),
  flame: () => ({ back: trunk(60, 92, 106, 6, 9), crown: [[57, 20, 9], [64, 33, 12], [55, 48, 14], [65, 63, 16], [57, 79, 16]], face: [60, 62, 0.85] }),
  casuarina(t) {
    const crown = [[60, 22, 10], [60, 38, 15], [60, 56, 19], [60, 74, 19]];
    let front = "";
    for (let i = 0; i < 14; i++) { const x = 44 + (i % 7) * 5.4, y = 30 + Math.floor(i / 7) * 30; front += `<path d="M${n1(x)} ${y}q1 8 -1 14" stroke="#3f6f45" stroke-width="1.6" fill="none" stroke-linecap="round"/>`; }
    return { back: trunk(60, 88, 106, 6, 9, "#a8805a"), crown, front, face: [60, 58, 0.85] };
  },
  araucaria(t) {
    let front = "";
    [[26, 10], [40, 16], [54, 22], [68, 28], [82, 34]].forEach(([y, hw]) => {
      front += `<path d="M${60 - hw} ${y + 2}Q60 ${y - 9} ${60 + hw} ${y + 2}Q60 ${y + 7} ${60 - hw} ${y + 2}Z" fill="${t.leaf}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    });
    return { back: trunk(60, 14, 106, 4, 13, "#a8704f"), crown: [], front, face: [60, 94, 0.85, true] };
  },
  pine(t) {
    const crown = [[60, 26, 12], [44, 36, 10], [76, 34, 10], [58, 44, 9]];
    let front = "";
    crown.forEach(([x, y, R]) => { for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; front += `<path d="M${n1(x + Math.cos(a) * (R - 2))} ${n1(y + Math.sin(a) * (R - 2))}L${n1(x + Math.cos(a) * (R + 6))} ${n1(y + Math.sin(a) * (R + 6))}" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`; } });
    return { back: trunk(60, 30, 106, 6, 12, "#a8704f"), crown, front, behindCrown: true, face: [60, 84, 0.9, true] };
  },
  euc(t) {
    let back = trunk(60, 30, 106, 8, 13, "#efe3c8");
    back += `<g fill="#b9c7b0">${[[57, 50, 3, 5], [63, 66, 2.5, 6], [57, 84, 3, 5]].map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`).join("")}</g>`;
    let front = "";
    for (let i = 0; i < 6; i++) { const x = 40 + i * 8; front += fatLine(`M${x} 36q1 6 -1 11`, t.leaf, 3); }
    return { back, crown: [[60, 24, 16], [44, 32, 12], [76, 30, 12]], front, face: [60, 76, 0.9, true] };
  },
  tiers(t) {
    const rows = t.tall ? [[24, 12], [40, 18], [56, 24], [72, 30]] : [[30, 16], [50, 26], [70, 36]];
    const crown = [];
    rows.forEach(([y, hw]) => { const n = Math.max(2, Math.round(hw / 9)); for (let i = 0; i <= n; i++) crown.push([60 - hw + (2 * hw * i) / n, y + (i % 2 ? -2 : 1), 8.5]); });
    return { back: trunk(60, t.tall ? 16 : 22, 106, 6, 12), crown, face: [60, t.tall ? 56 : 50, 0.75] };
  },
  umbrella() {
    const back = trunk(60, 60, 106, 9, 14) + fatLine("M58 66L40 50", "#c98a5a", 5) + fatLine("M62 66L80 50", "#c98a5a", 5);
    const crown = [[24, 46, 12], [40, 42, 13], [60, 40, 14], [80, 42, 13], [96, 46, 12], [44, 32, 12], [62, 30, 13], [78, 33, 11]];
    return { back, crown, face: [60, 42, 0.85] };
  },
  bottle(t) {
    let back = `<path d="M47 106Q38 84 50 66Q55 58 56 44L64 44Q65 58 70 66Q82 84 73 106Z" fill="#9fd36a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    [[48, 92], [72, 90], [51, 76], [69, 78], [55, 60], [65, 62]].forEach(([x, y]) => { const sd = x < 60 ? -1 : 1; back += `<path d="M${x} ${y - 2}L${x + sd * 4} ${y}L${x} ${y + 2}Z" fill="#6f8f3e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`; });
    return { back, crown: [[60, 30, 18], [43, 38, 13], [77, 38, 13]], face: [60, 84, 0.8] };
  },
  fan(t) {
    let front = "";
    for (let i = 0; i < 9; i++) {
      const a = -72 + i * 18, rad = (a * Math.PI) / 180, cx = 60 + Math.sin(rad) * 28, cy = 78 - Math.cos(rad) * 28;
      front += `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="7" ry="22" fill="${t.leaf}" stroke="${INK}" stroke-width="3" transform="rotate(${a} ${n1(cx)} ${n1(cy)})"/>`;
      front += `<path d="M60 78L${n1(60 + Math.sin(rad) * 48)} ${n1(78 - Math.cos(rad) * 48)}" stroke="#3f8f45" stroke-width="1.4"/>`;
    }
    return { back: trunk(60, 76, 106, 12, 15, "#a89a86"), crown: [], front, face: [60, 92, 0.85, true] };
  },
  palm(t) {
    let back = `<path d="M54 106Q58 70 57 ${t.shaft ? 42 : 34}L67 ${t.shaft ? 42 : 34}Q66 70 70 106Z" fill="${t.trunk}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
    for (let y = 52; y < 102; y += 8) back += `<path d="M${n1(56.5 + (y - 52) * 0.05)} ${y}h${n1(11 + (y - 52) * 0.05)}" stroke="${INK}" stroke-width="1.2" opacity=".45"/>`;
    if (t.shaft) back += `<rect x="56" y="26" width="12" height="18" rx="3" fill="#7fcf5a" stroke="${INK}" stroke-width="3"/>`;
    let front = "";
    [[-80, 34], [-50, 38], [-20, 36], [10, 36], [40, 38], [70, 34], [100, 30]].forEach(([a, L]) => {
      const rad = (a * Math.PI) / 180, ex = 62 + Math.sin(rad) * L, ey = 26 - Math.cos(rad) * L * 0.55 + Math.abs(Math.sin(rad)) * 14;
      front += fatLine(`M62 26Q${n1(62 + Math.sin(rad) * L * 0.6)} ${n1(26 - Math.cos(rad) * L * 0.7)} ${n1(ex)} ${n1(ey)}`, t.leaf, 5);
    });
    if (t.fr) front += [[56, 46], [68, 46]].map(([x, y]) => deco(t.fr[0], t.fr[1], x, y)).join("");
    return { back, crown: [], front, face: [62, 76, 0.95, true] };
  },
  palmclump(t) {
    let back = "", front = "";
    [[52, 106, 44, 44], [60, 106, 60, 34], [68, 106, 76, 46]].forEach(([x0, y0, x1, y1]) => {
      back += fatLine(`M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + 6} ${x1} ${y1}`, t.trunk, 3.5);
      [-60, -25, 15, 55].forEach((a) => {
        const rad = (a * Math.PI) / 180, ex = x1 + Math.sin(rad) * 20, ey = y1 - Math.cos(rad) * 11 + 6;
        front += fatLine(`M${x1} ${y1}Q${n1(x1 + Math.sin(rad) * 12)} ${n1(y1 - Math.cos(rad) * 14)} ${n1(ex)} ${n1(ey)}`, t.leaf, 3.5);
        if (t.fishtail) front += `<path d="M${n1(ex - 2.5)} ${n1(ey - 2)}L${n1(ex + 2.5)} ${n1(ey - 2)}L${n1(ex)} ${n1(ey + 3)}Z" fill="${t.leaf}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`;
      });
    });
    front += bubbles([[60, 96, 12], [48, 100, 8], [72, 100, 8]], t.leaf, false);
    return { back, crown: [], front, face: [60, 96, 0.75, true] };
  },
  phoenix(t) {
    let back = `<rect x="52" y="72" width="16" height="34" rx="4" fill="#a8885e" stroke="${INK}" stroke-width="3"/>`;
    for (let y = 78; y < 104; y += 6) back += `<path d="M53 ${y}l7 3l7 -3" stroke="${INK}" stroke-width="1.2" fill="none" opacity=".5"/>`;
    let front = "";
    for (let i = 0; i < 11; i++) {
      const a = -95 + i * 19, rad = (a * Math.PI) / 180, L = 34, ex = 60 + Math.sin(rad) * L, ey = 70 - Math.cos(rad) * L * 0.6 + Math.abs(Math.sin(rad)) * 16;
      front += fatLine(`M60 70Q${n1(60 + Math.sin(rad) * L * 0.55)} ${n1(70 - Math.cos(rad) * L * 0.8)} ${n1(ex)} ${n1(ey)}`, t.leaf, 3);
    }
    return { back, crown: [], front, face: [60, 89, 0.95, true] };
  },
  dracaena(t) {
    let back = fatLine("M54 106Q52 80 52 54", "#a8805a", 5) + fatLine("M66 106Q68 90 68 72", "#a8805a", 5);
    let front = "";
    [[52, 50, 1], [68, 68, 0.8]].forEach(([x, y, k]) => {
      for (let i = 0; i < 9; i++) {
        const a = -100 + i * 25, rad = (a * Math.PI) / 180, cx = x + Math.sin(rad) * 12 * k, cy = y - Math.cos(rad) * 9 * k;
        front += `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(3 * k)}" ry="${n1(13 * k)}" fill="${t.leaf}" stroke="${INK}" stroke-width="2" transform="rotate(${a} ${n1(cx)} ${n1(cy)})"/>`;
        front += `<path d="M${x} ${y}L${n1(x + Math.sin(rad) * 22 * k)} ${n1(y - Math.cos(rad) * 18 * k)}" stroke="${t.stripe}" stroke-width="1.4"/>`;
      }
    });
    front += bubbles([[52, 52, 10]], t.leaf, false);
    return { back, crown: [], front, face: [52, 52, 0.85, true] };
  },
  pachira(t) {
    const back = fatLine("M56 106C64 96 52 86 60 76S56 66 60 60", "#9a7a58", 4) + fatLine("M64 106C56 96 68 86 60 76S64 66 60 60", "#b08a64", 4);
    const crown = [[60, 38, 22], [40, 48, 16], [80, 48, 16]];
    let front = "";
    [[36, 38], [84, 40], [70, 24]].forEach(([x, y]) => {
      for (let i = 0; i < 5; i++) { const a = -70 + i * 35; front += `<ellipse cx="${x}" cy="${y - 5}" rx="2.2" ry="5.5" fill="#3f9f4f" stroke="${INK}" stroke-width="1.3" transform="rotate(${a} ${x} ${y})"/>`; }
    });
    return { back, crown, front, face: [60, 46, 0.95] };
  },
  bigleaf(t) {
    const crown = [[60, 32, 18], [60, 54, 22], [44, 44, 15], [76, 44, 15]];
    let front = "";
    [[40, 30, -30], [80, 32, 30], [36, 56, -20], [84, 58, 25], [60, 18, 0]].forEach(([x, y, a]) => {
      front += `<path d="M${x} ${y - 10}Q${x + 6} ${y - 8} ${x + 4} ${y - 2}Q${x + 7} ${y + 6} ${x} ${y + 10}Q${x - 7} ${y + 6} ${x - 4} ${y - 2}Q${x - 6} ${y - 8} ${x} ${y - 10}Z" fill="#2f8f45" stroke="${INK}" stroke-width="1.8" transform="rotate(${a} ${x} ${y})"/><path d="M${x} ${y - 9}V${y + 9}" stroke="#9fd36a" stroke-width="1.2" transform="rotate(${a} ${x} ${y})"/>`;
    });
    return { back: trunk(60, 66, 106, 9, 13), crown, front, face: [60, 48, 0.95] };
  },
  roundleaf(t) {
    const crown = [[60, 40, 24], [40, 52, 18], [80, 52, 18], [60, 60, 20]];
    let front = "";
    [[38, 40], [82, 42], [56, 22], [74, 26], [44, 62], [78, 64]].forEach(([x, y]) => {
      front += `<circle cx="${x}" cy="${y}" r="7" fill="#4fae4f" stroke="${INK}" stroke-width="1.8"/>`;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; front += `<path d="M${x} ${y + 1}L${n1(x + Math.cos(a) * 6)} ${n1(y + 1 + Math.sin(a) * 6)}" stroke="#9fd36a" stroke-width="1"/>`; }
    });
    return { back: trunk(60, 66, 106, 10, 14), crown, front, face: [60, 50, 0.95] };
  },
};

/* ---------- 對外 ----------
   treeArt(樹種, { awake })：回傳一段 SVG 字串。awake=false 是睡著的臉（還沒認識）。 */
export function treeArt(sp, { awake = true } = {}) {
  const t = TRAITS[sp] || { s: "round", leaf: "#6fcf5a" };
  const h = hash(sp), r = rng(h);
  const shape = (SHAPES[t.s] || SHAPES.round)(t, r);
  const fill = t.crown || t.leaf;
  const crownSvg = shape.crown.length ? bubbles(shape.crown, fill) : "";
  let decoSvg = "";
  if (shape.crown.length) {
    [t.fl, t.fr].forEach((d) => {
      if (!d) return;
      pointsIn(shape.crown, d[2], r, shape.face).forEach(([x, y]) => { decoSvg += deco(d[0], d[1], x, y, r, t.fruitR || 3); });
    });
  }
  const [fx, fy, fs] = shape.face;
  const parts = shape.behindCrown
    ? ground + shape.back + (shape.front || "") + crownSvg + decoSvg
    : ground + shape.back + crownSvg + (shape.front || "") + decoSvg;
  return `<svg class="tree-art" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">${parts}${face(fx, fy, fs, awake, awake ? h % 4 : (h >> 3) % 2, !!shape.face[3])}</svg>`;
}
