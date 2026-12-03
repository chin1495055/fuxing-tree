// 復興大樹 老師管理頁
// 登入狀態存在 sessionStorage：關掉分頁就登出；伺服器端 12 小時後也會失效。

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
// ask({ title, body, label?, value?, okText, danger?, onOk(value) }) → onOk 丟錯時對話框不關、顯示錯誤
function ask({ title, body = "", label = "", value = "", okText = "確定", danger = false, onOk }) {
  const dlg = $("#dlg"), form = $("#dlg-form"), input = $("#dlg-input"), err = $("#dlg-err"), ok = $("#dlg-ok");
  $("#dlg-title").textContent = title;
  $("#dlg-body").textContent = body;
  $("#dlg-body").hidden = !body;
  $("#dlg-field").hidden = !label;
  $("#dlg-label").textContent = label;
  input.value = value;
  input.required = Boolean(label);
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
    dlg.onclose = () => resolve(false);
    dlg.showModal();
    if (label) { input.focus(); input.select(); }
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
let tab = "overview";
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

function setReportCount(n) {
  const c = $("#report-count");
  c.textContent = n;
  c.hidden = !n;
}

/* ---- 總覽 ---- */
views.overview = async (view) => {
  const { overview: o, stage } = await call("GET", "/overview");
  setReportCount(o.openReports);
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
      ${stat(o.openReports, "待處理檢舉")}
      ${stat(o.suspended, "停權中")}
    </div>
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

/* ---- 操作紀錄 ---- */
const ACTIONS = {
  login: "登入", login_fail: "登入失敗（密碼錯誤）", export: "匯出玩家資料",
  report_done: "檢舉標成已處理", report_dismiss: "檢舉不處理",
  player_rename: "改玩家暱稱", player_suspend: "停權", player_restore: "恢復帳號", player_delete: "刪除玩家帳號",
  team_rename: "改隊名", team_remove_member: "移出隊員", team_delete: "解散隊伍",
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
