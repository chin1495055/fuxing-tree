# fuxing-tree
復興大樹

## 分支與環境

| 分支 | Worker | 資料庫 | 用途 |
|---|---|---|---|
| `main` | `fuxing-tree` | `fuxing-tree` | 正式站 |
| `test` | `fuxing-tree-test` | `fuxing-tree-test` | 測試站 |

流程：在 `test` 分支修改並推送 → 測試站驗收 → 合併到 `main` 更新正式站。

檢查連線：開 `/api/health`。`stage` 會顯示 `test` 或 `production`，`schema` 是資料表版本（`null` 代表還沒建表），`qrSecret` 是有沒有設定 QR 金鑰。

## 資料夾

| 位置 | 內容 |
|---|---|
| `public/` | 網頁（遊戲本體）。`js/api.js` 是呼叫後端的唯一入口；在 localhost 預覽時自動改用 `js/api-mock.js` 假後端 |
| `public/admin/` | 老師管理頁（網址 `/admin`）：檢舉、改名、停權、刪帳號、隊伍、匯出、操作紀錄 |
| `src/` | Cloudflare Worker：`index.js` 分流，`api.js` 是學生用的 `/api/*`，`admin.js` 是 `/api/admin/*` |
| `db/schema.sql` | 建資料表（新資料庫跑一次，已包含所有 migrations） |
| `db/migrations/` | 已經建好的資料庫要升版時跑的檔案 |
| `db/reset.sql` | 清空所有玩家資料，保留資料表 |
| `tests/api-test.html` | 在瀏覽器裡跑的 API 測試（用 sql.js 模擬 D1）。不會被部署 |
| `tests/admin-preview.html` | 本機看管理頁（示範資料，密碼 `local-admin-password`，只在本機有效） |

## 新環境要設定的東西

1. D1 Console 執行 `db/schema.sql`（全選貼上，按 Execute；輸入 `/tables` 確認）。
2. Worker → Settings → **Runtime** variables and secrets → Add variable，類型勾 **Secret**：
   - `QR_SECRET`：測試站和正式站用不同的值。正式站的值決定印出來的 QR 樹牌網址，設定後不要再改。
   - `ADMIN_PASSWORD`：老師管理頁的共用密碼，至少 10 個字。換密碼後所有老師要重新登入。
   - `CWA_KEY`（可以不設）：中央氣象署開放資料平台的授權碼（到 opendata.cwa.gov.tw 註冊會員後取得）。設了地圖天氣才會跟北投當下一樣；沒設就一直是晴天。`/api/health` 的 `cwaKey` 可以確認有沒有設到。
