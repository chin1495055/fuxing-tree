// 測試用：用 sql.js（瀏覽器版 SQLite）模擬 Cloudflare D1 的 prepare / bind / first / all / run / batch。
// 頁面要先載入 https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js（提供全域 initSqlJs）。

export async function createFakeDb() {
  const SQL = await initSqlJs({ locateFile: (f) => `https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/${f}` });
  const db = new SQL.Database();
  db.run("PRAGMA foreign_keys = ON"); // D1 預設就會檢查外鍵
  const schema = await (await fetch(new URL("../db/schema.sql", import.meta.url), { cache: "no-store" })).text();
  db.exec(schema);
  return db;
}

export function makeD1(db) {
  const norm = (v) => {
    if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined 不能當參數");
    return typeof v === "boolean" ? (v ? 1 : 0) : v;
  };
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async all() {
      const s = db.prepare(sql);
      try {
        s.bind(args.map(norm));
        const rows = [];
        while (s.step()) rows.push(s.getAsObject());
        return { results: rows, success: true, meta: {} };
      } finally { s.free(); }
    },
    async first(col) { const r = (await this.all()).results[0] ?? null; return col ? (r ? r[col] : null) : r; },
    async run() { db.run(sql, args.map(norm)); return { success: true, meta: { changes: db.getRowsModified() } }; },
  });
  return {
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.run("BEGIN");
      try { const res = []; for (const s of list) res.push(await s.run()); db.run("COMMIT"); return res; }
      catch (e) { db.run("ROLLBACK"); throw e; }
    },
  };
}
