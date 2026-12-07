// 大樹靈籤：每天（臺北日期）一支，只有好籤。前端、伺服器（src/api.js、src/admin.js）、老師管理頁共用這一份。
// 2026-12-07 起老師可以在管理頁編輯（存在 D1 的 fortunes 表，見 db/migrations/0005_fortunes.sql）：
//   學生打開遊戲時跟伺服器拿「啟用中」的籤 → 用「玩家編號＋日期」雜湊挑一支（同一人同一天一樣、不能重抽）。
//   抽到的那支整支記在手機上，當天有效，老師中途修改不影響已經抽過的人。
//   連不上伺服器、或伺服器還沒建表時，用下面內建的 FORTUNES（跟 0005 放進資料庫的初始 10 支一樣）。

export const GRADES = {
  god: { name: "神木籤", note: "好運像老樹一樣穩穩的", color: "#ffd23f" },
  big: { name: "大樹籤", note: "今天很有精神，適合往前衝", color: "#5fcf4a" },
  small: { name: "小樹籤", note: "慢慢來，一步一步就會變好", color: "#7cc8f0" },
  sprout: { name: "嫩芽籤", note: "小小的好事正在發芽", color: "#ff9fc0" },
};

// 字數上限（用「字」算，emoji 也算一個字）
export const LIMITS = { poem: 9, text: 40, task: 40, colorName: 8, species: 20 };

// id：第幾籤（資料庫的編號）；poem：四句原創籤詩；study／friend／mood：讀書、朋友、心情；
// species：今日幸運樹（樹種名稱，跟清冊一樣）；task：小任務；color：[幸運色名稱, 色碼]
export const FORTUNES = [
  { id: 1, grade: "sprout", species: "水柳",
    poem: ["溪邊細柳隨風擺", "柔枝不折自然開", "今日放軟心一點", "難題順著流水來"],
    study: "卡住的題目先放一放，換個角度再看，常常就通了。",
    friend: "今天多聽少爭，柔軟的人反而最有力量。",
    mood: "像柳條一樣，風來就晃一晃，不用硬撐。",
    task: "翻過葉子看看，葉背是不是帶一點灰白色。",
    color: ["柳葉灰綠", "#9cb89a"] },
  { id: 2, grade: "big", species: "龍眼",
    poem: ["一串龍眼滿枝垂", "春花先引蜜蜂飛", "今日勤勞多付出", "甜果自然結成堆"],
    study: "今天的努力會一點一點累積，像果實慢慢長大。",
    friend: "分享一點好東西給身邊的人，會換來更多笑容。",
    mood: "忙忙的，但很踏實。",
    task: "春天開花時靠近聽聽，常有蜜蜂在花間忙碌。",
    color: ["蜂蜜黃", "#e8b84a"] },
  { id: 3, grade: "big", species: "山櫻花",
    poem: ["寒冬未盡櫻先紅", "花朵低頭笑春風", "勇敢踏出第一步", "好事跟在你後頭"],
    study: "一直想開始的事，今天就動手，早一步就是優勢。",
    friend: "主動打個招呼，可能會遇見新夥伴。",
    mood: "亮亮的，像冬天裡的一抹桃紅。",
    task: "開花時常有綠繡眼來吸花蜜，找找樹上的小綠鳥。",
    color: ["櫻花桃紅", "#e46a8f"] },
  { id: 4, grade: "big", species: "鳳凰木",
    poem: ["綠傘撐開夏日長", "紅花滿樹映晴光", "耐心等到花開日", "辛苦終會有回響"],
    study: "準備很久的事，今天適合再往前推一步。",
    friend: "當一次別人的遮陽傘，順手幫個忙。",
    mood: "穩穩的，期待就在前面。",
    task: "地上掉落的扁長豆莢可以長到半公尺。",
    color: ["鳳凰火紅", "#e0402a"] },
  { id: 5, grade: "god", species: "茄冬/重陽木",
    poem: ["三片小葉手牽手", "老樹守護好幾秋", "家人朋友在身旁", "平安順利樣樣有"],
    study: "找同學一起討論，三個人的想法勝過一個人。",
    friend: "今天特別適合合作，分工會很順。",
    mood: "很安心，身邊有人陪。",
    task: "數數看，每組葉子是不是都是三片。",
    color: ["老樹深綠", "#4c8f4a"] },
  { id: 6, grade: "small", species: "美人樹",
    poem: ["瓶身藏水度旱天", "花開粉紅滿枝間", "外表帶刺心柔軟", "懂你的人在身邊"],
    study: "平常存下的實力，今天派得上用場。",
    friend: "不用急著豎起刺，試著說出心裡話。",
    mood: "外冷內熱也沒關係，你很可愛。",
    task: "樹幹上的刺很尖，用眼睛看就好，不要用手摸。",
    color: ["美人粉紅", "#ef7fb0"] },
  { id: 7, grade: "small", species: "臺灣欒樹",
    poem: ["黃花謝了燈籠紅", "一樹四色各不同", "每天改變一點點", "轉眼就是新面容"],
    study: "每天進步一點點就好，不必一次到位。",
    friend: "試試跟平常比較少聊的同學說說話。",
    mood: "變化也是一種美。",
    task: "撿一顆掉落的蒴果，剝開看看裡面黑色的種子。",
    color: ["欒花金黃", "#f2c94c"] },
  { id: 8, grade: "big", species: "木棉",
    poem: ["枝枝平舉向天開", "橙紅大花先登台", "不必等到萬事備", "先開了花葉再來"],
    study: "不用等到完全準備好，先做再慢慢修正。",
    friend: "大方表現自己，大家會看見你的好。",
    mood: "充滿行動力！",
    task: "落花又大又厚，撿起來看看五片肉質花瓣。",
    color: ["木棉橙", "#e8642c"] },
  { id: 9, grade: "sprout", species: "樟樹",
    poem: ["一片綠葉輕輕揉", "清香留在指尖頭", "小小好事悄悄到", "靜下心來就能收"],
    study: "適合複習、整理筆記，安靜的時候最有效率。",
    friend: "一句簡單的「謝謝」，會讓人記很久。",
    mood: "清清涼涼，記得深呼吸。",
    task: "撿一片落葉揉一揉，聞聞看。",
    color: ["樟葉嫩綠", "#8cc26a"] },
  { id: 10, grade: "god", species: "榕樹",
    poem: ["氣根垂地化成林", "一樹撐起滿園蔭", "根基紮穩向下長", "萬事從容不擔心"],
    study: "把基礎打穩，今天學的會一直用得到。",
    friend: "你是大家可以靠的人，也別忘了靠靠別人。",
    mood: "穩如老榕樹。",
    task: "找找樹枝上垂下來的鬚根，量量看最長的一條有多長。",
    color: ["榕蔭墨綠", "#3f7a44"] },
];

const len = (s) => [...s].length;

/** 檢查老師送來的一支籤，回傳整理好的內容；不合格時丟 Error（訊息給老師看）。
    伺服器和管理頁都用這個，規則只有一份。 */
export function cleanFortune(raw) {
  if (!raw || typeof raw !== "object") throw new Error("籤的資料不正確");
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const grade = str(raw.grade);
  if (!GRADES[grade]) throw new Error("請選擇籤的等級");
  const poem = Array.isArray(raw.poem) ? raw.poem.map(str) : [];
  if (poem.length !== 4 || poem.some((l) => !l)) throw new Error("籤詩要寫滿四句");
  poem.forEach((l, i) => { if (len(l) > LIMITS.poem) throw new Error(`籤詩第 ${i + 1} 句太長（最多 ${LIMITS.poem} 個字）`); });
  const text = (k, label, max = LIMITS.text) => {
    const v = str(raw[k]);
    if (!v) throw new Error(`請填「${label}」`);
    if (len(v) > max) throw new Error(`「${label}」太長（最多 ${max} 個字）`);
    return v;
  };
  const study = text("study", "讀書"), friend = text("friend", "朋友"), mood = text("mood", "心情");
  const species = text("species", "今日幸運樹", LIMITS.species);
  const task = text("task", "小任務", LIMITS.task);
  const color = Array.isArray(raw.color) ? raw.color.map(str) : [];
  if (!color[0]) throw new Error("請填幸運色的名稱");
  if (len(color[0]) > LIMITS.colorName) throw new Error(`幸運色名稱太長（最多 ${LIMITS.colorName} 個字）`);
  if (!/^#[0-9a-fA-F]{6}$/.test(color[1] || "")) throw new Error("幸運色的色碼不正確");
  return { grade, poem, study, friend, mood, species, task, color: [color[0], color[1].toLowerCase()] };
}

// FNV-1a 雜湊：字串 → 32 位元整數（同樣的字串永遠得到同樣的數字）
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** who：玩家編號；day：臺北日期 YYYY-MM-DD；list：啟用中的籤（照排序）→ 抽到的那一支（no＝第幾籤） */
export function drawFortune(who, day, list = FORTUNES) {
  const pool = list.length ? list : FORTUNES;
  const f = pool[hash(`fuxing-fortune|${who}|${day}`) % pool.length];
  return { ...f, no: f.id };
}
