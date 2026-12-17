/* 第 7 版：樹木回報（有人砍樹、樹倒了、斷枝、生病……）＋ LINE 通知
   用法：D1 Console 整份貼上，按 Execute。可以重複執行。
   要先跑過 0006_carbon.sql。先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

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
