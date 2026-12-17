/* 清空所有玩家資料，保留資料表本身。刪了不能復原！
   用途：正式上線前清掉測試資料，或測試站想重新開始。
   用法：Cloudflare 後台 → D1 → 選資料庫 → Console，整份貼上，按 Execute。
   在正式資料庫執行前，先確認上方顯示的資料庫名稱，並在 Console 輸入 /bookmark 記下還原點。 */
DELETE FROM reports;
DELETE FROM team_members;
DELETE FROM teams;
DELETE FROM cheers;
DELETE FROM waterings;
DELETE FROM carbon;
DELETE FROM tree_reports;
DELETE FROM tree_cases;
DELETE FROM unlocks;
DELETE FROM players;
