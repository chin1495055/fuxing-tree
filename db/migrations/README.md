# 資料表變更（migrations）

`db/schema.sql` 是第 1 版，新資料庫跑它一次就好。之後要加欄位、加表格時：

1. 在這個資料夾新增一個檔案，檔名用流水號開頭，例如 `0002_add_badges.sql`。
2. 檔案最後加一行記錄版本：
   `INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (2, datetime('now'));`
3. 先到測試資料庫 `fuxing-tree-test` 的 Console 執行，測試站沒問題後，再到正式資料庫 `fuxing-tree` 執行。
4. 同時把變更補進 `db/schema.sql`，讓新建的資料庫一次到位（`schema.sql` 開頭的版本號也要改）。

要知道某個資料庫跑到第幾版：在 Console 執行 `SELECT * FROM schema_version;`
