# fuxing-tree
復興大樹

## 分支與環境

| 分支 | Worker | 資料庫 | 用途 |
|---|---|---|---|
| `main` | `fuxing-tree` | `fuxing-tree` | 正式站 |
| `test` | `fuxing-tree-test` | `fuxing-tree-test` | 測試站 |

流程：在 `test` 分支修改並推送 → 測試站驗收 → 合併到 `main` 更新正式站。

檢查連線：開 `/api/health`，`stage` 會顯示 `test` 或 `production`。
