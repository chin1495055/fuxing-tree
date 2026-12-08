/* 第 6 版：減碳任務
   用法：D1 Console 整份貼上，按 Execute。可以重複執行。
   要先跑過 0005_fortunes.sql。先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

/* 減碳任務：一人一天一張（day＝臺北日期，由伺服器決定）。tree_id＝當天第一次送給的樹（補勾不會改）；
   items＝勾了哪些（逗號分隔的 id，清單在 public/js/carbon.js）。只給老師的管理頁統計，學生之間看不到。 */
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
