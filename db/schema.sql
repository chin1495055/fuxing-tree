/* 復興大樹資料表（Cloudflare D1 / SQLite）第 7 版（已包含 migrations/0002_admin.sql、0003_water.sql、0004_cheers.sql、0005_fortunes.sql、0006_carbon.sql、0007_tree_reports.sql）
   用法：Cloudflare 後台 → D1 → 選資料庫 → Console，全選整份貼進輸入框，按 Execute。
   Console 的輸入框只有一行，貼上後換行會被併掉，所以註解一律用這種斜線星號寫法，不能用兩個減號。
   可以重複執行：已經存在的表不會被改掉，也不會刪資料。
   之後要改表格，不要改這份，改成在 db/migrations/ 新增檔案（見那裡的 README）。 */

/* 玩家：只存暱稱，不存姓名、學號。登入憑證和恢復碼只存 SHA-256 雜湊。
   tag 是 4 位數字，讓同名的人分得出來；avatar 是 JSON。 */
CREATE TABLE IF NOT EXISTS players (
  id            TEXT PRIMARY KEY,
  token_hash    TEXT NOT NULL UNIQUE,
  recovery_hash TEXT NOT NULL UNIQUE,
  nickname      TEXT NOT NULL,
  tag           TEXT NOT NULL,
  avatar        TEXT NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  last_seen_at  TEXT
);

/* 解鎖紀錄：一個玩家一棵樹只算一次。刪除玩家時一起刪掉。 */
CREATE TABLE IF NOT EXISTS unlocks (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  tree_id    TEXT NOT NULL,
  species    TEXT NOT NULL,
  method     TEXT NOT NULL CHECK (method IN ('gps', 'qr')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, tree_id)
);
CREATE INDEX IF NOT EXISTS idx_unlocks_tree ON unlocks(tree_id);
CREATE INDEX IF NOT EXISTS idx_unlocks_player_time ON unlocks(player_id, created_at);

/* 隊伍：code 是 6 碼邀請碼；settings 是 JSON，之後的隊伍玩法設定都放這裡，不用改表。 */
CREATE TABLE IF NOT EXISTS teams (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE,
  owner_id   TEXT NOT NULL,
  settings   TEXT NOT NULL DEFAULT '{"maxMembers":5}',
  created_at TEXT NOT NULL
);

/* 隊員：一個玩家同時只能在一個隊伍（player_id 是主鍵）。 */
CREATE TABLE IF NOT EXISTS team_members (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  team_id   TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_members_team ON team_members(team_id, joined_at);

/* 檢舉：只存玩家 id。老師管理頁之後會用到 status、note。 */
CREATE TABLE IF NOT EXISTS reports (
  id          TEXT PRIMARY KEY,
  reporter_id TEXT,
  target_id   TEXT NOT NULL,
  reason      TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dismissed')),
  created_at  TEXT NOT NULL,
  handled_at  TEXT,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);

/* 記錄目前資料表是第幾版，之後的 migration 會往上加 */
CREATE TABLE IF NOT EXISTS schema_version (
  version    INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);
INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (1, datetime('now'));

/* ===== 第 2 版：老師管理頁 ===== */

/* 管理頁登入：token 只存雜湊；pw_fp 是當時管理密碼的指紋，老師在 Cloudflare 改密碼後，舊的登入全部失效。 */
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  pw_fp      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

/* 操作紀錄：誰（登入時填的稱呼）在什麼時候做了什麼。登入失敗也記，用來擋猜密碼。 */
CREATE TABLE IF NOT EXISTS admin_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL,
  label   TEXT,
  action  TEXT NOT NULL,
  target  TEXT,
  detail  TEXT,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_log_at ON admin_log(at);
CREATE INDEX IF NOT EXISTS idx_admin_log_action ON admin_log(action, at);

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (2, datetime('now'));

/* ===== 第 3 版：每天幫樹澆水 ===== */

/* 澆水紀錄：day 是臺北日期（YYYY-MM-DD，由伺服器決定）。同一人同一天同一棵樹只能一筆；
   一天最多幾次由程式設定（wrangler.jsonc 的 WATER_PER_DAY），不寫在資料表裡。 */
CREATE TABLE IF NOT EXISTS waterings (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  tree_id    TEXT NOT NULL,
  day        TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (player_id, day, tree_id)
);
CREATE INDEX IF NOT EXISTS idx_waterings_tree ON waterings(tree_id);

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (3, datetime('now'));

/* ===== 第 4 版：給隊友加油 ===== */

/* 加油：from_id 對 to_id 的「認識了某樹種」這則動態按的貼圖。一人對一則動態只留一個（換貼圖就覆蓋）。
   kind 只能是固定幾種（程式裡的 CHEERS），不存任何文字。 */
CREATE TABLE IF NOT EXISTS cheers (
  from_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  to_id      TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  species    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id, species)
);
CREATE INDEX IF NOT EXISTS idx_cheers_to ON cheers(to_id);

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (4, datetime('now'));

/* ===== 第 5 版：大樹靈籤（老師可在管理頁編輯） ===== */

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

/* ===== 第 6 版：減碳任務 ===== */
/* 一人一天一張（day＝臺北日期）。tree_id＝當天第一次送給的樹（補勾不會改）；items＝逗號分隔的 id（清單在 public/js/carbon.js）。 */
CREATE TABLE IF NOT EXISTS carbon (
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  tree_id    TEXT NOT NULL,
  items      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, day)
);
CREATE INDEX IF NOT EXISTS idx_carbon_day ON carbon(day);

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (6, datetime('now'));

/* ===== 第 7 版：樹木回報＋LINE 通知 ===== */
/* 事件：同一棵樹還沒處理完的回報都併在同一件。target＝t:樹的編號，或 z:區域:狀況（不知道是哪棵樹時）。
   kind 是目前最嚴重的狀況，清單在 public/js/tree-report.js。urgent＝1 會推播 LINE。
   status：open 待處理、doing 處理中、done 已處理、false 誤報。
   notified_at＝最近一次推播成功的時間，notify_error＝最近一次沒推成功的原因。 */
CREATE TABLE IF NOT EXISTS tree_cases (
  id           TEXT PRIMARY KEY,
  target       TEXT NOT NULL,
  tree_id      TEXT,
  zone         TEXT,
  species      TEXT,
  place        TEXT NOT NULL,
  kind         TEXT NOT NULL,
  urgent       INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'doing', 'done', 'false')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  handled_at   TEXT,
  handled_by   TEXT,
  note         TEXT,
  notified_at  TEXT,
  notify_error TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tree_cases_active ON tree_cases(target) WHERE status IN ('open', 'doing');
CREATE INDEX IF NOT EXISTS idx_tree_cases_status ON tree_cases(status, updated_at);

/* 每一次回報：誰、什麼狀況、補充說明。玩家刪帳號時 player_id 改成空白，回報內容保留。 */
CREATE TABLE IF NOT EXISTS tree_reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id    TEXT NOT NULL,
  player_id  TEXT,
  kind       TEXT NOT NULL,
  note       TEXT,
  day        TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tree_reports_case ON tree_reports(case_id, id);
CREATE INDEX IF NOT EXISTS idx_tree_reports_player ON tree_reports(player_id, day);

/* 學校安排的修剪：until_day（臺北日期）當天還有效。這段期間回報「有人在砍樹」不推播。 */
CREATE TABLE IF NOT EXISTS tree_plans (
  tree_id    TEXT PRIMARY KEY,
  until_day  TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);

/* 系統設定：LINE 要傳給哪個群組、綁定碼 */
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (7, datetime('now'));
