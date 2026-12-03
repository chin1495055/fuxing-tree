/* 第 2 版：老師管理頁用的登入狀態與操作紀錄
   用法：D1 Console 整份貼上，按 Execute。可以重複執行。
   先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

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
