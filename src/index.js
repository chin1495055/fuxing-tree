// 復興大樹後端（Cloudflare Worker）
// 網頁檔案（public/）由 Cloudflare 直接提供，找不到檔案的請求才會進到這裡。
// API 都在 src/api.js。

import { handleApi } from "./api.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
