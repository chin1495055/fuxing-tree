/* 復興大樹資料表（Cloudflare D1 / SQLite）第 4 版（已包含 migrations/0002_admin.sql、0003_water.sql、0004_cheers.sql）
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
