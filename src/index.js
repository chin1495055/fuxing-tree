// 復興大樹後端（Cloudflare Worker）
// 目前只有 /api/health 用來確認資料庫連得上；玩家、解鎖、隊伍的 API 之後加在這裡。
// 網頁檔案（public/）由 Cloudflare 直接提供，找不到檔案的請求才會進到這裡。

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ ok: true, stage: env.STAGE || "production", db: row?.ok === 1, time: new Date().toISOString() });
      } catch (err) {
        return json({ ok: false, db: false, error: String(err?.message || err) }, 500);
      }
    }

    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "not found" }, 404);

    return env.ASSETS.fetch(request);
  },
};
