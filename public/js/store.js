// localStorage 包一層：私密視窗、iOS 儲存受限時退回記憶體，頁面照樣能用
const mem = new Map();
const PREFIX = "fuxing.";

export const store = {
  get(key, fallback = null) {
    let raw = null;
    try { raw = localStorage.getItem(PREFIX + key); } catch { raw = mem.has(key) ? mem.get(key) : null; }
    if (raw === null || raw === undefined) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  set(key, value) {
    const raw = JSON.stringify(value);
    mem.set(key, raw);
    try { localStorage.setItem(PREFIX + key, raw); } catch { /* 存不進去就只留在記憶體 */ }
  },
  remove(key) {
    mem.delete(key);
    try { localStorage.removeItem(PREFIX + key); } catch {}
  },
  clearAll() {
    mem.clear();
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
    } catch {}
  },
};
