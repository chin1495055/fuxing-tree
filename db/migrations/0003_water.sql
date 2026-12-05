/* 第 3 版：每天幫樹澆水
   用法：D1 Console 整份貼上，按 Execute。可以重複執行。
   先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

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
