-- 清空所有玩家資料，保留資料表本身。刪了不能復原！
-- 用途：正式上線前清掉測試資料，或測試站想重新開始。
-- 用法：Cloudflare 後台 → D1 → 選資料庫 → Console，整份貼上執行。
-- 在正式資料庫執行前，先確認資料庫名稱，並記下 Time Travel 還原點的時間。
DELETE FROM reports;
DELETE FROM team_members;
DELETE FROM teams;
DELETE FROM unlocks;
DELETE FROM players;
