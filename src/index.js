// 復興大樹後端（Cloudflare Worker）
// 網頁檔案（public/）由 Cloudflare 直接提供，找不到檔案的請求才會進到這裡。
// 學生用的 API 在 src/api.js，老師管理頁的 API 在 src/admin.js。

import { handleApi } from "./api.js";
import { handleAdmin } from "./admin.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, env, url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
