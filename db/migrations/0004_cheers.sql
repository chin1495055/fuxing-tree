/* 第 4 版：給隊友加油（隊伍動態上按預設貼圖，不能打字）
   用法：D1 Console 整份貼上，按 Execute。可以重複執行。
   要先跑過 0003_water.sql。先在測試資料庫 fuxing-tree-test 執行，正式資料庫上線時再執行。 */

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
