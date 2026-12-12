// 圖鑑圖片（霧面樹脂公仔風，12/12 改版）：樹種 → img/dex/ 的檔名
// - 一般樹（40 種）：img/dex/<代號>.webp，320×320 去背，沒有臉
// - 主角樹（10 種）：樹精四視圖 img/dex/spirit-<代號>.webp（1280×400，正面／右側／背面／左側），
//   正面小圖 img/dex/spirit-<代號>-t.webp（160×200）
// 圖是用 Gemini 產、在 美術/圖鑑風格/工具/ 切好的；規格見 美術/圖鑑風格/圖鑑風格規格.md
export const SPIRITS = {
  "山櫻花": "sakura", "水柳": "willow", "龍眼": "longan", "鳳凰木": "flame", "茄冬/重陽木": "bishopwood",
  "美人樹": "floss", "臺灣欒樹": "goldenrain", "木棉": "kapok", "樟樹": "camphor", "榕樹": "banyan",
};
const TREES = {
  "七里香/月橘": "orange-jasmine", "大王椰子": "royal-palm", "大葉桉/尤加利樹": "eucalyptus", "小葉南洋杉": "araucaria",
  "山黃梔/梔子花": "gardenia", "木賊葉木麻黃": "casuarina", "白玉蘭/玉蘭花": "michelia", "芒果/芒果樹": "mango",
  "亞歷山大椰子": "alexandra-palm", "垂榕": "weeping-fig", "柚子": "pomelo", "旅人蕉": "travellers-palm",
  "桂花": "osmanthus", "烏桕": "tallow", "馬拉巴栗": "pachira", "側柏": "thuja", "黃椰子": "areca",
  "提琴葉榕": "fiddle-fig", "黑板樹": "blackboard", "楊桃": "carambola", "楓香": "sweetgum", "構樹": "paper-mulberry",
  "臺灣朴樹/石朴": "hackberry", "龍柏": "kaizuka", "濕地松": "slash-pine", "叢立孔雀椰子": "fishtail-palm",
  "羅比親王海棗": "pygmy-date", "欖仁樹": "terminalia", "大葉釣樟/大香葉樹": "lindera", "大葉羅漢松/羅漢松": "podocarpus",
  "山茶花": "camellia", "血桐": "macaranga", "香龍血樹/巴西鐵樹": "dracaena", "桃樹/桃子": "peach",
  "琉球女貞/日本女貞": "privet", "茶梅": "sasanqua", "檸檬": "lemon", "風鈴木": "tabebuia", "金桔/金橘": "kumquat",
  "金露花": "duranta",
};
export const hasSpirit = (sp) => !!SPIRITS[sp];
export const spiritStrip = (sp) => SPIRITS[sp] ? `img/dex/spirit-${SPIRITS[sp]}.webp` : null;

// 樹種的小圖 <img>（主角樹是樹精正面，一般樹是樹）；沒有圖檔回傳 null，呼叫的地方退回 SVG。
// awake=false：還沒認識的樹，顏色淡一點。
export function dexImg(sp, { awake = true } = {}) {
  const s = SPIRITS[sp], t = TREES[sp];
  if (!s && !t) return null;
  const src = s ? `img/dex/spirit-${s}-t.webp` : `img/dex/${t}.webp`;
  const [w, h] = s ? [160, 200] : [320, 320];
  return `<img class="tree-art dex-img${s ? " spirit" : ""}${awake ? "" : " sleep"}" src="${src}" alt="" width="${w}" height="${h}" decoding="async">`;
}
