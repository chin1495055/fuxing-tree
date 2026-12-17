// 復興大樹 老師管理頁
// 登入狀態存在 sessionStorage：關掉分頁就登出；伺服器端 12 小時後也會失效。

import { GRADES, LIMITS, cleanFortune } from "../js/fortune.js";
import { reportKindName } from "../js/tree-report.js";
import { SLOTS, LEVELS, XP_NEW, XP_MORE, XP_WATER, REWARDS, NEED_TYPES, rewardName, rewardFor } from "../js/rewards.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const when = (iso) => iso ? new Date(iso).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
const KEY = "fuxing.admin";

let session = null;
try { session = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { session = null; }
const saveSession = (s) => { session = s; try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY); } catch {} };

let toastTimer = 0;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

/* ---------------- 呼叫 API ---------------- */
async function call(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (session?.token) headers.authorization = "Bearer " + session.token;
  let res;
  try { res = await fetch("/api/admin" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error("連不上伺服器，請確認網路後再試一次"); }
  if (path === "/export" && res.ok) return res;
  let data = null;
  try { data = await res.json(); } catch { /* 不是 JSON */ }
  if (!data) throw new Error(location.hostname === "localhost" ? "本機預覽沒有伺服器，請到測試站的 /admin 使用" : `伺服器沒有回應（${res.status}）`);
  if (res.status === 401 && path !== "/login") { saveSession(null); showLogin(data.error); throw new Error(data.error); }
  if (!res.ok || !data.ok) throw new Error(data.error || `伺服器發生錯誤（${res.status}）`);
  return data;
}

/* ---------------- 對話框 ---------------- */
// ask({ title, body, label?, value?, type?, optional?, okText, danger?, onOk(value) }) → onOk 丟錯時對話框不關、顯示錯誤
function ask({ title, body = "", label = "", value = "", type = "text", optional = false, okText = "確定", danger = false, onOk }) {
  const dlg = $("#dlg"), form = $("#dlg-form"), input = $("#dlg-input"), err = $("#dlg-err"), ok = $("#dlg-ok");
  $("#dlg-title").textContent = title;
  $("#dlg-body").textContent = body;
  $("#dlg-body").hidden = !body;
  $("#dlg-field").hidden = !label;
  $("#dlg-label").textContent = label;
  input.type = type;
  input.value = value;
  input.required = Boolean(label) && !optional;
  err.textContent = "";
  ok.textContent = okText;
  ok.className = "btn " + (danger ? "danger" : "primary");
  ok.disabled = false;
  return new Promise((resolve) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (e.submitter?.value !== "ok") { dlg.close(); return resolve(false); }
      ok.disabled = true;
      try { await onOk(label ? input.value.trim() : true); dlg.close(); resolve(true); }
      catch (ex) { err.textContent = ex.message; ok.disabled = false; }
    };
    dlg.onclose = () => { if (!dlg.open) resolve(false); }; // 上一個對話框的 close 事件可能晚到，這時新的還開著，不能當成取消
    dlg.showModal();
    if (label) { input.focus(); if (type === "text") input.select(); }
  });
}

/* ---------------- 登入／登出 ---------------- */
function showLogin(msg = "") {
  $("#main").hidden = true;
  $("#login").hidden = false;
  $("#login-err").textContent = msg;
  $("#login-pw").value = "";
  if (session?.name) $("#login-name").value = session.name;
  ($("#login-name").value ? $("#login-pw") : $("#login-name")).focus();
}

$("#login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.disabled = true;
  $("#login-err").textContent = "";
  try {
    const d = await call("POST", "/login", { name: $("#login-name").value, password: $("#login-pw").value });
    saveSession({ token: d.token, name: d.name, expiresAt: d.expiresAt });
    showMain();
  } catch (ex) { $("#login-err").textContent = ex.message; }
  finally { btn.disabled = false; $("#login-pw").value = ""; }
});

$("#logout").addEventListener("click", async () => {
  try { await call("POST", "/logout", {}); } catch {}
  saveSession({ name: session?.name });
  showLogin("已登出");
});

/* ---------------- 主畫面與分頁 ---------------- */
let tab = location.hash === "#trees" ? "trees" : "overview"; // LINE 通知裡的連結會直接開「樹木回報」
const views = {};

function showMain() {
  $("#login").hidden = true;
  $("#main").hidden = false;
  $("#who").textContent = `${session.name}・登入到 ${when(session.expiresAt)}`;
  go(tab);
}

$("nav.tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) go(b.dataset.tab);
});

async function go(name) {
  tab = name;
  document.querySelectorAll("nav.tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  const view = $("#view");
  view.innerHTML = `<p class="empty">讀取中…</p>`;
  try { await views[name](view); }
  catch (ex) { view.innerHTML = `<p class="err">${esc(ex.message)}</p>`; }
}

const setReportCount = (n) => setCount("#report-count", n);
function setCount(sel, n) {
  const c = $(sel);
  c.textContent = n;
  c.hidden = !n;
}

/* ---- 總覽 ---- */
views.overview = async (view) => {
  const { overview: o, carbon: cb, stage } = await call("GET", "/overview");
  setReportCount(o.openReports);
  setCount("#tree-count", o.openTreeReports || 0);
  const chip = $("#stage-chip");
  chip.textContent = stage === "test" ? "測試站" : "正式站";
  chip.className = "chip" + (stage === "test" ? " warn" : "");
  chip.hidden = false;
  const stat = (n, label) => `<div class="stat"><b>${Number(n || 0).toLocaleString("zh-TW")}</b><span>${label}</span></div>`;
  view.innerHTML = `
    <div class="stats">
      ${stat(o.players, "玩家")}
      ${stat(o.active7, "最近 7 天有上線")}
      ${stat(o.unlocks, "解鎖紀錄（棵次）")}
      ${stat(o.species, "已被找到的樹種")}
      ${stat(o.teams, "隊伍")}
      ${stat(o.openTreeReports, "未完成的樹木回報")}
      ${stat(o.openReports, "待處理檢舉")}
      ${stat(o.suspended, "停權中")}
    </div>
    ${carbonCard(cb, stat)}
    <div class="card">
      <h2>匯出資料</h2>
      <p class="tiny muted">下載所有玩家的暱稱、解鎖棵數、認識樹種、隊伍、加入與最後上線時間（CSV，Excel 可直接開）。檔案裡沒有姓名、學號、位置。</p>
      <div><button class="btn primary" id="export" type="button">下載玩家資料</button></div>
    </div>`;
  $("#export").onclick = async (e) => {
    e.target.disabled = true;
    try {
      const res = await call("GET", "/export");
      const blob = await res.blob();
      const name = (res.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "fuxing-players.csv";
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast("已下載 " + name);
    } catch (ex) { toast(ex.message); }
    finally { e.target.disabled = false; }
  };
};

// 減碳任務統計（學生自己勾的，沒辦法驗證，只看全校的參與情況）
function carbonCard(cb, stat) {
  if (!cb) return `<div class="card"><h2>減碳任務</h2><p class="tiny muted">資料庫還沒建減碳任務的資料表：請在 D1 Console 執行 db/migrations/0006_carbon.sql。</p></div>`;
  const max = Math.max(1, ...cb.items.map((i) => i.n));
  const rows = [...cb.items].sort((a, b) => b.n - a.n).map((i) => `
    <div class="cb-row"><span>${esc(i.name)}</span><span class="cb-bar"><i style="width:${Math.round((i.n / max) * 100)}%"></i></span><b>${i.n.toLocaleString("zh-TW")}</b></div>`).join("");
  return `
    <div class="card">
      <h2>減碳任務</h2>
      <p class="tiny muted">學生在已認識的樹卡上勾選當天做到的減碳行動，一人一天一張。自己勾的沒辦法驗證，所以只看參與情況，不排名。</p>
      <div class="stats">
        ${stat(cb.today, "今天送出")}
        ${stat(cb.week, "最近 7 天送出")}
        ${stat(cb.cards, "累積送出（人次）")}
        ${stat(cb.players, "參加過的學生")}
      </div>
      <h3 class="tiny muted">各項被勾的次數（累積）</h3>
      <div class="cb-list">${rows}</div>
    </div>`;
}

/* ---- 樹木回報 ---- */
// 緊急的（砍樹、倒樹）伺服器會傳 LINE；這裡看全部、改狀態、標記學校安排的修剪、設定 LINE 群組
let treeFilter = "open";
const CASE_TEXT = { open: "待處理", doing: "處理中", done: "已處理", false: "誤報" };
const LINE_ERR = {
  "no-config": "還沒在 Cloudflare 設定 LINE 金鑰", "no-target": "還沒綁定 LINE 群組", cap: "24 小時內推播太多件，先暫停推播", network: "連不上 LINE",
  "line-400": "LINE 找不到這個群組，請重新綁定", "line-401": "LINE_TOKEN 不正確或已失效", "line-403": "這個 LINE 帳號不能傳訊息到群組", "line-429": "這個月的 LINE 免費則數用完了",
};
const lineErr = (c) => LINE_ERR[c] || `LINE 回覆錯誤（${c}）`;
const taipeiDay = (add = 0) => new Date(Date.now() + 8 * 3600e3 + add * 864e5).toISOString().slice(0, 10);

function lineCard(l) {
  const head = `<h2>LINE 通知</h2>`;
  if (!l.configured) return `<div class="card">${head}<p class="tiny">還沒設定：有人回報砍樹時，手機<b>不會</b>收到通知，只會出現在這一頁。請到 Cloudflare 設定 <code>LINE_TOKEN</code> 和 <code>LINE_SECRET</code>（步驟在專案的 README）。</p></div>`;
  if (!l.target) return `<div class="card">${head}<p class="tiny">金鑰設定好了，還差綁定群組：先把官方帳號加進管理員的 LINE 群組，再按下面的按鈕。</p>
    <div><button class="btn primary" data-act="lbind" type="button">產生綁定碼</button></div><div id="bindbox"></div></div>`;
  return `<div class="card">${head}<p class="tiny">有人回報砍樹或樹倒時，會傳到「<b>${esc(l.target.name)}</b>」（${when(l.target.at)} 綁定）。</p>
    <div class="row"><button class="btn" data-act="ltest" type="button">傳一則測試通知</button><button class="btn" data-act="lbind" type="button">換一個群組</button><button class="btn danger" data-act="lunbind" type="button">停止通知</button></div><div id="bindbox"></div></div>`;
}

views.trees = async (view) => {
  const { cases, plans, line } = await call("GET", "/tree-reports?status=" + treeFilter);
  const active = cases.filter((c) => c.status === "open" || c.status === "doing");
  setCount("#tree-count", active.length);
  const planned = new Set(plans.map((p) => p.tree_id));
  const row = (c) => `<li class="item${c.urgent && c.status === "open" ? " urgent" : ""}">
      <div class="row">
        <span class="grow"><span class="name">${esc(reportKindName(c.kind))}</span>
          ${c.urgent ? `<span class="chip danger">緊急</span>` : ""}
          ${c.reports.length > 1 ? `<span class="chip warn">${c.reports.length} 次回報</span>` : ""}
          ${c.tree_id && planned.has(c.tree_id) ? `<span class="chip">學校安排的修剪</span>` : ""}</span>
        <span class="chip ${c.status === "open" ? "warn" : ""}">${CASE_TEXT[c.status]}</span>
      </div>
      <div>${c.tree_id ? `${esc(c.species)} <span class="tag">423301-${esc(c.tree_id)}</span>・` : ""}${esc(c.place)}</div>
      <ul class="says">${c.reports.map((r) => `<li>${when(r.created_at)}・${r.nickname ? `${esc(r.nickname)} <span class="tag">#${esc(r.tag)}</span>` : "（帳號已刪除）"}${r.kind === c.kind ? "" : `・${esc(reportKindName(r.kind))}`}${r.note ? `：${esc(r.note)}` : ""}</li>`).join("")}</ul>
      <div class="meta">${c.notified_at ? `LINE 已通知（${when(c.notified_at)}）` : c.notify_error ? `<span class="err">LINE 沒有送出：${esc(lineErr(c.notify_error))}</span>` : "沒有傳 LINE"}
        ${c.handled_by ? `<br>${esc(c.handled_by)} 在 ${when(c.handled_at)} 標成「${CASE_TEXT[c.status]}」` : ""}${c.note ? `<br>說明：${esc(c.note)}` : ""}</div>
      <div class="acts">${c.status === "open" ? `<button class="btn" data-act="cset" data-to="doing" data-id="${esc(c.id)}" type="button">處理中</button>` : ""}
        ${c.status === "open" || c.status === "doing" ? `<button class="btn" data-act="cset" data-to="done" data-id="${esc(c.id)}" type="button">已處理</button>
          <button class="btn" data-act="cset" data-to="false" data-id="${esc(c.id)}" type="button">誤報</button>
          ${c.tree_id && c.kind === "cut" ? `<button class="btn" data-act="cplan" data-id="${esc(c.id)}" data-tree="${esc(c.tree_id)}" type="button">這是學校安排的修剪</button>` : ""}`
          : `<button class="btn" data-act="cset" data-to="open" data-id="${esc(c.id)}" type="button">改回待處理</button>`}</div>
    </li>`;
  view.innerHTML = `
    <div class="row">
      <span class="grow tiny muted">學生在樹卡或「我的」頁回報。同一棵樹還沒處理完的回報會併在一起。</span>
      <select id="tf" aria-label="顯示哪些回報"><option value="open">只看未完成</option><option value="all">全部（最近 100 件）</option></select>
    </div>
    ${cases.length ? `<ul class="list">${cases.map(row).join("")}</ul>` : `<p class="empty">${treeFilter === "open" ? "目前沒有未完成的樹木回報。" : "還沒有任何樹木回報。"}</p>`}
    ${lineCard(line)}
    <div class="card"><h2>學校安排的修剪</h2>
      <p class="tiny muted">要修剪哪些樹，先在這裡登記。期限內學生回報「有人在砍樹」時，會看到這是學校安排的，也不會傳 LINE；回報還是會記在上面。</p>
      <form id="planform" class="row">
        <label class="field grow"><span>樹的編號（多棵用空白隔開）</span><input name="trees" placeholder="507462 507806" required></label>
        <label class="field"><span>到哪一天（含當天）</span><input name="until" type="date" min="${taipeiDay()}" value="${taipeiDay()}" required></label>
        <button class="btn primary" type="submit">登記</button>
      </form>
      <p class="err" id="plan-err" role="alert"></p>
      ${plans.length ? `<div class="members">${plans.map((p) => `<span class="member">${esc(p.tree_id)} <span class="tag">到 ${esc(p.until_day)}</span><button data-act="pdel" data-tree="${esc(p.tree_id)}" type="button" aria-label="取消 ${esc(p.tree_id)} 的修剪登記" title="取消登記">✕</button></span>`).join("")}</div>` : `<p class="tiny muted">目前沒有登記。</p>`}
    </div>`;
  $("#tf").value = treeFilter;
  $("#tf").onchange = (e) => { treeFilter = e.target.value; go("trees"); };
  $("#planform").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    e.submitter.disabled = true;
    try { const d = await call("POST", "/tree-plans/save", { treeIds: f.trees.value, until: f.until.value }); toast(`已登記 ${d.saved} 棵`); go("trees"); }
    catch (ex) { $("#plan-err").textContent = ex.message; e.submitter.disabled = false; }
  };
  view.onclick = (e) => treeActions(e);
};

async function treeActions(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { act, id, to, tree } = b.dataset;
  const after = (msg) => (ok) => ok && (toast(msg), go("trees"));
  if (act === "cset") {
    return ask({ title: `標成「${CASE_TEXT[to]}」`, label: "說明（可以不填）", optional: true, okText: "確定",
      onOk: (note) => call("POST", "/tree-reports/status", { id, status: to, note }) }).then(after("已更新"));
  }
  if (act === "cplan") {
    return ask({ title: "這是學校安排的修剪", body: "這筆回報會標成已處理。到下面這天為止，再有人回報這棵樹被砍，不會傳 LINE。", label: "到哪一天（含當天）", type: "date", value: taipeiDay(), okText: "登記",
      onOk: async (until) => { await call("POST", "/tree-plans/save", { treeIds: tree, until }); await call("POST", "/tree-reports/status", { id, status: "done", note: "學校安排的修剪" }); } }).then(after("已登記"));
  }
  if (act === "lunbind") {
    return ask({ title: "停止 LINE 通知？", body: "之後有人回報砍樹或樹倒，手機不會收到通知，只會出現在這一頁。要恢復得重新綁定群組。", okText: "停止通知", danger: true,
      onOk: () => call("POST", "/line/unbind", {}) }).then(after("已停止通知"));
  }
  b.disabled = true;
  try {
    if (act === "pdel") { await call("POST", "/tree-plans/delete", { treeId: tree }); toast("已取消登記"); return go("trees"); }
    if (act === "ltest") { const d = await call("POST", "/line/test", {}); toast(d.error_code ? "沒有送出：" + lineErr(d.error_code) : "已送出，請看 LINE 群組"); }
    if (act === "lbind") {
      const d = await call("POST", "/line/code", {});
      $("#bindbox").innerHTML = `<p class="tiny">在 LINE 群組裡輸入下面這句（${when(d.expiresAt)} 前有效），官方帳號會回覆「綁定成功」：</p><p class="bindcode">綁定 ${esc(d.code)}</p><button class="btn" data-act="lcheck" type="button">我綁好了，重新整理</button>`;
    }
    if (act === "lcheck") return go("trees");
  } catch (ex) { toast(ex.message); }
  b.disabled = false;
}

/* ---- 檢舉 ---- */
let reportFilter = "open";
views.reports = async (view) => {
  const { reports } = await call("GET", "/reports?status=" + reportFilter);
  if (reportFilter === "open") setReportCount(reports.length);
  const statusText = { open: "待處理", done: "已處理", dismissed: "不處理" };
  view.innerHTML = `
    <div class="row" style="margin:12px 0">
      <span class="grow tiny muted">學生在「隊伍」頁檢舉不適當的暱稱。改名或停權後，這位學生的待處理檢舉會自動標成已處理。</span>
      <select id="rf" aria-label="顯示哪些檢舉"><option value="open">只看待處理</option><option value="all">全部（最近 200 筆）</option></select>
    </div>
    ${reports.length ? `<ul class="list">${reports.map((r) => {
      const gone = !r.target_nickname;
      return `<li class="item">
        <div class="row">
          <span class="grow"><span class="name">${gone ? "（帳號已刪除）" : esc(r.target_nickname)}</span> <span class="tag">${gone ? "" : "#" + esc(r.target_tag)}</span>
            ${r.target_status === "suspended" ? `<span class="chip danger">停權中</span>` : ""}
            ${r.open_count > 1 ? `<span class="chip warn">被檢舉 ${r.open_count} 次</span>` : ""}</span>
          <span class="chip ${r.status === "open" ? "warn" : ""}">${statusText[r.status]}</span>
        </div>
        <div class="meta">檢舉原因：暱稱不適當・檢舉人：${r.reporter_nickname ? esc(r.reporter_nickname) + " #" + esc(r.reporter_tag) : "（已刪除）"}・${when(r.created_at)}
          ${r.note ? `<br>處理說明：${esc(r.note)}（${when(r.handled_at)}）` : ""}</div>
        ${r.status === "open" ? `<div class="acts">
          ${gone ? "" : `<button class="btn" data-act="rename" data-id="${esc(r.target_id)}" data-name="${esc(r.target_nickname)}" type="button">幫他改暱稱</button>
          ${r.target_status === "suspended" ? "" : `<button class="btn danger" data-act="suspend" data-id="${esc(r.target_id)}" data-name="${esc(r.target_nickname)}" type="button">停權</button>`}`}
          <button class="btn" data-act="dismiss" data-rid="${esc(r.id)}" type="button">不處理</button>
          <button class="btn" data-act="done" data-rid="${esc(r.id)}" type="button">標成已處理</button>
        </div>` : ""}
      </li>`;
    }).join("")}</ul>` : `<p class="empty">${reportFilter === "open" ? "目前沒有待處理的檢舉。" : "還沒有任何檢舉。"}</p>`}`;
  $("#rf").value = reportFilter;
  $("#rf").onchange = (e) => { reportFilter = e.target.value; go("reports"); };
  view.onclick = (e) => playerActions(e, "reports") || reportActions(e);
};

function reportActions(e) {
  const b = e.target.closest("[data-act=dismiss],[data-act=done]");
  if (!b) return false;
  const done = b.dataset.act === "done";
  ask({
    title: done ? "標成已處理" : "不處理這筆檢舉",
    body: done ? "例如已經口頭提醒學生、學生自己改名了。" : "暱稱沒有問題時使用。",
    label: "說明（可以不填）", value: "", okText: "確定",
    onOk: async (note) => { await call("POST", "/reports/resolve", { id: b.dataset.rid, status: done ? "done" : "dismissed", note }); },
  }).then((ok) => ok && (toast("已更新"), go("reports")));
  return true;
}

/** 檢舉頁和玩家頁共用：改名、停權、恢復、刪除 */
function playerActions(e, back) {
  const b = e.target.closest("[data-act=rename],[data-act=suspend],[data-act=restore],[data-act=delete]");
  if (!b) return false;
  const { id, name } = b.dataset;
  const after = (msg) => (ok) => ok && (toast(msg), go(back));
  if (b.dataset.act === "rename") {
    ask({ title: `幫「${name}」改暱稱`, body: "新暱稱一樣要通過不雅字檢查。學生下次打開遊戲就會看到新暱稱。", label: "新暱稱（2～12 個字）", value: name, okText: "改名",
      onOk: (nickname) => call("POST", "/players/rename", { id, nickname }) }).then(after("暱稱已更新"));
  }
  if (b.dataset.act === "suspend") {
    ask({ title: `停權「${name}」？`, body: "停權後這位學生打不開遊戲，會看到「帳號被老師暫停」。解鎖紀錄會保留，之後可以在「玩家」頁恢復。", okText: "停權", danger: true,
      onOk: () => call("POST", "/players/status", { id, status: "suspended" }) }).then(after("已停權"));
  }
  if (b.dataset.act === "restore") {
    ask({ title: `恢復「${name}」？`, body: "恢復後學生可以繼續玩，紀錄都還在。", okText: "恢復",
      onOk: () => call("POST", "/players/status", { id, status: "active" }) }).then(after("已恢復"));
  }
  if (b.dataset.act === "delete") {
    ask({ title: `刪除「${name}」的帳號？`, body: "暱稱、解鎖紀錄會永久刪除，也會退出隊伍。刪除後不能復原，學生的恢復碼也會失效。", okText: "永久刪除", danger: true,
      onOk: () => call("POST", "/players/delete", { id }) }).then(after("帳號已刪除"));
  }
  return true;
}

/* ---- 玩家 ---- */
let playerQuery = "", playerStatus = "";
views.players = async (view) => {
  const qs = new URLSearchParams({ q: playerQuery, status: playerStatus });
  const { players, total } = await call("GET", "/players?" + qs);
  view.innerHTML = `
    <form class="row" id="pf" style="margin:12px 0">
      <input id="pq" class="grow" placeholder="搜尋暱稱或 #標籤" value="${esc(playerQuery)}" aria-label="搜尋暱稱或標籤">
      <select id="ps" aria-label="狀態"><option value="">全部狀態</option><option value="active">正常</option><option value="suspended">停權中</option></select>
      <button class="btn" type="submit">搜尋</button>
    </form>
    <p class="tiny muted">共 ${total} 位玩家${playerQuery || playerStatus ? `，符合條件 ${players.length} 位` : ""}${players.length >= 200 ? "（只列出最新 200 位，請用搜尋縮小範圍）" : ""}。</p>
    ${players.length ? `<ul class="list">${players.map((p) => `
      <li class="item">
        <div class="row">
          <span class="grow"><span class="name">${esc(p.nickname)}</span> <span class="tag">#${esc(p.tag)}</span>
            ${p.status === "suspended" ? `<span class="chip danger">停權中</span>` : ""}
            ${p.open_reports ? `<span class="chip warn">待處理檢舉 ${p.open_reports}</span>` : ""}</span>
        </div>
        <div class="meta">解鎖 ${p.unlocks} 棵・認識 ${p.species} 種${p.team_name ? `・隊伍：${esc(p.team_name)}` : ""}・加入 ${when(p.created_at)}・最後上線 ${when(p.last_seen_at)}</div>
        <div class="acts">
          <button class="btn" data-act="rename" data-id="${esc(p.id)}" data-name="${esc(p.nickname)}" type="button">改暱稱</button>
          ${p.status === "suspended"
            ? `<button class="btn" data-act="restore" data-id="${esc(p.id)}" data-name="${esc(p.nickname)}" type="button">恢復</button>`
            : `<button class="btn danger" data-act="suspend" data-id="${esc(p.id)}" data-name="${esc(p.nickname)}" type="button">停權</button>`}
          <button class="btn danger" data-act="delete" data-id="${esc(p.id)}" data-name="${esc(p.nickname)}" type="button">刪除帳號</button>
        </div>
      </li>`).join("")}</ul>` : `<p class="empty">找不到符合的玩家。</p>`}`;
  $("#ps").value = playerStatus;
  $("#pf").onsubmit = (e) => { e.preventDefault(); playerQuery = $("#pq").value.trim(); playerStatus = $("#ps").value; go("players"); };
  view.onclick = (e) => playerActions(e, "players");
};

/* ---- 隊伍 ---- */
views.teams = async (view) => {
  const { teams } = await call("GET", "/teams");
  view.innerHTML = `
    <p class="tiny muted" style="margin:12px 0">共 ${teams.length} 個隊伍。移出隊員後，隊員的解鎖紀錄會保留；隊長被移出時，隊長會交給最早加入的隊員。</p>
    ${teams.length ? `<ul class="list">${teams.map((t) => `
      <li class="item">
        <div class="row"><span class="grow"><span class="name">${esc(t.name)}</span> <span class="tag">邀請碼 ${esc(t.code)}</span></span>
          <span class="tiny muted">${t.members.length} 人・建立於 ${when(t.created_at)}</span></div>
        <div class="members">${t.members.map((m) => `
          <span class="member">${m.id === t.owner_id ? "隊長・" : ""}${esc(m.nickname)} <span class="tag">#${esc(m.tag)}</span>
            ${m.status === "suspended" ? `<span class="chip danger">停權</span>` : ""}
            <button data-act="kick" data-pid="${esc(m.id)}" data-name="${esc(m.nickname)}" data-team="${esc(t.name)}" type="button" aria-label="把 ${esc(m.nickname)} 移出隊伍" title="移出隊伍">✕</button></span>`).join("")}</div>
        <div class="acts">
          <button class="btn" data-act="trename" data-id="${esc(t.id)}" data-name="${esc(t.name)}" type="button">改隊名</button>
          <button class="btn danger" data-act="tdelete" data-id="${esc(t.id)}" data-name="${esc(t.name)}" type="button">解散隊伍</button>
        </div>
      </li>`).join("")}</ul>` : `<p class="empty">還沒有任何隊伍。</p>`}`;
  view.onclick = (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const after = (msg) => (ok) => ok && (toast(msg), go("teams"));
    if (b.dataset.act === "kick") {
      ask({ title: `把「${b.dataset.name}」移出「${b.dataset.team}」？`, body: "這位學生的解鎖紀錄會保留，之後可以用邀請碼重新加入。", okText: "移出", danger: true,
        onOk: () => call("POST", "/teams/remove-member", { playerId: b.dataset.pid }) }).then(after("已移出隊伍"));
    }
    if (b.dataset.act === "trename") {
      ask({ title: `幫「${b.dataset.name}」改隊名`, label: "新隊名（2～10 個字）", value: b.dataset.name, okText: "改名",
        onOk: (name) => call("POST", "/teams/rename", { id: b.dataset.id, name }) }).then(after("隊名已更新"));
    }
    if (b.dataset.act === "tdelete") {
      ask({ title: `解散「${b.dataset.name}」？`, body: "所有隊員會退出這個隊伍，邀請碼失效。隊員的解鎖紀錄會保留。", okText: "解散", danger: true,
        onOk: () => call("POST", "/teams/delete", { id: b.dataset.id }) }).then(after("隊伍已解散"));
    }
  };
};

/* ---- 靈籤 ---- */
// 校園的樹種清單和主角樹：直接讀遊戲的資料檔（window.CAMPUS、window.FEATURED_TREES）
let campus = null;
function loadScript(src) {
  return new Promise((ok, bad) => {
    const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: () => bad(new Error("讀不到樹木資料，請重新整理")) });
    document.head.append(s);
  });
}
async function campusData() {
  if (campus) return campus;
  if (!window.CAMPUS) await loadScript(new URL("../data/campus-data.js", import.meta.url));
  if (!window.FEATURED_TREES) await loadScript(new URL("../data/featured.js", import.meta.url));
  const count = {}, spOf = {};
  for (const [id, sp] of window.CAMPUS.trees) { count[sp] = (count[sp] || 0) + 1; spOf[id] = sp; }
  const look = {};
  for (const f of window.FEATURED_TREES || []) if (spOf[f.id]) look[spOf[f.id]] = f.look;
  const species = Object.keys(count).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  return (campus = { species, count, look, spOf });
}

const len = (s) => [...String(s ?? "")].length;
function fortunePreview(f) {
  const g = GRADES[f.grade] || GRADES.small;
  return `<div class="ft-card" style="--g:${esc(g.color)}">
    <div class="ft-head"><span>${f.id ? `第 ${f.id} 籤` : "新的籤"}</span><b>${esc(g.name)}</b></div>
    <p class="ft-note">${esc(g.note)}</p>
    <div class="ft-pw"><div class="ft-poem">${[0, 1, 2, 3].map((i) => `<span>${esc(f.poem?.[i] || "　")}</span>`).join("")}</div></div>
    <dl class="ft-rows"><dt>讀書</dt><dd>${esc(f.study)}</dd><dt>朋友</dt><dd>${esc(f.friend)}</dd><dt>心情</dt><dd>${esc(f.mood)}</dd></dl>
    <div class="ft-task"><b>今日幸運樹：${esc(f.species || "（未選）")}</b>${f.task ? `<p>小任務：${esc(f.task)}</p>` : ""}</div>
    <p class="ft-color"><i style="background:${/^#[0-9a-f]{6}$/i.test(f.color?.[1] || "") ? f.color[1] : "#ccc"}"></i>幸運色：${esc(f.color?.[0] || "")}</p>
  </div>`;
}

let fortunesCache = [];
views.fortunes = async (view) => {
  const [{ fortunes }] = await Promise.all([call("GET", "/fortunes"), campusData()]);
  fortunesCache = fortunes;
  const on = fortunes.filter((f) => f.enabled).length;
  view.innerHTML = `
    <div class="row">
      <span class="grow tiny muted">學生每天從「啟用中」的籤抽一支（同一人同一天固定同一支）。當天已經抽過的學生，看到的是抽到當下的內容，不受修改影響。至少要留一支啟用。</span>
      <button class="btn primary" data-act="fnew" type="button">新增一支籤</button>
    </div>
    <p class="tiny muted">共 ${fortunes.length} 支，啟用 ${on} 支。排在越前面不會比較容易抽到，只是方便整理。</p>
    ${fortunes.length ? `<ul class="list">${fortunes.map((f, i) => `
      <li class="item${f.enabled ? "" : " off"}">
        <div class="row">
          <span class="grow"><span class="name">第 ${f.id} 籤</span> <span class="chip" style="background:${esc(GRADES[f.grade]?.color || "#ccc")};color:#222">${esc(GRADES[f.grade]?.name || f.grade)}</span>
            ${f.enabled ? "" : `<span class="chip warn">停用中</span>`}
            ${campus.count[f.species] ? "" : `<span class="chip danger">幸運樹不在校園清冊</span>`}</span>
          <span class="tiny muted">${esc(f.updatedBy || "")} ${when(f.updatedAt)}</span>
        </div>
        <div>${f.poem.map(esc).join("，")}</div>
        <div class="meta">幸運樹：${esc(f.species)}・幸運色：<i class="sw" style="background:${esc(f.color[1])}"></i>${esc(f.color[0])}・小任務：${esc(f.task)}</div>
        <div class="acts">
          <button class="btn" data-act="fedit" data-id="${f.id}" type="button">編輯</button>
          <button class="btn" data-act="${f.enabled ? "foff" : "fon"}" data-id="${f.id}" type="button">${f.enabled ? "停用" : "啟用"}</button>
          <button class="btn" data-act="fup" data-id="${f.id}" type="button" ${i === 0 ? "disabled" : ""} aria-label="往前移">↑</button>
          <button class="btn" data-act="fdown" data-id="${f.id}" type="button" ${i === fortunes.length - 1 ? "disabled" : ""} aria-label="往後移">↓</button>
          <button class="btn danger" data-act="fdel" data-id="${f.id}" type="button">刪除</button>
        </div>
      </li>`).join("")}</ul>` : `<p class="empty">還沒有籤。學生會抽到遊戲內建的 10 支。</p>`}`;
  view.onclick = async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const id = Number(b.dataset.id), f = fortunesCache.find((x) => x.id === id);
    const act = b.dataset.act;
    try {
      if (act === "fnew") return editFortune(null);
      if (act === "fedit") return editFortune(f);
      if (act === "fon" || act === "foff") {
        await call("POST", "/fortunes/enable", { id, enabled: act === "fon" });
        toast(act === "fon" ? "已啟用" : "已停用"); return go("fortunes");
      }
      if (act === "fup" || act === "fdown") {
        b.disabled = true;
        await call("POST", "/fortunes/move", { id, dir: act === "fup" ? -1 : 1 });
        return go("fortunes");
      }
      if (act === "fdel") {
        ask({ title: `刪除第 ${id} 籤？`, body: `「${f.poem[0]}…」會永久刪除，不能復原。只是暫時不想讓學生抽到的話，用「停用」就好。`, okText: "永久刪除", danger: true,
          onOk: () => call("POST", "/fortunes/delete", { id }) }).then((ok) => ok && (toast("已刪除"), go("fortunes")));
      }
    } catch (ex) { toast(ex.message); go("fortunes"); }
  };
};

/** 新增（f＝null）或編輯一支籤：左邊表單、右邊即時預覽 */
function editFortune(f) {
  const dlg = $("#fdlg"), form = $("#fdlg-form"), err = $("#fdlg-err");
  const blank = { grade: "big", poem: ["", "", "", ""], study: "", friend: "", mood: "", species: "", task: "", color: ["", "#5fcf4a"], enabled: true };
  const cur = structuredClone(f || blank);
  $("#fdlg-title").textContent = f ? `編輯第 ${f.id} 籤` : "新增一支籤";
  const cnt = (v, max) => `<small class="cnt${len(v) > max ? " over" : ""}">${len(v)}/${max}</small>`;
  form.querySelector(".ff").innerHTML = `
    <label class="field"><span>等級</span><select name="grade">${Object.entries(GRADES).map(([k, g]) => `<option value="${k}">${esc(g.name)}（${esc(g.note)}）</option>`).join("")}</select></label>
    <fieldset class="field"><legend>籤詩（四句，每句最多 ${LIMITS.poem} 個字）</legend>
      ${[0, 1, 2, 3].map((i) => `<div class="row"><input class="grow" name="poem${i}" maxlength="20" aria-label="第 ${i + 1} 句" placeholder="第 ${i + 1} 句"><span data-cnt="poem${i}"></span></div>`).join("")}</fieldset>
    ${[["study", "讀書"], ["friend", "朋友"], ["mood", "心情"]].map(([k, n]) => `
      <label class="field"><span>${n}（最多 ${LIMITS.text} 個字）<span data-cnt="${k}"></span></span><textarea name="${k}" rows="2" maxlength="80"></textarea></label>`).join("")}
    <label class="field"><span>今日幸運樹（校園裡的 ${campus.species.length} 種樹，★＝有主角樹）</span>
      <select name="species"><option value="">請選擇</option>${campus.species.map((sp) => `<option value="${esc(sp)}">${campus.look[sp] ? "★ " : ""}${esc(sp)}（${campus.count[sp]} 棵）</option>`).join("")}
        ${cur.species && !campus.count[cur.species] ? `<option value="${esc(cur.species)}">${esc(cur.species)}（不在清冊）</option>` : ""}</select></label>
    <label class="field"><span>小任務（最多 ${LIMITS.task} 個字，學生到樹旁邊可以做的小觀察）<span data-cnt="task"></span></span>
      <textarea name="task" rows="2" maxlength="80"></textarea></label>
    <p class="tiny muted" id="fdlg-look" hidden></p>
    <div class="row">
      <label class="field grow"><span>幸運色名稱（最多 ${LIMITS.colorName} 個字）<span data-cnt="cname"></span></span><input name="cname" maxlength="20"></label>
      <label class="field"><span>顏色</span><input name="chex" type="color"></label>
    </div>
    <label class="row"><input type="checkbox" name="enabled"> 啟用（學生抽得到）</label>`;
  const el = (n) => form.elements[n];
  el("grade").value = cur.grade;
  cur.poem.forEach((l, i) => { el("poem" + i).value = l; });
  for (const k of ["study", "friend", "mood", "species", "task"]) el(k).value = cur[k];
  el("cname").value = cur.color[0];
  el("chex").value = cur.color[1];
  el("enabled").checked = cur.enabled !== false;
  const read = () => ({
    id: f?.id, grade: el("grade").value, poem: [0, 1, 2, 3].map((i) => el("poem" + i).value.trim()),
    study: el("study").value.trim(), friend: el("friend").value.trim(), mood: el("mood").value.trim(),
    species: el("species").value, task: el("task").value.trim(), color: [el("cname").value.trim(), el("chex").value], enabled: el("enabled").checked,
  });
  const refresh = () => {
    const v = read();
    $("#fdlg-preview").innerHTML = fortunePreview(v);
    const max = { study: LIMITS.text, friend: LIMITS.text, mood: LIMITS.text, task: LIMITS.task, cname: LIMITS.colorName };
    form.querySelectorAll("[data-cnt]").forEach((s) => {
      const k = s.dataset.cnt, val = el(k).value.trim();
      s.innerHTML = cnt(val, k.startsWith("poem") ? LIMITS.poem : max[k]);
    });
    // 選了有主角樹的樹種：提供主角樹的觀察提示，一鍵帶進小任務
    const look = campus.look[v.species], tip = $("#fdlg-look");
    tip.hidden = !look || look === v.task;
    if (look) tip.innerHTML = `主角樹的觀察提示：${esc(look)} <button class="btn" type="button" data-uselook>用這句</button>`;
  };
  form.oninput = refresh;
  form.onclick = (e) => { if (e.target.closest("[data-uselook]")) { el("task").value = campus.look[el("species").value] || ""; refresh(); } };
  refresh();
  err.textContent = "";
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (e.submitter?.value !== "ok") return dlg.close();
    const v = read();
    try { cleanFortune(v); } catch (ex) { err.textContent = ex.message; return; }
    e.submitter.disabled = true;
    try {
      await call("POST", "/fortunes/save", v);
      dlg.close();
      toast(f ? "已儲存" : "已新增");
      go("fortunes");
    } catch (ex) { err.textContent = ex.message; }
    finally { e.submitter.disabled = false; }
  };
  dlg.showModal();
}

/* ---- 操作紀錄 ---- */
const ACTIONS = {
  login: "登入", login_fail: "登入失敗（密碼錯誤）", export: "匯出玩家資料",
  report_done: "檢舉標成已處理", report_dismiss: "檢舉不處理",
  player_rename: "改玩家暱稱", player_suspend: "停權", player_restore: "恢復帳號", player_delete: "刪除玩家帳號",
  team_rename: "改隊名", team_remove_member: "移出隊員", team_delete: "解散隊伍",
  fortune_add: "新增靈籤", fortune_edit: "編輯靈籤", fortune_enable: "啟用靈籤", fortune_disable: "停用靈籤",
  fortune_move: "調整靈籤順序", fortune_delete: "刪除靈籤",
  tree_open: "樹木回報改回待處理", tree_doing: "樹木回報標成處理中", tree_done: "樹木回報標成已處理", tree_false: "樹木回報標成誤報",
  plan_add: "登記學校安排的修剪", plan_delete: "取消修剪登記",
  line_code: "產生 LINE 綁定碼", line_bind: "綁定 LINE 群組", line_test: "傳 LINE 測試通知", line_unbind: "停止 LINE 通知",
};

/* ---- 造型獎勵（目前只能看；資料在 public/js/rewards.js，學生端讀同一份） ---- */
const rwItem = (r) => {
  const s = SLOTS[r.k];
  const sw = s?.color ? `<i class="sw" style="background:${esc(r.v)}"></i>` : "";
  return `<span class="rw">${sw}${esc(rewardName(r))}<span class="tiny muted">（${esc(s?.name || r.k)}）</span></span>`;
};
const rwList = (list) => list.length ? list.map(rwItem).join("") : `<span class="tiny muted">—</span>`;
views.rewards = async (view) => {
  await campusData();
  const by = (type) => REWARDS.filter((r) => r.need?.[0] === type);
  const known = new Set(Object.keys(NEED_TYPES));
  const other = REWARDS.filter((r) => !known.has(r.need?.[0]));
  const lvRows = LEVELS.map(([name, xp], i) => {
    const got = by("lv").filter((r) => r.need[1] === i + 1);
    return `<tr><td><b>Lv.${i + 1}</b></td><td>${esc(name)}</td><td class="num">${xp}</td><td>${rwList(got)}</td></tr>`;
  }).join("");
  const treeRows = by("tree").map((r) => {
    const id = String(r.need[1]), sp = campus.spOf[id];
    return `<tr><td>${esc(sp || "（清冊找不到）")}<span class="tiny muted">　#${esc(id)}</span>${sp ? "" : ` <span class="chip danger">編號錯誤</span>`}</td><td>${rwItem(r)}</td></tr>`;
  }).join("");
  const waterRows = [...by("water")].sort((a, b) => a.need[1] - b.need[1])
    .map((r) => `<tr><td class="num">${r.need[1]} 天</td><td>${rwItem(r)}</td></tr>`).join("");
  const carbonRows = [...by("carbon")].sort((a, b) => a.need[1] - b.need[1])
    .map((r) => `<tr><td class="num">${r.need[1]} 天</td><td>${rwItem(r)}</td></tr>`).join("");
  const free = Object.entries(SLOTS).map(([k, s]) => {
    const items = s.list.map((x) => (s.color ? x : x[0])).filter((v) => !rewardFor(k, v) && v !== "none");
    if (!items.length) return "";
    const show = s.color ? items.map((c) => `<i class="sw" style="background:${esc(c)}" title="${esc(c)}"></i>`).join("")
      : items.map((v) => esc(s.list.find(([x]) => x === v)[1])).join("、");
    return `<tr><td>${esc(s.name)}</td><td>${show}</td></tr>`;
  }).join("");
  view.innerHTML = `
    <p class="tiny muted" style="margin:12px 0">學生看不到下面的條件，只會看到上鎖的造型和「多玩就會解鎖更多」。目前這頁只能看；要改送的東西請找開發者改 <code>public/js/rewards.js</code>。</p>
    <h3>角色等級</h3>
    <p class="tiny muted">經驗值：每解鎖一棵樹，第一次認識的樹種 +${XP_NEW}，同一種樹再找到別棵 +${XP_MORE}；每澆一次水 +${XP_WATER}。全校樹都解鎖約 1313（Lv.12），再加上澆水就能往 Lv.13 以後升。</p>
    <table class="tbl"><thead><tr><th>等級</th><th>名稱</th><th class="num">累計經驗值</th><th>送的造型</th></tr></thead><tbody>${lvRows}</tbody></table>
    <h3>解鎖主角樹</h3>
    <table class="tbl"><thead><tr><th>主角樹</th><th>送的造型</th></tr></thead><tbody>${treeRows || `<tr><td colspan="2" class="tiny muted">沒有</td></tr>`}</tbody></table>
    <h3>累積澆水</h3>
    <p class="tiny muted">天數不用連續，一天只算一次。</p>
    <table class="tbl"><thead><tr><th class="num">累積天數</th><th>送的造型</th></tr></thead><tbody>${waterRows || `<tr><td colspan="2" class="tiny muted">沒有</td></tr>`}</tbody></table>
    <h3>累積減碳任務</h3>
    <p class="tiny muted">送出減碳任務的天數，不用連續，一天只算一次；不給經驗值、不影響等級。</p>
    <table class="tbl"><thead><tr><th class="num">累積天數</th><th>送的造型</th></tr></thead><tbody>${carbonRows || `<tr><td colspan="2" class="tiny muted">沒有</td></tr>`}</tbody></table>
    ${other.length ? `<h3>其他條件</h3><table class="tbl"><tbody>${other.map((r) => `<tr><td>${esc(String(r.need?.[0] ?? "（沒寫）"))} ${esc(String(r.need?.[1] ?? ""))}</td><td>${rwItem(r)}</td></tr>`).join("")}</tbody></table>
      <p class="tiny muted">這些條件學生端還不認得，會一直鎖著。</p>` : ""}
    <h3>一開始就能用</h3>
    <table class="tbl"><tbody>${free}</tbody></table>`;
};

views.log = async (view) => {
  const { log } = await call("GET", "/log");
  view.innerHTML = `
    <p class="tiny muted" style="margin:12px 0">最近 200 筆。「誰」是登入時填的稱呼。</p>
    ${log.length ? `<div class="scroll"><table class="log"><thead><tr><th>時間</th><th>誰</th><th>做了什麼</th><th>內容</th></tr></thead><tbody>
      ${log.map((l) => `<tr><td>${when(l.at)}</td><td>${esc(l.label || "")}</td><td>${esc(ACTIONS[l.action] || l.action)}</td><td>${esc(l.detail || "")}</td></tr>`).join("")}
    </tbody></table></div>` : `<p class="empty">還沒有紀錄。</p>`}`;
};

/* ---------------- 啟動 ---------------- */
if (session?.token && session.expiresAt && new Date(session.expiresAt) > new Date()) showMain();
else showLogin();
