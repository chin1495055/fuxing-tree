/* 第 5 版：大樹靈籤改成老師可以在管理頁編輯
   用法：D1 Console 整份貼上，按 Execute。可以重複執行（初始 10 支用 INSERT OR IGNORE，不會蓋掉老師改過的內容）。
   要先跑過 0004_cheers.sql。先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

/* 靈籤：grade＝god／big／small／sprout；poem＝四句籤詩（JSON 陣列）；species＝今日幸運樹（樹種名稱）；
   enabled＝1 才會被學生抽到；sort＝排序（小的在前）；start_day／end_day 預留給「特定期間才出現的籤」，第一版不用。
   字數規則在 public/js/fortune.js 的 cleanFortune（伺服器以那裡的檢查為準）。 */
CREATE TABLE IF NOT EXISTS fortunes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  grade      TEXT NOT NULL CHECK (grade IN ('god', 'big', 'small', 'sprout')),
  poem       TEXT NOT NULL,
  study      TEXT NOT NULL,
  friend     TEXT NOT NULL,
  mood       TEXT NOT NULL,
  species    TEXT NOT NULL,
  task       TEXT NOT NULL,
  color_name TEXT NOT NULL,
  color_hex  TEXT NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  sort       INTEGER NOT NULL DEFAULT 0,
  start_day  TEXT,
  end_day    TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fortunes_sort ON fortunes(enabled, sort, id);

/* 初始 10 支：跟 public/js/fortune.js 內建的 FORTUNES 一樣 */
INSERT OR IGNORE INTO fortunes (id, grade, poem, study, friend, mood, species, task, color_name, color_hex, enabled, sort, updated_by, updated_at) VALUES
(1, 'sprout', '["溪邊細柳隨風擺","柔枝不折自然開","今日放軟心一點","難題順著流水來"]', '卡住的題目先放一放，換個角度再看，常常就通了。', '今天多聽少爭，柔軟的人反而最有力量。', '像柳條一樣，風來就晃一晃，不用硬撐。', '水柳', '翻過葉子看看，葉背是不是帶一點灰白色。', '柳葉灰綠', '#9cb89a', 1, 1, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(2, 'big', '["一串龍眼滿枝垂","春花先引蜜蜂飛","今日勤勞多付出","甜果自然結成堆"]', '今天的努力會一點一點累積，像果實慢慢長大。', '分享一點好東西給身邊的人，會換來更多笑容。', '忙忙的，但很踏實。', '龍眼', '春天開花時靠近聽聽，常有蜜蜂在花間忙碌。', '蜂蜜黃', '#e8b84a', 1, 2, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(3, 'big', '["寒冬未盡櫻先紅","花朵低頭笑春風","勇敢踏出第一步","好事跟在你後頭"]', '一直想開始的事，今天就動手，早一步就是優勢。', '主動打個招呼，可能會遇見新夥伴。', '亮亮的，像冬天裡的一抹桃紅。', '山櫻花', '開花時常有綠繡眼來吸花蜜，找找樹上的小綠鳥。', '櫻花桃紅', '#e46a8f', 1, 3, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(4, 'big', '["綠傘撐開夏日長","紅花滿樹映晴光","耐心等到花開日","辛苦終會有回響"]', '準備很久的事，今天適合再往前推一步。', '當一次別人的遮陽傘，順手幫個忙。', '穩穩的，期待就在前面。', '鳳凰木', '地上掉落的扁長豆莢可以長到半公尺。', '鳳凰火紅', '#e0402a', 1, 4, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(5, 'god', '["三片小葉手牽手","老樹守護好幾秋","家人朋友在身旁","平安順利樣樣有"]', '找同學一起討論，三個人的想法勝過一個人。', '今天特別適合合作，分工會很順。', '很安心，身邊有人陪。', '茄冬/重陽木', '數數看，每組葉子是不是都是三片。', '老樹深綠', '#4c8f4a', 1, 5, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(6, 'small', '["瓶身藏水度旱天","花開粉紅滿枝間","外表帶刺心柔軟","懂你的人在身邊"]', '平常存下的實力，今天派得上用場。', '不用急著豎起刺，試著說出心裡話。', '外冷內熱也沒關係，你很可愛。', '美人樹', '樹幹上的刺很尖，用眼睛看就好，不要用手摸。', '美人粉紅', '#ef7fb0', 1, 6, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(7, 'small', '["黃花謝了燈籠紅","一樹四色各不同","每天改變一點點","轉眼就是新面容"]', '每天進步一點點就好，不必一次到位。', '試試跟平常比較少聊的同學說說話。', '變化也是一種美。', '臺灣欒樹', '撿一顆掉落的蒴果，剝開看看裡面黑色的種子。', '欒花金黃', '#f2c94c', 1, 7, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(8, 'big', '["枝枝平舉向天開","橙紅大花先登台","不必等到萬事備","先開了花葉再來"]', '不用等到完全準備好，先做再慢慢修正。', '大方表現自己，大家會看見你的好。', '充滿行動力！', '木棉', '落花又大又厚，撿起來看看五片肉質花瓣。', '木棉橙', '#e8642c', 1, 8, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(9, 'sprout', '["一片綠葉輕輕揉","清香留在指尖頭","小小好事悄悄到","靜下心來就能收"]', '適合複習、整理筆記，安靜的時候最有效率。', '一句簡單的「謝謝」，會讓人記很久。', '清清涼涼，記得深呼吸。', '樟樹', '撿一片落葉揉一揉，聞聞看。', '樟葉嫩綠', '#8cc26a', 1, 9, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
(10, 'god', '["氣根垂地化成林","一樹撐起滿園蔭","根基紮穩向下長","萬事從容不擔心"]', '把基礎打穩，今天學的會一直用得到。', '你是大家可以靠的人，也別忘了靠靠別人。', '穩如老榕樹。', '榕樹', '找找樹枝上垂下來的鬚根，量量看最長的一條有多長。', '榕蔭墨綠', '#3f7a44', 1, 10, '內建', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (5, datetime('now'));
