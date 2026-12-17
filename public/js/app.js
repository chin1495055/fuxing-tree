// 復興大樹 原型：畫面流程、五個分頁、解鎖
import { store } from "./store.js";
import { api } from "./api.js";
import { checkName } from "./moderation.js";
import { createNav } from "./path.js";
import { createTerrain } from "./terrain.js";
import { applyLayoutFixes } from "./layout-fix.js";
import { readPosition, canUnlock, MAX_ACC } from "./geo.js";
import { treeArt } from "./tree-art.js";
// 圖鑑圖片（霧面樹脂公仔風）：一般樹是去背的樹，主角樹是有臉的樹精（四視圖可以拖曳轉著看）
import { dexImg, hasSpirit, spiritStrip } from "./dex-art.js";
// 隊伍動態的日期（伺服器給臺北日期 YYYY-MM-DD）→ 今天／昨天／N 天前／M 月 D 日
function dayLabel(day) {
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const n = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  if (n <= 0) return "今天";
  if (n === 1) return "昨天";
  if (n < 7) return `${n} 天前`;
  const [, m, d] = day.split("-").map(Number);
  return `${m} 月 ${d} 日`;
}
import { SFX, isMuted, setMuted } from "./sfx.js";
import { dailyFeatured } from "./daily.js";
import { drawFortune, GRADES, FORTUNES } from "./fortune.js";
import { ZONES } from "./zones.js";
import { SHIRTS, PANTS, SKINS, HATS, SHOES, HAIRS, HAIR_COLORS, BACKS, HANDS, SHOULDERS, ACC_KEYS, FACES, PRINTS, xpFrom, xpFromWater, LEVELS, levelOf,
  REWARDS, rewardFor, rewardName, rewardOpen as rewardOpenIn, openRewards as openRewardsIn } from "./rewards.js";
import { isKind as isWxKind } from "./weather.js";
import { CARBON_TASKS } from "./carbon.js";
import { REPORT_KINDS, REPORT_NOTE_MAX, REPORT_ZONES, isUrgent } from "./tree-report.js";
import { BADGE_FIELDS, badgeSvg, badgeOptionSvg, badgeGrowth } from "./badge.js";// 小圖示：彩色徽章（b-）或跟著文字顏色的線條圖示（i-）
const mi = (id) => `<svg class="mi ${id.startsWith("i-") ? "line" : ""}" aria-hidden="true"><use href="#${id}"/></svg>`;

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const short = (sp) => sp.split("/")[0];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ================= 載入畫面 ================= */
function say(msg, p) {
  $("#boot-msg").textContent = msg;
  $("#boot-bar").style.transform = `scaleX(${p})`;
  // 只用 setTimeout：分頁在背景時 requestAnimationFrame 不會觸發，啟動會卡住
  return new Promise((r) => setTimeout(r, 30));
}
// 載入畫面的樹精：四視圖載好後，換成會自己慢慢轉身的同一隻（載入很快結束就來不及換，也沒關係）
function bootSpin() {
  const logo = $(".boot-logo"), img = $("#boot-art");
  const slug = img?.src.match(/spirit-([\w-]+)-t\.webp/)?.[1];
  if (!logo || !slug || reduced) return;
  const strip = new Image();
  strip.onload = () => {
    if (!document.body.classList.contains("loading")) return;
    const d = document.createElement("div");
    d.className = "spirit-turn";
    d.style.backgroundImage = `url(${strip.src})`;
    logo.append(d);
    logo.classList.add("spin");
    // 載入畫面淡出後拿掉，免得看不見了還一直重畫
    const mo = new MutationObserver(() => { if (!document.body.classList.contains("loading")) { mo.disconnect(); setTimeout(() => { d.remove(); logo.classList.remove("spin"); }, 500); } });
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  };
  strip.src = `img/dex/spirit-${slug}.webp`;
}
function bootFail(msg) {
  document.body.classList.add("loading", "failed");
  $("#boot-msg").textContent = msg;
  $("#boot-retry").hidden = false;
  $("#boot-retry").onclick = () => location.reload();
}

/* ================= 畫質（裝置分級＋當機自動降級） ================= */
// 做法參考 Abyssal Garden (c) 2026 Maksymilian Dendura, MIT License
function pickQuality() {
  const touch = matchMedia("(pointer:coarse)").matches;
  const mem = navigator.deviceMemory;
  let lv = store.get("quality");
  // 12/11 以前 iPhone 都被自動設成低畫質：重新判斷一次（只做一次，之後尊重學生自己選的）
  if (!store.get("quality.rev2")) { if (lv === 2 && touch && mem === undefined) lv = null; store.set("quality.rev2", 1); }
  // iPhone 的 Safari 不提供 deviceMemory：當成中畫質（有陰影、有窗戶）；真的跑不動，下面的當機自動降級會降到低
  if (lv === null) lv = touch ? (mem === undefined || mem >= 8 ? 1 : 2) : (mem && mem <= 4 ? 2 : 0);
  if (store.get("loading") && lv < 2) lv++;
  store.set("quality", lv);
  store.set("loading", 1);
  addEventListener("pagehide", () => store.set("loading", 0));
  return lv;
}

/* ================= 資料 ================= */
const C = window.CAMPUS;
applyLayoutFixes(C); // 行政大樓位置、司令台、廣場上的路、中正堂門口的樹（layout-fix.js）；要在讀樹木資料之前
const trees = C.trees.map(([id, sp, origin, status, x, z]) => ({ id, sp, origin, status, x, z }));
const treeById = Object.fromEntries(trees.map((t) => [t.id, t]));
const spCount = trees.reduce((m, t) => ((m[t.sp] = (m[t.sp] || 0) + 1), m), {});
const spOrigin = Object.fromEntries(trees.map((t) => [t.sp, t.origin]));
const SPECIES = Object.keys(spCount).sort((a, b) => spCount[b] - spCount[a] || a.localeCompare(b, "zh-Hant"));
const FEATURED = (window.FEATURED_TREES || [])
  .filter((f) => treeById[f.id])
  .map((f, i) => ({ ...treeById[f.id], ...f, no: String(i + 1).padStart(2, "0") }));
const featuredById = Object.fromEntries(FEATURED.map((f) => [f.id, f]));
const featuredSpecies = new Set(FEATURED.map((f) => f.sp));
// 開發者工具用：挑 3 棵不同樹種的一般樹
const SAMPLE_OTHERS = [...new Map(trees.filter((t) => !featuredById[t.id] && !featuredSpecies.has(t.sp)).map((t) => [t.sp, t])).values()].slice(0, 3);

const centroid = (poly) => {
  const p = poly.slice(0, -1);
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
};
C.buildings.forEach((b) => { b.c = centroid(b.poly); b.h = (b.levels || (b.kind === "dormitory" ? 4 : 3)) * 3.6; });
// 山坡地形（terrain.js）：會補上每棟的 floor（一樓地面高度）、top（屋頂高度）
const terrain = createTerrain(C);

function segDist(px, pz, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}
const DIRS = ["東", "東北", "北", "西北", "西", "西南", "南", "東南"];
const dirOf = (dx, dz) => DIRS[(Math.round(Math.atan2(-dz, dx) / (Math.PI / 4)) + 8) % 8];
function whereText(x, z) {
  let best = null;
  for (const b of C.buildings) {
    let d = Infinity;
    for (let i = 0; i < b.poly.length - 1; i++) d = Math.min(d, segDist(x, z, b.poly[i], b.poly[i + 1]));
    if (!best || d < best.d) best = { b, d };
  }
  const dir = dirOf(x - best.b.c[0], z - best.b.c[1]);
  return best.d < 3 ? `${best.b.name}${dir}側旁` : `${best.b.name}${dir}側約 ${Math.round(best.d)} 公尺`;
}
// 樹種插圖（Q 版 SVG，見 tree-art.js）。awake=false 是睡著的臉＝還沒認識
// 樹種小圖：有圖鑑圖片就用圖片（主角樹＝樹精、一般樹＝樹），沒有才用程式畫的 SVG
const icon = (sp, awake = true) => dexImg(sp, { awake }) || treeArt(sp, { awake });
const badge = (o) => `<span class="badge ${esc(o)}">${esc(o)}</span>`;

/* ================= 狀態 ================= */
let world = null, nav = null, player = null, unlocks = {}, team = null;
// 澆水狀態（伺服器給）：today 臺北日期、limit 一天幾次、todayTrees 今天澆過的樹、days 累積天數、counts 每棵樹澆過幾次。
// null＝伺服器還沒有澆水功能（資料表還沒建），畫面就不顯示澆水。
let water = null;
const waterLeft = () => (water ? Math.max(0, water.limit - (water.used ?? water.todayTrees.length)) : 0);
// 今日主角樹（每天輪一棵，規則在 daily.js）：伺服器給的為準，沒有就用手機日期自己算
const taipeiToday = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const dailyId = () => water?.bonusTree || dailyFeatured(taipeiToday());
// 今天能不能澆這棵：今天還沒澆過，而且（是今日主角樹＝不算次數，或還有次數）
const canWater = (id) => !!water && !!unlocks[id] && !water.todayTrees.includes(id) && (id === dailyId() || waterLeft() > 0);
// 減碳任務狀態（伺服器給）：today、todayItems 今天勾了哪些（還沒送是 null）、todayTree 今天送給哪棵、days 累積天數。
// null＝伺服器還沒有減碳任務（資料表還沒建），樹卡就不顯示這個按鈕。
let carbon = null;
// 最近一次定位：澆水要「人在樹旁」，用最近 3 分鐘內的定位判斷（位置只留在手機上）
let lastFix = null;
const FIX_TTL = 3 * 60e3;
// 12/17：花臺裡的樹照使用者的照片種，跟清冊座標可能差好幾公尺：離「清冊座標」或「地圖上的位置」近的那個算數
const treeDist = (t, x, z) => { const d = Math.hypot(t.x - x, t.z - z), p = world?.treeAt(t.id); return p?.planted ? Math.min(d, Math.hypot(p.x - x, p.z - z)) : d; };
const nearByFix = (t) => lastFix && Date.now() - lastFix.t < FIX_TTL && canUnlock(treeDist(t, lastFix.x, lastFix.z), lastFix.acc);
let stage = "production"; // local（本機預覽）／test（測試站）／production（正式站）；開發者工具只在非正式站顯示
const unlockedSpecies = () => new Set(Object.keys(unlocks).map((id) => treeById[id]?.sp).filter(Boolean));
// 測試用「全開」（2026-12-12）：只改這支手機的畫面，圖鑑全部看得到、造型全部能穿；不改伺服器上的解鎖紀錄、不加經驗值。正式站不會生效。
const devAll = () => stage !== "production" && !!store.get("dev.all");
const dexSpecies = () => (devAll() ? new Set(SPECIES) : unlockedSpecies());

/* ================= 小工具 ================= */
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}
let modalCleanup = null;
function modal(html, onClick) {
  const wrap = $("#modal"), body = $("#modal-body");
  body.innerHTML = html;
  wrap.hidden = false;
  modalCleanup?.(); modalCleanup = null;   // 上一個視窗留下的東西（例如黏土公仔的 3D）先收掉
  const close = () => { wrap.hidden = true; wrap.onclick = null; modalCleanup?.(); modalCleanup = null; };
  wrap.onclick = (e) => {
    if (e.target === wrap || e.target.closest("[data-close]")) return close();
    onClick?.(e, close);
  };
  body.querySelector("input, .btn.primary")?.focus();
  return { close, body };
}
function confirmBox(title, text, okText = "確定") {
  return new Promise((resolve) => {
    modal(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
      <div class="row-btns"><button class="btn" data-close type="button">取消</button><button class="btn primary" data-ok type="button">${esc(okText)}</button></div>`,
      (e, close) => { if (e.target.closest("[data-ok]")) { close(); resolve(true); } });
    const wrap = $("#modal");
    const prev = wrap.onclick;
    wrap.onclick = (e) => { if (e.target === wrap || e.target.closest("[data-close]")) resolve(false); prev(e); };
  });
}

/* ================= 分頁 ================= */
let current = "map";
let preview = null;
function go(tab) {
  current = tab;
  document.querySelectorAll(".tab").forEach((el) => el.classList.toggle("active", el.dataset.tab === tab));
  document.querySelectorAll(".nav button").forEach((b) => b.classList.toggle("on", b.dataset.go === tab));
  world?.setActive(tab === "map");
  if (tab === "map") fitPills();   // 在別的分頁時轉了手機方向，回地圖重新排
  if (tab !== "avatar") preview?.stop();
  ({ avatar: renderAvatar, dex: renderDex, me: renderMe, team: renderTeam })[tab]?.();
}
document.querySelector(".nav").addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]");
  if (b) go(b.dataset.go);
});

/* ================= 地圖：樹卡片 ================= */
const sheet = $("#sheet");
function closeSheet() { sheet.classList.remove("open"); sheet.setAttribute("aria-hidden", "true"); world?.select(null); }
$("#sheet-close").addEventListener("click", closeSheet);
$("#sheet-report").addEventListener("click", () => { if (sheetId) openReport(sheetId); });

function treeCard(id) {
  const t = treeById[id], f = featuredById[id], u = unlocks[id];
  const status = u
    ? `<span class="badge ok">已解鎖・${new Date(u.at).toLocaleDateString("zh-TW")}</span>`
    : `<span class="badge lock">${mi("i-lock")} 還沒解鎖</span>`;
  const how = u ? "" : `<p class="howto">站到這棵樹旁邊（5 公尺內），按地圖右下角的綠色定位按鈕（準星圖示）就能解鎖。${f ? "這是主角樹，GPS 不準時也可以用手機相機掃樹上的 QR 樹牌。" : ""}</p>`;
  // 2026-12-09 使用者：樹卡不顯示「主角樹」和樹木編號、已解鎖不寫用什麼方式
  // 12/17 使用者：要核對樹的位置和大小，本機和測試站顯示清冊編號；正式站（和連不上伺服器、分不出是哪一站時）不顯示
  const no = stage === "local" || stage === "test" ? `<span class="badge">423301-${esc(id)}</span>` : "";
  const head = `
    <h2>${esc(t.sp)}</h2>
    <div class="badges">${no}${badge(t.origin)}${t.status === "正常" ? "" : `<span class="badge warn">${esc(t.status)}</span>`}${status}</div>
    <p class="visits" id="visits" aria-live="polite">${visitsText(visitCache.get(id)?.v)}</p>`;
  const facts = `
    <dl class="facts">
      <dt>位置</dt><dd>${esc(whereText(t.x, t.z))}</dd>
      ${f ? `<dt>季節</dt><dd>${esc(f.season)}</dd>` : ""}
      <dt>全校同種</dt><dd>${spCount[t.sp]} 棵</dd>
    </dl>`;
  const w = u ? waterBlock(id) + carbonBlock(id) : "";
  const today = id === dailyId()
    ? `<div class="daily-note">${mi("b-star")}<span><b>今日主角樹</b>${u ? "：今天幫它澆水不算次數" : "：認識它之後，今天幫它澆水不算次數"}</span></div>` : "";
  if (f) return `${today}${head}${w}<p class="desc">${esc(f.desc)}</p>${facts}<p class="look"><b>現場觀察：</b>${esc(f.look)}</p>${how}`;
  return `${head}${w}${facts}${how}`;
}
// 樹卡片上的澆水區：已認識的樹才有
function waterBlock(id) {
  if (!water) return "";
  const n = water.counts[id] || 0, done = water.todayTrees.includes(id), left = waterLeft(), bonus = id === dailyId();
  let act;
  if (done) act = `<span class="water-state ok">${mi("b-drop")} 今天澆過了，明天再來</span>`;
  else if (!canWater(id)) act = `<span class="water-state">今天的澆水次數用完了，明天再來</span>`;
  else if (nearByFix(treeById[id])) act = `<button class="btn primary water-btn" data-water="${esc(id)}" type="button">${mi("b-drop")} 澆水${bonus ? "（今日主角樹，不算次數）" : water.limit > 1 ? `（今天還有 ${left} 次）` : ""}</button>`;
  else act = `<span class="water-state">站在這棵樹旁邊按定位（準星）後，就能幫它澆水</span>`;
  return `<div class="water-box">${act}<p class="tiny muted">${n ? `你幫這棵樹澆過 ${n} 次水・` : ""}遊戲裡的澆水，不用真的倒水喔</p></div>`;
}
// 樹卡片上的減碳任務：已認識的樹才有，不用站在樹旁。一天一張，送出後當天還能補勾
function carbonBlock(id) {
  if (!carbon) return "";
  const sent = carbon.todayItems, toThis = carbon.todayTree === id;
  const note = sent
    ? `今天已經送出 ${sent.length} 項${toThis ? "給這棵樹" : `給${esc(short(treeById[carbon.todayTree]?.sp || "另一棵樹"))}`}，還可以補勾`
    : "勾選今天做到的減碳行動，送給這棵樹";
  return `<div class="carbon-box"><button class="btn carbon-btn" data-carbon="${esc(id)}" type="button">${mi("b-leaf")} ${sent ? "補勾今天的減碳任務" : "減碳任務"}</button>
    <p class="tiny muted">${note}</p></div>`;
}
// 全校足跡：最近 7 天幾個人來過（只有人數）。同一棵樹 1 分鐘內不重複問伺服器
const visitCache = new Map();
function visitsText(v) {
  if (!v) return "";
  if (v.week > 0) return `${mi("i-person")} 這週有 <b>${v.week}</b> 個人來看過這棵樹`;
  if (v.total > 0) return `${mi("i-person")} 這週還沒有人來看它，去陪陪它吧`;
  return `${mi("i-person")} 還沒有人來認識過它，你可以當第一個！`;
}
async function loadVisits(id, force = false) {
  const c = visitCache.get(id);
  if (!force && c && Date.now() - c.t < 60e3) return;
  try {
    const v = await api.visits(id);
    visitCache.set(id, { v, t: Date.now() });
    const el = $("#visits");
    if (el && sheetId === id) el.innerHTML = visitsText(v);
  } catch { /* 拿不到就不顯示 */ }
}
let sheetId = null;
function openSheet(id) {
  sheetId = id;
  $("#sheet-body").innerHTML = treeCard(id);
  loadVisits(id);
  $("#sheet-body").onclick = (e) => {
    const b = e.target.closest("[data-water]");
    if (b) return doWater(b.dataset.water);
    const c = e.target.closest("[data-carbon]");
    if (c) openCarbon(c.dataset.carbon);
  };
  sheet.classList.add("open");
  sheet.setAttribute("aria-hidden", "false");
  sheet.scrollTop = 0;
  world.select(id);
}

/* ================= 地圖：移動 ================= */
function savePos() { store.set("pos", world.me); }
function walkToTree(id) {
  const t = world.treeAt(id) || treeById[id]; // 走到畫面上那棵樹旁邊
  const me = world.me;
  const d = Math.hypot(me.x - t.x, me.z - t.z);
  world.select(id);
  if (d < 4.5) return openSheet(id);
  const k = 3 / (d || 1);
  const target = t.stand ? nav.nearestWalkable(...t.stand) : nav.nearestWalkable(t.x + (me.x - t.x) * k, t.z + (me.z - t.z) * k);
  const path = target && nav.findPath([me.x, me.z], target);
  if (!path) { toast("走不到那棵樹，先幫你打開資料"); return openSheet(id); }
  closeSheet();
  world.select(id);
  world.walk(path, () => { savePos(); openSheet(id); });
}
function walkToPoint(x, z) {
  closeSheet();
  const me = world.me;
  const path = nav.findPath([me.x, me.z], [x, z]);
  if (!path) return toast("那裡走不過去");
  world.walk(path, savePos);
}

/* ================= 解鎖 ================= */
async function doUnlock(id, method, key) {
  const before = unlockedSpecies();
  const lvBefore = levelOf(xpOf()), rewBefore = openRewards(lvBefore.lv, unlocks);
  let res;
  try { res = await api.unlock(id, method, key, treeById[id].sp); }
  catch (err) { toast(err.message, 4000); openSheet(id); return; }
  visitCache.delete(id);
  unlocks = await api.getUnlocks();
  world.setUnlocked(unlocks);
  refreshHud();
  const t = treeById[id];
  const newSp = !before.has(t.sp);
  if (!res.first) { toast(`${short(t.sp)}之前已經解鎖過了`); openSheet(id); return; }
  const lvNow = levelOf(xpOf());
  const xpGain = lvNow.xp - lvBefore.xp;
  const gained = REWARDS.filter((r) => rewardOpen(r, lvNow.lv, unlocks) && !rewBefore.has(r.k + r.v));
  const lvUp = lvNow.lv > lvBefore.lv;
  const card = await rewardCard(gained);
  // 演出：主角樹的公仔（或樹的插圖）彈出來，四周噴出葉子和花瓣；配上合成的提示音
  const feat = !!featuredById[id];
  const art = icon(t.sp);
  const BURST = ["#7fdc5a", "#ffd23f", "#ff8fae", "#5fc8f5", "#ff8877", "#b49cf0"];
  const burst = reduced ? "" : Array.from({ length: 14 }, (_, i) =>
    `<i style="--a:${(i / 14) * 360 + (i % 3) * 9}deg;--c:${BURST[i % BURST.length]};--d:${70 + (i % 4) * 16}px;--s:${0.7 + (i % 3) * 0.25}"></i>`).join("");
  modal(`
    <div class="celebrate ${feat ? "feat" : ""}"><div class="burst" aria-hidden="true">${burst}</div><div class="pop" aria-hidden="true">${art}</div></div>
    <h1>${feat ? "找到主角樹了！" : "解鎖成功！"}</h1>
    <p style="text-align:center">你認識了 <b>${esc(t.sp)}</b>${feat ? "（主角樹）" : ""}</p>
    ${newSp ? `<p class="muted" style="text-align:center">${mi("i-book")} 圖鑑新增一種樹，目前 ${unlockedSpecies().size} / ${SPECIES.length} 種</p>` : `<p class="muted" style="text-align:center">這個樹種已經在圖鑑裡了，又多找到一棵！</p>`}
    ${xpGain > 0 ? `<p class="xp-gain"><span><b>+${xpGain} 經驗值</b>${newSp ? "（第一次認識這種樹）" : ""}</span><span class="tiny muted">${lvNow.next ? `再 ${lvNow.next} 升到 Lv.${lvNow.lv + 1}` : "已經是最高等級"}</span></p>` : ""}
    ${lvUp ? `<div class="reward-card">升級了！<b>Lv.${lvNow.lv}「${esc(lvNow.name)}」</b></div>` : ""}
    ${card}
    <div class="row-btns">${gained.length ? `<button class="btn" data-dress type="button">去換裝</button>` : ""}<button class="btn primary big" data-close type="button">好</button></div>`,
    (e, close) => { if (e.target.closest("[data-dress]")) { close(); dressUp(gained); } });
  refreshAvDot();
  SFX.unlock();
  if (newSp) SFX.newSpecies();
  if (lvUp || gained.length) SFX.levelUp();
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(lvUp || feat ? [40, 60, 40] : 30);
  openSheet(id);
}

/* ================= 地圖右上角可收合按鈕 ================= */
// 預設：靈籤展開（抽過就收）、主角樹收合。做完當下自動收（抽完籤、澆完今日主角樹）；
// 學生點圖示可以展開／收合，選擇記到當天（fuxing.pills），過了午夜回到預設。
// 兩個都展開但一行塞不下時，收起另一個（剛展開的那個留著）。
function pillMin(k) {
  const s = store.get("pills");
  if (s?.day === taipeiToday() && typeof s[k] === "boolean") return s[k];
  return k === "daily" ? true : fortuneDrawn();
}
function applyPill(k) {
  const el = $(`#${k}-pill`), min = pillMin(k), name = el.dataset.name;
  el.classList.toggle("min", min);
  const tog = el.querySelector(".pill-tog"), main = el.querySelector(".pill-main");
  tog.setAttribute("aria-expanded", String(!min));
  tog.setAttribute("aria-label", (min ? "展開" : "收合") + name);
  tog.title = (min ? "展開" : "收合") + name;
  main.tabIndex = min ? -1 : 0;           // 收起來時文字看不到，也不給鍵盤停留
  main.setAttribute("aria-hidden", String(min));
  fitBrand();
}
function setPillMin(k, min) {
  const s = store.get("pills"), day = taipeiToday();
  store.set("pills", { ...(s?.day === day ? s : {}), day, [k]: min });
  applyPill(k);
}
// 某個元素在某個狀態下（收合或展開）多寬：複製一份藏起來量（不會觸發動畫、量到的是動畫結束後的寬度）
function widthAs(el, cls, on) {
  const c = el.cloneNode(true);
  c.removeAttribute("id");
  c.classList.toggle(cls, on);
  c.hidden = false;
  c.querySelectorAll("img").forEach((i) => i.removeAttribute("src"));   // 量寬度用的複製品不要再抓一次圖（大小由 width/height 決定）
  c.style.cssText = "position:absolute;visibility:hidden;left:0;top:0";
  el.parentNode.appendChild(c);
  const w = c.getBoundingClientRect().width;
  c.remove();
  return w;
}
const pillFullWidth = (el) => widthAs(el, "min", false);
const BRAND_MINI_W = 42;
// 右上角按鈕照目前收合／展開狀態，總共要多寬
function pillsWidth(allOpen = false) {
  const els = ["daily", "fortune"].map((k) => [k, $(`#${k}-pill`)]).filter(([, el]) => !el.hidden);
  return els.reduce((s, [k, el]) => s + widthAs(el, "min", allOpen ? false : pillMin(k)), 0) + (els.length - 1) * 8;
}
// 兩個都展開時，放不放得下（「復興大樹」可以收成校徽，所以用校徽的寬度算）
function pillsFit() {
  if ($("#daily-pill").hidden) return true;
  return pillsWidth(true) <= $(".topbar").clientWidth - BRAND_MINI_W - 8;
}
// 「復興大樹」＋右上角按鈕一排放不下 → 「復興大樹」收成校徽圖示（按鈕文字永遠完整，12/06 使用者要求）
function fitBrand() {
  const bar = $(".topbar"), brand = $(".brand");
  if (!bar.clientWidth) return;   // 地圖分頁沒顯示時量不到，回到地圖（resize／切分頁）再算
  brand.classList.toggle("mini", widthAs(brand, "mini", false) + 8 + pillsWidth() > bar.clientWidth);
}
{ // 校徽圖檔還沒放或載不到：收合時改顯示「復」字
  const img = $(".brand-emblem");
  const bad = () => $(".brand").classList.add("no-emblem");
  if (img.complete && !img.naturalWidth) bad(); else img.addEventListener("error", bad);
}
// keep：剛被學生展開、要留著的那一個；沒給就優先收主角樹（靈籤是主要功能）
function fitPills(keep) {
  if (!pillMin("daily") && !pillMin("fortune") && !pillsFit()) setPillMin(keep === "daily" ? "fortune" : "daily", true);
  fitBrand();
}
function setupPill(k, act) {
  const el = $(`#${k}-pill`);
  el.querySelector(".pill-tog").addEventListener("click", () => {
    SFX.tap();
    const open = pillMin(k);
    setPillMin(k, !open);
    if (open) fitPills(k);
  });
  el.querySelector(".pill-main").addEventListener("click", () => { if (!pillMin(k)) act(); });
  applyPill(k);
}

/* ================= 今日主角樹 ================= */
// 地圖上那一棵發光＋上方「今日主角樹」按鈕（點了鏡頭飛過去、打開樹卡片）。今天澆過它，按鈕變灰並收合。
let dailyShown = null, dailyWasDone = null;
function refreshDaily() {
  const id = dailyId(), pill = $("#daily-pill");
  if (!treeById[id]) { pill.hidden = true; fitBrand(); return; }
  if (id !== dailyShown) { world.setDaily(id); dailyShown = id; dailyWasDone = null; }
  pill.hidden = false;
  const done = !!water?.todayTrees.includes(id);
  if (done && dailyWasDone === false) setPillMin("daily", true);   // 剛澆完：收起來
  dailyWasDone = done;
  pill.classList.toggle("done", done);
  pill.querySelector(".pill-txt").textContent = done ? "今日主角樹・已澆水" : "今日主角樹";
  pill.querySelector(".pill-main").setAttribute("aria-label", done ? "今日主角樹（已澆水）" : "今日主角樹");
  applyPill("daily");
}
function goDaily() {
  const id = dailyId(), p = world.featuredPos(id);
  if (!p) return;
  world.focus(p.x, p.z, 60);
  openSheet(id);
}

/* ================= 大樹靈籤 ================= */
// 每天一支、只有好籤；抽到哪支由 fortune.js 用「玩家編號＋臺北日期」從啟用中的籤挑，不能重抽。
// 籤由老師在管理頁編輯（12/07）：開頁時跟伺服器拿啟用中的清單，存一份在手機（fuxing.fortunes）給沒網路時用；都沒有就用內建的。
// 抽到的那支整支記在手機（fuxing.fortune＝{day, f}），當天有效：老師當天改籤，不影響已經抽過的人。
const fortuneWho = () => player.id ?? `${player.nickname}#${player.tag}`;
let fortuneList = store.get("fortunes") || FORTUNES;
async function loadFortunes() {
  try {
    const list = await api.getFortunes();
    if (Array.isArray(list) && list.length) { fortuneList = list; store.set("fortunes", list); }
  } catch { /* 連不上：用手機上的或內建的 */ }
}
// 舊版只記日期字串（fuxing.fortune＝"YYYY-MM-DD"），也算今天抽過
const fortuneDrawn = () => { const s = store.get("fortune"); return s === taipeiToday() || s?.day === taipeiToday(); };
function todayFortune() {
  const s = store.get("fortune");
  return s?.day === taipeiToday() && s.f ? s.f : drawFortune(fortuneWho(), taipeiToday(), fortuneList);
}
// 今日幸運樹 → 地圖上要帶學生去的那一棵：這個樹種有主角樹就用主角樹，不然用離小人最近的一棵
function fortuneTree(sp) {
  const ft = FEATURED.find((x) => x.sp === sp);
  if (ft && treeById[ft.id]) return treeById[ft.id];
  const me = world.me, d = (t) => Math.hypot(t.x - me.x, t.z - me.z);
  return trees.filter((t) => t.sp === sp).sort((a, b) => d(a) - d(b))[0] || null;
}
function refreshFortune() {
  const pill = $("#fortune-pill"), drawn = fortuneDrawn();
  pill.querySelector(".dot").hidden = drawn;
  pill.classList.toggle("new", !drawn);
  pill.querySelector(".pill-main").setAttribute("aria-label", drawn ? "大樹靈籤（今天抽過了）" : "大樹靈籤（今天還沒抽）");
  applyPill("fortune");
}
function fortuneHtml(f) {
  const g = GRADES[f.grade] || GRADES.small, sp = f.species || "", t = fortuneTree(sp);
  const row = (k, v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
  return `<div class="fortune-res">
    <h2 class="ft-title">今天的大樹靈籤</h2>
    <div class="ft-card" style="--g:${g.color}">
      <div class="ft-head"><span class="ft-no">第 ${f.no} 籤</span><span class="ft-grade">${g.name}</span></div>
      <p class="ft-note">${esc(g.note)}</p>
      <div class="ft-poem">${f.poem.map((l) => `<span>${esc(l)}</span>`).join("")}</div>
      <dl class="ft-rows">${row("讀書", f.study)}${row("朋友", f.friend)}${row("心情", f.mood)}</dl>
      ${sp ? `<div class="ft-task">${t ? icon(sp) : ""}<div><b>今日幸運樹：${esc(short(sp))}</b>${f.task ? `<p>小任務：${esc(f.task)}</p>` : ""}</div></div>` : ""}
      <p class="ft-color"><i style="background:${f.color[1]}"></i>幸運色：${esc(f.color[0])}</p>
    </div>
    <div class="row-btns">${t ? `<button class="btn primary" data-ft-tree type="button">去找這棵樹</button>` : ""}<button class="btn" data-close type="button">好</button></div>
    <p class="tiny muted ft-foot">大樹給你的小祝福，好玩就好。明天再來抽新的一支！</p>
  </div>`;
}
function openFortune() {
  const day = taipeiToday(), f = todayFortune();
  const goTree = (close) => {
    const t = fortuneTree(f.species);
    close();
    if (!t) return;
    world.focus(t.x, t.z, 60);
    openSheet(t.id);
  };
  if (fortuneDrawn()) {
    modal(fortuneHtml(f), (e, close) => { if (e.target.closest("[data-ft-tree]")) goTree(close); });
    return;
  }
  let busy = false;
  // 手機才偵測搖晃（桌機沒有加速度計）；iOS 13+ 要在點按當下要權限，這裡就是點籤筒打開視窗的那一下
  const canMotion = "DeviceMotionEvent" in window && matchMedia("(pointer: coarse)").matches;
  const m = modal(`<div class="fortune-draw">
      <h2>大樹靈籤</h2>
      <p class="muted">心裡想著今天想問的事，搖一搖籤筒。<br>每天可以抽一支。</p>
      <div class="ft-stage"><svg class="big-tube" viewBox="0 0 24 24" aria-hidden="true"><use href="#b-tube"/></svg><i class="ft-stick"></i></div>
      <p class="ft-hint muted" hidden>拿著手機搖一搖，也可以按下面的按鈕</p>
      <button class="btn primary big" data-shake type="button">搖一搖</button>
    </div>`, (e, close) => {
    if (e.target.closest("[data-ft-tree]")) return goTree(close);
    if (e.target.closest("[data-shake]")) shakeNow();
  });
  const stopMotion = canMotion ? listenShake(m.body) : null;
  modalCleanup = () => stopMotion?.();
  function shakeNow() {
    if (busy) return;
    busy = true;
    stopMotion?.();
    const stageEl = m.body.querySelector(".ft-stage");
    const btn = m.body.querySelector("[data-shake]");
    if (!stageEl) return;
    if (btn) btn.disabled = true;
    m.body.querySelector(".ft-hint")?.setAttribute("hidden", "");
    stageEl.classList.add("shaking");
    SFX.shake();
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([25, 45, 25, 45, 25, 45, 25]);
    setTimeout(() => { stageEl.classList.add("out"); SFX.fortune(); }, reduced ? 50 : 1150);
    setTimeout(() => {
      if (!stageEl.isConnected) return;      // 動畫途中關掉視窗：不算抽過，下次打開再搖（結果還是同一支）
      store.set("fortune", { day, f });
      setPillMin("fortune", true);   // 抽完：收成籤筒圖示
      refreshFortune();
      m.body.innerHTML = fortuneHtml(f);
    }, reduced ? 250 : 1900);
  }
  // 搖晃偵測：加速度（含重力）前後差超過門檻算一下，1.2 秒內 3 下就抽
  function listenShake(body) {
    let last = null, hits = [], on = false;
    const onMotion = (ev) => {
      const a = ev.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      if (!on) { on = true; body.querySelector(".ft-hint")?.removeAttribute("hidden"); }
      const cur = [a.x, a.y, a.z];
      if (last) {
        const d = Math.hypot(cur[0] - last[0], cur[1] - last[1], cur[2] - last[2]);
        const now = performance.now();
        if (d > 14 && (!hits.length || now - hits[hits.length - 1] > 120)) {
          hits = hits.filter((t) => now - t < 1200);
          hits.push(now);
          const tube = body.querySelector(".big-tube");
          tube?.classList.remove("jig"); void tube?.offsetWidth; tube?.classList.add("jig");
          if (hits.length >= 3) shakeNow();
        }
      }
      last = cur;
    };
    let stopped = false;
    const start = () => { if (!stopped && !busy) addEventListener("devicemotion", onMotion); };
    const RP = window.DeviceMotionEvent?.requestPermission;
    if (typeof RP === "function") {
      // iOS：跳出「允許取用動作與方向」；拒絕或失敗就只用按鈕
      RP.call(DeviceMotionEvent).then((s) => { if (s === "granted") start(); }).catch(() => {});
    } else start();
    return () => { stopped = true; removeEventListener("devicemotion", onMotion); };
  }
}

/* ================= 澆水 ================= */
let watering = false;
async function doWater(id) {
  if (watering) return;
  watering = true;
  const t = treeById[id];
  const lvBefore = levelOf(xpOf()), rewBefore = openRewards(lvBefore.lv, unlocks);
  try { water = await api.water(id); visitCache.delete(id); }
  catch (err) { toast(err.message, 4000); try { water = await api.getWater(); } catch { /* 保留舊狀態 */ } openSheet(id); return; }
  finally { watering = false; }
  const lvNow = levelOf(xpOf()), xpGain = lvNow.xp - lvBefore.xp, lvUp = lvNow.lv > lvBefore.lv;
  const gained = REWARDS.filter((r) => rewardOpen(r) && !rewBefore.has(r.k + r.v));
  const left = waterLeft();
  const card = await rewardCard(gained);
  // 演出：樹的插圖上方落下水滴，地上冒出小水花
  const drops = reduced ? "" : Array.from({ length: 9 }, (_, i) =>
    `<i style="--x:${(i - 4) * 15 + (i % 2) * 6}px;--dl:${(i * 0.13) % 0.6}s"></i>`).join("");
  modal(`
    <div class="celebrate watering"><div class="rain" aria-hidden="true">${drops}</div><div class="pop" aria-hidden="true">${icon(t.sp)}</div></div>
    <h1>澆水成功！</h1>
    <p style="text-align:center">你幫 <b>${esc(short(t.sp))}</b> 澆了水，它看起來很開心</p>
    <p class="muted" style="text-align:center">${mi("b-drop")} 累積澆水 <b>${water.days}</b> 天</p>
    ${xpGain > 0 ? `<p class="xp-gain"><span><b>+${xpGain} 經驗值</b></span><span class="tiny muted">${lvNow.next ? `再 ${lvNow.next} 升到 Lv.${lvNow.lv + 1}` : "已經是最高等級"}</span></p>` : ""}
    ${lvUp ? `<div class="reward-card">升級了！<b>Lv.${lvNow.lv}「${esc(lvNow.name)}」</b></div>` : ""}
    ${card}
    ${id === water.bonusTree ? `<div class="reward-card">${mi("b-star")} 今日主角樹加碼：這次不算今天的澆水次數</div>` : ""}
    <p class="tiny muted" style="text-align:center">${left ? `今天還可以再澆 ${left} 棵` : "今天的澆水完成了，明天再來"}・遊戲裡的澆水，不用真的倒水喔</p>
    <div class="row-btns">${gained.length ? `<button class="btn" data-dress type="button">去換裝</button>` : ""}<button class="btn primary big" data-close type="button">好</button></div>`,
    (e, close) => { if (e.target.closest("[data-dress]")) { close(); dressUp(gained); } });
  SFX.water();
  if (lvUp || gained.length) SFX.levelUp();
  refreshDaily();
  refreshAvDot();
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([20, 40, 20]);
  openSheet(id);
}
/* ================= 減碳任務 ================= */
/* 勾今天做到的減碳行動，「送給大樹」。一天一張；當天再打開＝補勾（已勾的帶進來）。
   自己勾的沒辦法驗證：不排名、不給經驗值，累積天數只送配件（rewards.js 的 carbon）。 */
function openCarbon(id) {
  const t = treeById[id], prev = new Set(carbon?.todayItems || []), again = prev.size > 0;
  const list = CARBON_TASKS.map(([k, name]) => `
    <label class="cb-item"><input type="checkbox" name="cb" value="${k}" ${prev.has(k) ? "checked" : ""}><span>${esc(name)}</span></label>`).join("");
  const { body } = modal(`
    <h2>${mi("b-leaf")} 今天的減碳任務</h2>
    <p class="muted">今天做到了哪些？勾起來送給 <b>${esc(short(t.sp))}</b>${again ? "（今天送過了，可以補勾）" : ""}</p>
    <form class="cb-form" id="cb-form">
      <div class="cb-items">${list}</div>
      <p class="cb-err" role="alert" hidden>至少勾一項今天做到的事</p>
      <p class="tiny muted">誠實勾就好，不比賽、不排名。<br>每天可以送一次，累積幾天會有小禮物。</p>
      <div class="row-btns"><button class="btn" data-close type="button">等一下</button><button class="btn primary" type="submit">${again ? "更新今天的紀錄" : "送給大樹"}</button></div>
    </form>`);
  body.querySelector("#cb-form").onsubmit = (e) => {
    e.preventDefault();
    const items = [...e.target.querySelectorAll('input[name="cb"]:checked')].map((x) => x.value);
    if (!items.length) { body.querySelector(".cb-err").hidden = false; return; }
    sendCarbon(id, items, e.submitter);
  };
}
let sendingCarbon = false;
async function sendCarbon(id, items, btn) {
  if (sendingCarbon) return;
  sendingCarbon = true;
  if (btn) btn.disabled = true;
  const t = treeById[id], rewBefore = openRewards(curLevel(), unlocks);
  let res;
  try { res = await api.sendCarbon(id, items); carbon = res.carbon; }
  catch (err) { toast(err.message, 4000); if (btn) btn.disabled = false; return; }
  finally { sendingCarbon = false; }
  const gained = REWARDS.filter((r) => rewardOpen(r) && !rewBefore.has(r.k + r.v));
  const card = await rewardCard(gained);
  const toName = short(treeById[carbon.todayTree]?.sp || t.sp);
  const leaves = reduced ? "" : Array.from({ length: 7 }, (_, i) =>
    `<i style="--x:${(i - 3) * 20 + (i % 2) * 6}px;--dl:${(i * 0.15) % 0.6}s"></i>`).join("");
  modal(`
    <div class="celebrate carbon"><div class="rain leaves" aria-hidden="true">${leaves}</div><div class="pop" aria-hidden="true">${icon(treeById[carbon.todayTree]?.sp || t.sp)}</div></div>
    <h1>${res.first ? "大樹收到了！" : "已經補勾好了"}</h1>
    <p style="text-align:center">今天你做到了 <b>${items.length}</b> 件減碳的事，${esc(toName)}謝謝你</p>
    <p class="muted" style="text-align:center">${mi("b-leaf")} 累積減碳任務 <b>${carbon.days}</b> 天</p>
    ${card}
    <p class="tiny muted" style="text-align:center">今天還可以再補勾，明天再來送新的一張</p>
    <div class="row-btns">${gained.length ? `<button class="btn" data-dress type="button">去換裝</button>` : ""}<button class="btn primary big" data-close type="button">好</button></div>`,
    (e, close) => { if (e.target.closest("[data-dress]")) { close(); dressUp(gained); } });
  if (res.first) SFX.water();
  if (gained.length) SFX.levelUp();
  refreshAvDot();
  if (sheetId) openSheet(sheetId);
}

/* ================= 樹木回報 ================= */
// 2026-12-17 使用者：發現有人砍樹、樹有狀況時通知管理員。主畫面不放按鈕，入口只有兩個：
// 樹卡 ✕ 左邊的「回報」（自動帶樹的編號和位置）、「我的」頁的「回報樹木狀況」（不知道是哪棵樹時選區域）。
// 緊急的（砍樹、倒樹）伺服器會推播 LINE；清單和檢查在 tree-report.js。
const SAFE_TEXT = "請保持距離，不要靠近或上前阻止，馬上告訴附近的老師。";
const planText = (p) => { const [, m, d] = p.until.split("-").map(Number); return `學校有安排這棵樹的修剪（到 ${m} 月 ${d} 日）`; };
function openReport(id = null) {
  const t = id ? treeById[id] : null;
  const { body } = modal(`
    <h2>回報樹木狀況</h2>
    <p class="muted">${t ? `<b>${esc(t.sp)}</b>・${esc(whereText(t.x, t.z))}` : "知道是哪棵樹的話，在地圖點那棵樹再按「回報」，管理員比較好找。"}</p>
    <form class="rp-form" id="rp-form">
      ${t ? "" : `<label class="field"><span>在哪一區？</span><select name="zone" class="btn" required><option value="">請選擇</option>${REPORT_ZONES.map(([z, n]) => `<option value="${z}">${esc(n)}</option>`).join("")}</select></label>`}
      <p class="rp-plan" id="rp-plan" hidden></p>
      <div class="cb-items" role="radiogroup" aria-label="發生什麼事">${REPORT_KINDS.map(([k, n]) => `
        <label class="cb-item"><input type="radio" name="kind" value="${k}" required><span>${esc(n)}</span></label>`).join("")}</div>
      <p class="rp-warn" id="rp-warn" hidden>${SAFE_TEXT}</p>
      <label class="field"><span>補充說明（可以不填，最多 ${REPORT_NOTE_MAX} 個字）</span><input name="note" maxlength="${REPORT_NOTE_MAX}" autocomplete="off"></label>
      <p class="err" id="rp-err" role="alert"></p>
      <p class="tiny muted">管理員會看到你的暱稱。請回報真的看到的狀況。</p>
      <div class="row-btns"><button class="btn" data-close type="button">取消</button><button class="btn primary" type="submit">送出回報</button></div>
    </form>`);
  const form = body.querySelector("#rp-form"), err = body.querySelector("#rp-err");
  let plan = null;
  const refresh = () => {
    const kind = form.elements.kind.value;
    body.querySelector("#rp-warn").hidden = !isUrgent(kind);
    form.elements.note.required = kind === "other";
    const p = body.querySelector("#rp-plan");
    p.hidden = !plan;
    if (plan) p.textContent = planText(plan) + "。如果看起來不像修剪，還是可以回報。";
  };
  form.onchange = refresh;
  api.treeReportInfo(id).then((info) => {
    plan = info.plan;
    if (!info.left) err.textContent = "你今天的回報次數用完了。有緊急狀況請直接告訴附近的老師。";
    refresh();
  }).catch(() => { /* 問不到就照常讓學生送，送出時伺服器會再檢查 */ });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter || form.querySelector("[type=submit]");
    if (btn.disabled) return;
    btn.disabled = true;
    err.textContent = "";
    const report = { kind: form.elements.kind.value, note: form.elements.note.value.trim() };
    if (t) Object.assign(report, { treeId: id, species: t.sp, place: whereText(t.x, t.z) });
    else report.zone = form.elements.zone.value;
    let res;
    try { res = await api.sendTreeReport(report); }
    catch (ex) {
      err.textContent = ex.message + (isUrgent(report.kind) && !ex.message.includes("老師") ? "。請先直接告訴附近的老師" : "");
      btn.disabled = false;
      return;
    }
    if (form.isConnected) reportDone(res);
  };
}
function reportDone(res) {
  const line = res.plan ? `${planText(res.plan)}，已經幫你記下來，管理員在管理頁看得到。`
    : res.notified ? "已經傳通知到管理員的手機。"
    : res.urgent ? "已經記下來了，但手機通知沒有送到管理員，請一定要直接告訴附近的老師。"
    : "已經送到管理頁，管理員會去看看。";
  modal(`
    <h1>${res.again ? "你已經回報過了" : "收到你的回報"}</h1>
    <p>${esc(line)}</p>
    ${res.urgent ? `<p class="rp-warn">${SAFE_TEXT}</p>` : ""}
    <p class="muted">謝謝你幫忙照顧校園的樹。</p>
    <button class="btn primary big" data-close type="button">好</button>`);
}

// 定位後：附近有已認識、今天還沒澆的樹，而且今天還有次數 → 問要不要澆水
function offerWater(list, acc) {
  if (list.length === 1) {
    const { t, d } = list[0];
    modal(`
      <div class="logo" aria-hidden="true">${icon(t.sp)}</div>
      <h2>要幫${esc(short(t.sp))}澆水嗎？</h2>
      <p class="muted">距離約 ${Math.max(1, Math.round(d))} 公尺・${t.id === dailyId() ? "今日主角樹，澆它不算次數" : `今天還可以澆 ${waterLeft()} 棵`}</p>
      <div class="row-btns"><button class="btn" data-close type="button">等一下</button><button class="btn primary" data-water="${esc(t.id)}" type="button">${mi("b-drop")} 澆水</button></div>`,
      (e, close) => { const b = e.target.closest("[data-water]"); if (b) { close(); doWater(b.dataset.water); } });
  } else {
    modal(`
      <h2>要幫哪一棵澆水？</h2>
      <p class="muted">選你現在站在旁邊的那一棵（定位誤差約 ${Math.round(acc)} 公尺）・今天還可以澆 ${waterLeft()} 棵</p>
      <div class="cand">${list.map(({ t, d }) => `<button class="btn" data-water="${esc(t.id)}" type="button">${icon(t.sp)} ${esc(t.sp)}・約 ${Math.max(1, Math.round(d))} 公尺${t.id === dailyId() ? `・${mi("b-star")}不算次數` : ""}</button>`).join("")}</div>
      <button class="btn" data-close type="button">取消</button>`,
      (e, close) => { const b = e.target.closest("[data-water]"); if (b) { close(); doWater(b.dataset.water); } });
  }
}

function locateFailed(msg) {
  const btn = $("#btn-locate");
  btn.classList.remove("err"); void btn.offsetWidth; btn.classList.add("err");
  setTimeout(() => btn.classList.remove("err"), 1200);
  toast(msg, 4000);
}
async function locate() {
  const btn = $("#btn-locate");
  if (btn.classList.contains("busy")) return;
  btn.classList.add("busy");
  btn.setAttribute("aria-busy", "true");
  closeSheet();
  toast("定位中…請站著不要動", 9000);
  try {
    const sim = store.get("dev.sim");
    let pos;
    if (sim) {
      const t = sim.tree === "outside" ? { x: 400, z: 0 } : treeById[sim.tree] || trees[0];
      const a = Math.random() * Math.PI * 2, r = Math.random() * 3;
      pos = { x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, acc: sim.acc };
    } else {
      pos = await readPosition();
    }
    if (pos.acc > MAX_ACC) return locateFailed(`訊號不穩（誤差約 ${Math.round(pos.acc)} 公尺），請到空曠處再試`);
    if (!nav.inCampus(pos.x, pos.z, 1.12)) return locateFailed("你目前不在復興校園內，到校園裡再按定位吧");
    const spot = nav.nearestWalkable(pos.x, pos.z) || [pos.x, pos.z];
    world.teleport(spot[0], spot[1], pos.acc);
    savePos();
    lastFix = { x: pos.x, z: pos.z, acc: pos.acc, t: Date.now() };
    $("#toast").classList.remove("show");
    const near = trees
      .map((t) => ({ t, d: treeDist(t, pos.x, pos.z) }))
      .sort((a, b) => a.d - b.d);
    const cands = near.filter(({ t, d }) => canUnlock(d, pos.acc) && !unlocks[t.id]).slice(0, 6);
    // 附近沒有新樹可以解鎖時，看看能不能幫認識的樹澆水（有新樹時先解鎖，解鎖完的樹卡片上也有澆水鈕）
    const waterable = near.filter(({ t, d }) => canUnlock(d, pos.acc) && canWater(t.id)).slice(0, 6);
    if (!cands.length && waterable.length) return offerWater(waterable, pos.acc);
    if (!cands.length) {
      const nextLocked = near.find(({ t }) => !unlocks[t.id]);
      if (!nextLocked) return toast("全校的樹都被你解鎖了！");
      const { t, d } = nextLocked;
      return toast(`附近 5 公尺內沒有還沒解鎖的樹。最近的是${dirOf(t.x - pos.x, t.z - pos.z)}方約 ${Math.round(d)} 公尺的${short(t.sp)}`, 4500);
    }
    if (cands.length === 1) {
      const { t, d } = cands[0];
      modal(`
        <div class="logo" aria-hidden="true">${icon(t.sp, false)}</div>
        <h2>可以解鎖：${esc(t.sp)}</h2>
        <p class="muted">距離約 ${Math.max(1, Math.round(d))} 公尺・定位誤差約 ${Math.round(pos.acc)} 公尺</p>
        <div class="row-btns"><button class="btn" data-close type="button">等一下</button><button class="btn primary" data-unlock="${esc(t.id)}" type="button">解鎖</button></div>`,
        (e, close) => { const b = e.target.closest("[data-unlock]"); if (b) { close(); doUnlock(b.dataset.unlock, "gps"); } });
    } else {
      modal(`
        <h2>附近有 ${cands.length} 棵樹</h2>
        <p class="muted">樹靠得很近，選你現在站在旁邊的那一棵（定位誤差約 ${Math.round(pos.acc)} 公尺）</p>
        <div class="cand">${cands.map(({ t, d }) => `<button class="btn" data-unlock="${esc(t.id)}" type="button">${icon(t.sp, false)} ${esc(t.sp)}・約 ${Math.max(1, Math.round(d))} 公尺</button>`).join("")}</div>
        <button class="btn" data-close type="button">取消</button>`,
        (e, close) => { const b = e.target.closest("[data-unlock]"); if (b) { close(); doUnlock(b.dataset.unlock, "gps"); } });
    }
  } catch (err) {
    locateFailed(err.message || "定位失敗，請再試一次");
  } finally {
    btn.classList.remove("busy");
    btn.removeAttribute("aria-busy");
  }
}

/* ================= 地圖：資料來源標示、指北針 ================= */
// OSM 標示規範：一開始要看得到；玩家動地圖或 5 秒後可以收成 ⓘ，點 ⓘ 再展開。
function setupAttribution() {
  const box = $("#attr"), btn = $("#attr-btn");
  const set = (open) => { box.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); };
  let auto = setTimeout(() => set(false), 5000);
  const collapse = () => { clearTimeout(auto); set(false); };
  world.renderer.domElement.addEventListener("pointerdown", collapse);
  btn.addEventListener("click", () => {
    clearTimeout(auto);
    const open = !box.classList.contains("open");
    set(open);
    if (open) auto = setTimeout(() => set(false), 8000);
  });
}
// 指北針：地圖轉過方向，或學生自己調過上下角度時出現；按了轉回正北、角度回到自動
function onView({ yaw, tilted }) {
  const b = $("#btn-compass");
  if (!b) return;
  const deg = (yaw * 180) / Math.PI;
  const off = Math.abs(((deg % 360) + 540) % 360 - 180) > 2;
  b.hidden = !off && !tilted;
  b.firstElementChild.style.transform = `rotate(${deg}deg)`;
}

/* ================= QR 樹牌：#/tree/507462?k=XXXX ================= */
async function handleRoute() {
  const m = location.hash.match(/^#\/tree\/(\d+)(?:\?k=([A-Za-z0-9]+))?/);
  if (!m || !player) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  const [, id, key] = m;
  const t = treeById[id];
  if (!t) return toast("找不到這棵樹");
  go("map");
  const spot = nav.nearestWalkable(t.x + 2, t.z + 2) || [t.x, t.z];
  world.teleport(spot[0], spot[1]);
  savePos();
  if (!key) return openSheet(id);
  try { await doUnlock(id, "qr", key); } catch (err) { toast(err.message, 4000); openSheet(id); }
}
addEventListener("hashchange", handleRoute);

/* ================= 天氣 ================= */
// 跟北投現在的天氣一樣（伺服器向中央氣象署查，public/js/weather.js）。只改地圖畫面，不影響澆水和任何玩法。
// 2026-12-08 使用者決定：不顯示天氣圖示、溫度，只讓學生感受到地圖在變；資料來源寫在地圖右下角的出處說明。
// 網址加 ?weather=sunny|cloudy|overcast|rain|storm 可以直接看某種天氣（測試用，本機和測試站都可以）。
let weather = null, weatherAt = 0;
const WX_CACHE_MS = 3 * 3600e3;
// 2026-12-08 使用者要：網址列也帶現在的天氣（?weather=overcast），老師一看就知道地圖是哪種天氣。
// 這個是程式自己寫上去的（history.state.wxAuto 記著），重新整理時不會被當成「指定天氣」而卡住；
// 自己在網址打 ?weather=rain 才是指定（新開的網址沒有 wxAuto）。
function wxOverride() {
  const k = new URLSearchParams(location.search).get("weather");
  return isWxKind(k) && history.state?.wxAuto !== k ? k : null;
}
function showWxInUrl(kind) {
  const u = new URL(location.href);
  if (u.searchParams.get("weather") === kind && history.state?.wxAuto === kind) return;
  u.searchParams.set("weather", kind);
  history.replaceState({ ...(history.state || {}), wxAuto: kind }, "", u.pathname + u.search + u.hash);
}
// 用了真的氣象資料時，地圖出處多寫一句「天氣：中央氣象署」
const showWxCredit = () => { $("#attr-wx").hidden = !(weather && !wxOverride()); };
async function loadWeather(first = false) {
  const force = wxOverride();
  let shown = !first; // 畫面上已經有天氣了：之後的變化慢慢轉過去
  if (first && !force) {
    // 先用手機上記的（3 小時內），畫面一開就是對的天氣，不會先晴天再變
    const c = store.get("weather");
    if (c?.kind && isWxKind(c.kind) && Date.now() - (c.savedAt || 0) < WX_CACHE_MS) { weather = c; world.setWeather(c.kind, true); shown = true; }
  }
  let w = null;
  if (force) w = { kind: force };
  else { try { w = await api.getWeather(); } catch { /* 連不上：留著原本的 */ } }
  weatherAt = Date.now();
  if (w && isWxKind(w.kind)) { weather = { ...w, savedAt: Date.now() }; if (!force) store.set("weather", weather); }
  else if (weather && Date.now() - (weather.savedAt || 0) > WX_CACHE_MS) weather = null; // 太舊了：回到晴天
  world.setWeather(weather?.kind || "sunny", !shown);
  if (!force) showWxInUrl(weather?.kind || "sunny");
  showWxCredit();
}
function setupWeather() {
  loadWeather(true);
  // 每 15 分鐘更新；切回畫面時超過 15 分鐘也更新
  setInterval(() => { if (!document.hidden) loadWeather(); }, 15 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - weatherAt > 15 * 60e3) loadWeather(); });
}

/* ================= HUD ================= */
function refreshHud() {
  // 地圖上不顯示「認識幾種／共幾種」（2026-12-05 使用者決定）；進度看圖鑑與「我的」。
}

/* ================= 角色 ================= */
/* 造型清單、經驗值、等級、造型獎勵都在 rewards.js（管理頁也讀同一份） */
const xpOf = (u = unlocks, w = water) => xpFrom(u, (id) => treeById[id]?.sp) + xpFromWater(w);
const curLevel = () => levelOf(xpOf()).lv;
const rwCtx = (lv = curLevel(), u = unlocks) => ({ lv, waterDays: water?.days || 0, carbonDays: carbon?.days || 0, unlocks: u });
const rewardOpen = (r, lv, u) => rewardOpenIn(r, rwCtx(lv, u));
const openRewards = (lv, u) => openRewardsIn(rwCtx(lv, u));
// 2026-12-06 使用者決定：不告訴學生哪個造型要怎麼拿，只鼓勵多玩（主角樹也不給暗示）
const LOCKED_HINT = "還沒解鎖！多認識幾種樹、常常幫樹澆水、做減碳任務，就會解鎖更多造型喔";

/* 新造型提示：記住學生在角色頁看過哪些已解鎖的造型（fuxing.seenRw），沒看過的就是「新的」——
   底部「角色」按鈕、角色頁的分頁標籤、那件造型的右上角都亮紅點（12/13 使用者要求：不用紅框和 NEW 字）。
   點了那件造型才算看過，它的紅點消失；分頁裡沒有新的了，標籤和底部按鈕的紅點才消失。用比對的，所以不管怎麼解鎖
   （換手機重新登入、伺服器資料直接變了）都會標出來。第一次用：當下已經能用的全部當成看過，老玩家不會滿畫面 NEW。 */
const AV_TAB_KEYS = { hair: ["hair", "hairColor"], face: ["face"], hat: ["hat"], clothes: ["shirt", "print", "pants", "skin"], shoes: ["shoes"], acc: ["back", "acc", "shoulder"] };
const rewardTab = (k) => Object.keys(AV_TAB_KEYS).find((t) => AV_TAB_KEYS[t].includes(k));
function newRewards() {
  const open = openRewards(curLevel(), unlocks);
  const seen = store.get("seenRw");
  if (!Array.isArray(seen)) { store.set("seenRw", [...open]); return new Set(); }
  const s = new Set(seen);
  return new Set([...open].filter((x) => !s.has(x)));
}
function markSeen(keys) {
  if (!keys.length) return;
  store.set("seenRw", [...new Set([...(store.get("seenRw") || []), ...keys])]);
  refreshAvDot();
}
function refreshAvDot() {
  const b = $('.nav [data-go="avatar"]'), on = newRewards().size > 0;
  b.querySelector(".dot").hidden = !on;
  if (on) b.setAttribute("aria-label", "角色（有新造型）"); else b.removeAttribute("aria-label");
}
// 解鎖／澆水視窗裡的「新造型」卡片：畫出角色穿上新造型的樣子
async function rewardCard(gained) {
  if (!gained.length) return "";
  let img = "";
  try {
    const { avatarSnapshot, normAvatar } = await import("./world.js");
    const cfg = { ...normAvatar(player.avatar) };
    gained.forEach((r) => { cfg[r.k] = r.v; });
    img = `<img src="${avatarSnapshot(cfg, 200)}" alt="" width="96" height="120">`;
  } catch { /* 畫不出來就只放文字 */ }
  return `<div class="reward-card new-look">${img}<div><span class="new-tag">NEW</span><b>新造型解鎖！</b>
    <span class="nl-names">${gained.map((r) => esc(rewardName(r))).join("、")}</span><span class="tiny muted">到「角色」換上看看</span></div></div>`;
}
// 「去換裝」：直接打開第一個新造型所在的分頁
function dressUp(gained) {
  avTab = rewardTab(gained[0]?.k) || avTab;
  go("avatar");
}

let avTab = "hair"; // 角色頁目前開的分頁（切走再回來還在同一頁）
async function renderAvatar() {
  const el = $("#tab-avatar");
  const { createAvatarPreview, normAvatar } = await import("./world.js");
  const a = normAvatar(player.avatar), L = levelOf(xpOf());
  // 還沒拿到的造型：顯示鎖頭，點了只鼓勵多玩、不說條件（已經穿在身上的舊造型不會被強制換掉）
  const lockAttr = (key, v) => {
    const r = rewardFor(key, v);
    return devAll() || rewardOpen(r, L.lv) ? "" : `data-locked="1" aria-label="${esc(rewardName(r))}（還沒解鎖）"`;
  };
  // 剛解鎖、還沒點過的造型：右上角紅點（點了才消失）
  const fresh = newRewards();
  const NEW = `<span class="dot" aria-hidden="true"></span>`;
  const sw = (key, list) => `<div class="swatches">${list.map((c) => { const lk = lockAttr(key, c), nw = fresh.has(key + c); return `<button class="swatch ${a[key] === c ? "on" : ""} ${lk ? "locked" : ""} ${nw ? "new" : ""}" style="background:${c}" data-k="${key}" data-v="${c}" type="button" ${lk || `aria-label="${c}${nw ? "（新）" : ""}"`}>${lk ? mi("i-lock") : ""}${nw ? NEW : ""}</button>`; }).join("")}</div>`;
  const seg = (key, list) => `<div class="seg">${list.map(([v, n]) => { const lk = lockAttr(key, v), nw = fresh.has(key + v); return `<button class="${a[key] === v ? "on" : ""} ${lk ? "locked" : ""} ${nw ? "new" : ""}" data-k="${key}" data-v="${v}" type="button" ${lk}>${lk ? mi("i-lock") + " " : ""}${n}${nw ? `${NEW}<span class="sr-only">（新）</span>` : ""}</button>`; }).join("")}</div>`;
  const tabFresh = (k) => REWARDS.filter((r) => rewardTab(r.k) === k && fresh.has(r.k + r.v)).map((r) => r.k + r.v);
  // 點了某件新造型＝看過它：收掉它的紅點；分頁裡都看過了，標籤上的紅點也收掉
  const seeItem = (b) => {
    markSeen([b.dataset.k + b.dataset.v]);
    b.classList.remove("new");
    b.querySelectorAll(".dot, .sr-only").forEach((x) => x.remove());
    const panel = b.closest("[data-panel]");
    if (panel && !panel.querySelector(".new")) el.querySelectorAll(`[data-avtab="${panel.dataset.panel}"] :is(.dot, .sr-only)`).forEach((x) => x.remove());
  };
  // 等級進度條：這一級到下一級之間走了多少
  const lvFrom = LEVELS[L.lv - 1][1], lvTo = L.next ? LEVELS[L.lv][1] : lvFrom;
  const lvPct = L.next ? Math.round(((L.xp - lvFrom) / (lvTo - lvFrom)) * 100) : 100;
  // 6 個分頁：一次只顯示一類；選項多時整頁往下捲（12/12 積木公仔加「表情」分頁和衣服圖案）
  const group = (t, body) => `<div class="av-group"><h3>${t}</h3>${body}</div>`;
  const PANELS = {
    hair: ["頭髮", group("髮型", seg("hair", HAIRS)) + group("髮色", sw("hairColor", HAIR_COLORS))],
    face: ["表情", seg("face", FACES)],
    hat: ["帽子", seg("hat", HATS)],
    clothes: ["衣服", group("上衣", sw("shirt", SHIRTS)) + group("衣服圖案", seg("print", PRINTS)) + group("褲子", sw("pants", PANTS)) + group("膚色", sw("skin", SKINS))],
    shoes: ["鞋子", seg("shoes", SHOES)],
    acc: ["配件", `<p class="tiny muted av-note">背上、手上、肩膀可以同時各戴一個</p>` + group("背上", seg("back", BACKS)) + group("手上", seg("acc", HANDS)) + group("肩膀", seg("shoulder", SHOULDERS))],
  };
  if (!PANELS[avTab]) avTab = "hair";
  el.innerHTML = `<div class="page-inner av-page">
    <h1>角色</h1>
    <div class="avatar-stage"><canvas id="avatar-canvas"></canvas>
      <button class="lv-chip" type="button" data-lvinfo aria-label="等級 ${L.lv} ${esc(L.name)}，看升級說明">
        <b>Lv.${L.lv}</b> ${esc(L.name)}<span class="lv-bar"><i style="width:${lvPct}%"></i></span></button></div>
    <div class="av-tabs" role="tablist">${Object.entries(PANELS).map(([k, [n]]) => `<button role="tab" type="button" data-avtab="${k}" aria-selected="${k === avTab}" class="${k === avTab ? "on" : ""}">${n}${tabFresh(k).length ? `<span class="dot" aria-hidden="true"></span><span class="sr-only">（有新造型）</span>` : ""}</button>`).join("")}</div>
    <div class="av-panel card">${Object.entries(PANELS).map(([k, [, body]]) => `<div data-panel="${k}" role="tabpanel" ${k === avTab ? "" : "hidden"}>${body}</div>`).join("")}</div>
  </div>`;
  const showLevel = () => modal(`<div class="level"><span class="lv">Lv.${L.lv}</span><div class="grow"><b>${esc(L.name)}</b>
      <div class="progress"><i style="width:${lvPct}%"></i></div></div></div>
${L.next ? "" : `    <p class="muted tiny">已經是最高等級</p>`}
    <p class="lv-hint">${mi("b-star")} 多認識幾種樹、常常幫樹澆水，就會解鎖更多帽子、衣服和配件喔！</p>
    <div class="row-btns"><button class="btn primary" data-close type="button">知道了</button></div>`);
  preview = preview || null;
  preview?.stop();
  preview = createAvatarPreview($("#avatar-canvas"));
  preview.set(a);
  preview.start();
  el.onclick = async (e) => {
    if (e.target.closest("[data-lvinfo]")) return showLevel();
    const t = e.target.closest("[data-avtab]");
    if (t) {
      avTab = t.dataset.avtab;
      el.querySelectorAll("[data-avtab]").forEach((x) => { const on = x === t; x.classList.toggle("on", on); x.setAttribute("aria-selected", on); });
      el.querySelectorAll("[data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== avTab; });
      return;
    }
    const b = e.target.closest("[data-k]");
    if (!b) return;
    if (b.dataset.locked) return toast(LOCKED_HINT, 3200);
    const k = b.dataset.k;
    if (b.classList.contains("new")) seeItem(b);
    // 配件：三個位置一起送，舊資料（acc＝bag／bird）才會正式搬到背上／肩膀，不會換手上東西時背包就不見
    const patch = ACC_KEYS.includes(k) ? (({ back, acc, shoulder }) => ({ back, acc, shoulder, [k]: b.dataset.v }))(normAvatar(player.avatar)) : { [k]: b.dataset.v };
    player = await api.updateMe({ avatar: patch });
    world.setAvatar(player.avatar);
    preview.set(player.avatar);
    el.querySelectorAll(`[data-k="${b.dataset.k}"]`).forEach((x) => x.classList.toggle("on", x === b));
  };
}

/* ================= 圖鑑 ================= */
let dexFilter = "all";
function renderDex() {
  const el = $("#tab-dex");
  const got = dexSpecies();
  const list = SPECIES.filter((sp) => dexFilter === "all" || (dexFilter === "got" ? got.has(sp) : !got.has(sp)));
  // 每個樹種認識了幾棵（名字下面顯示「(認識幾棵/全校幾棵)」）
  const spGot = {};
  for (const id of Object.keys(unlocks)) { const sp = treeById[id]?.sp; if (sp) spGot[sp] = (spGot[sp] || 0) + 1; }
  const cnt = (sp) => `<span class="cnt">(${spGot[sp] || 0}/${spCount[sp]})</span>`;
  el.innerHTML = `<div class="page-inner">
    <h1>圖鑑</h1>
    <div class="dex-sum"><b>${got.size} / ${SPECIES.length} 種</b><div class="progress" role="progressbar" aria-label="已認識樹種" aria-valuemin="0" aria-valuemax="${SPECIES.length}" aria-valuenow="${got.size}"><i style="width:${(got.size / SPECIES.length) * 100}%"></i></div></div>
    <div class="seg">${[["all", "全部"], ["got", "已認識"], ["not", "還沒認識"]].map(([v, n]) => `<button class="${dexFilter === v ? "on" : ""}" data-f="${v}" type="button">${n}</button>`).join("")}</div>
    <div class="dex-grid">${list.map((sp) => {
      const on = got.has(sp);
      // 還沒認識的樹：黑色剪影＋「？？？」（2026-12-05 使用者要加問號）；主角樹是樹精的剪影
      return `<button class="dex-item ${on ? "" : "locked"} ${featuredSpecies.has(sp) ? "star" : ""} ${hasSpirit(sp) ? "spirit" : ""}" data-sp="${esc(sp)}" type="button" aria-label="${on ? esc(short(sp)) : "還沒認識的樹"}${featuredSpecies.has(sp) ? "（主角樹）" : ""}${on ? `，認識 ${spGot[sp] || 0} 棵，共 ${spCount[sp]} 棵` : ""}">
        <span class="ic" aria-hidden="true">${icon(sp)}</span>${on ? `<span class="nm">${esc(short(sp))}${cnt(sp)}</span>` : `<span class="nm" aria-hidden="true">？？？</span>`}${featuredSpecies.has(sp) ? `<span class="st">${mi("b-star")}</span>` : ""}</button>`;
    }).join("") || `<p class="muted dex-empty">${dexFilter === "not" && got.size >= SPECIES.length ? "已經全部都認識囉。" : "這裡還沒有樹。"}</p>`}</div>
    <p class="tiny muted">${mi("b-star")} 代表有主角樹的樹種。樹種以學校樹木調查清冊為準。</p>
  </div>`;
  el.onclick = (e) => {
    const f = e.target.closest("[data-f]");
    if (f) { dexFilter = f.dataset.f; return renderDex(); }
    const b = e.target.closest("[data-sp]");
    if (b) showSpecies(b.dataset.sp);
  };
}
function showSpecies(sp) {
  const on = dexSpecies().has(sp);
  const me = world.me;
  const mine = trees.filter((t) => t.sp === sp).map((t) => ({ t, d: Math.hypot(t.x - me.x, t.z - me.z) })).sort((a, b) => a.d - b.d);
  const nearest = mine[0].t;
  const feat = FEATURED.find((f) => f.sp === sp);
  if (!on) {
    // 還沒認識：不告訴位置，鼓勵學生自己到校園裡找
    modal(`<div class="logo" aria-hidden="true" style="filter:brightness(0) opacity(.3)">${icon(sp)}</div>
      <h2>還沒認識的樹</h2>
      <p>這種樹就藏在校園的某個角落。下課時到處走走，看看樹幹、葉子的形狀，還有沒有開花或結果。</p>
      <p class="muted">找到一棵樹後，站到它旁邊 5 公尺內，按地圖右下角的綠色定位按鈕，認出來的樹就會收進圖鑑。</p>
      <div class="row-btns"><button class="btn" data-close type="button">關閉</button><button class="btn primary" data-explore type="button">去探索校園</button></div>`,
      (e, close) => { if (e.target.closest("[data-explore]")) { close(); go("map"); } });
    return;
  }
  const mineUnlocked = mine.filter(({ t }) => unlocks[t.id]).length;
  const wateredSp = water ? mine.reduce((s, { t }) => s + (water.counts[t.id] || 0), 0) : 0;
  const spiritOn = hasSpirit(sp);
  const box = modal(`${spiritOn
    ? `<div class="spirit-stage">
        <div class="spirit-view" role="img" tabindex="0" aria-label="${esc(short(sp))}的樹精，左右拖曳或按方向鍵可以轉著看" style="background-image:url(${spiritStrip(sp)})"></div>        <span class="hint">← 拖曳轉轉看 →</span></div>`
    : `<div class="logo big" aria-hidden="true">${icon(sp)}</div>`}
    <h2>${esc(sp)}</h2>
    <div class="badges">${badge(spOrigin[sp])}${feat ? `<span class="badge lock">${mi("b-star")} 主角樹</span>` : ""}</div>
    ${feat ? `<p>${esc(feat.desc)}</p><p class="muted tiny">季節：${esc(feat.season)}</p>` : ""}
    <dl class="facts"><dt>你解鎖了</dt><dd>${mineUnlocked} 棵</dd>${wateredSp ? `<dt>你澆過水</dt><dd>${wateredSp} 次</dd>` : ""}<dt>最近一棵</dt><dd>${esc(whereText(nearest.x, nearest.z))}</dd></dl>
    <div class="row-btns"><button class="btn" data-close type="button">關閉</button></div>`);
  if (spiritOn) spiritTurner(box.body.querySelector(".spirit-stage"));
}
// 樹精四視圖：一張圖裡橫排 4 格（正面、右側、背面、左側），拖曳一段距離就換下一格，像在轉公仔
function spiritTurner(stage) {
  const view = stage.querySelector(".spirit-view");
  let f = 0, x0 = null, f0 = 0;
  const show = (n) => { f = ((n % 4) + 4) % 4; view.style.backgroundPosition = `${(f / 3) * 100}% 0`; };
  const STEP = 46; // 拖幾 px 轉一格
  view.addEventListener("pointerdown", (e) => { x0 = e.clientX; f0 = f; view.setPointerCapture(e.pointerId); stage.classList.add("used"); });
  view.addEventListener("pointermove", (e) => { if (x0 !== null) show(f0 + Math.round((e.clientX - x0) / STEP)); });
  const end = () => { x0 = null; };
  view.addEventListener("pointerup", end); view.addEventListener("pointercancel", end);
  view.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(f + (e.key === "ArrowRight" ? 1 : -1)); stage.classList.add("used"); }
  });
  show(0);
}

/* ================= 我的 ================= */
function renderMe() {
  const el = $("#tab-me");
  const sim = store.get("dev.sim");
  const q = store.get("quality", 1);
  const nFeat = FEATURED.filter((f) => unlocks[f.id]).length;
  el.innerHTML = `<div class="page-inner">
    <h1>我的</h1>
    <div class="card level"><span class="me-badge" aria-hidden="true"><svg class="ic"><use href="#i-user"/></svg></span>
      <div class="grow"><b style="font-size:20px">${esc(player.nickname)}</b> <span class="tag">#${esc(player.tag)}</span>
      <div class="tiny muted">加入於 ${new Date(player.createdAt).toLocaleDateString("zh-TW")}</div></div>
      <button class="btn" data-act="rename" type="button">改暱稱</button></div>
    <dl class="stats">
      <div><dt>解鎖的樹</dt><dd>${Object.keys(unlocks).length}</dd></div>
      <div><dt>認識樹種</dt><dd>${unlockedSpecies().size}</dd></div>
      <div><dt>主角樹</dt><dd>${nFeat}/${FEATURED.length}</dd></div>
      ${water ? `<div><dt>澆水天數</dt><dd>${water.days}</dd></div>` : ""}
      ${carbon ? `<div><dt>減碳天數</dt><dd>${carbon.days}</dd></div>` : ""}
    </dl>
    <div class="card"><h2>恢復碼</h2>
      <p class="tiny muted">換手機或清除瀏覽器資料時，用這組碼找回你的進度。請抄下來，不要給別人看。</p>
      ${player.recoveryCode
        ? `<p class="code" id="rc">••••••••</p><button class="linkbtn" data-act="showrc" type="button">顯示恢復碼</button>`
        : `<p class="tiny">這支手機沒有存到恢復碼。如果你之前有抄下來，那組碼仍然有效。</p>`}
      <p class="tiny muted">在新手機第一次打開時，點「我有恢復碼」輸入這組碼。用恢復碼登入後，舊手機會自動登出。</p></div>
    <div class="card"><h2>回報樹木狀況</h2>
      <p class="tiny muted">看到有人在砍樹、樹倒了或樹生病，可以通知管理員。在地圖點那棵樹再按「回報」最快；不知道是哪棵樹，就從這裡回報。</p>
      <button class="btn" data-act="report" type="button">回報樹木狀況</button></div>
    <div class="card"><h2>音效</h2>
      <div class="seg"><button class="${isMuted() ? "" : "on"}" data-snd="on" type="button">${mi("i-sound")} 開</button><button class="${isMuted() ? "on" : ""}" data-snd="off" type="button">${mi("i-mute")} 關</button></div>
      <p class="tiny muted">解鎖、升級時會有提示音。上課時可以先關掉。iPhone 沒聲音的話，確認側邊的靜音開關沒有打開。</p></div>
    <div class="card"><h2>畫質</h2>
      <div class="seg">${["高", "中", "低"].map((n, i) => `<button class="${q === i ? "on" : ""}" data-q="${i}" type="button">${n}</button>`).join("")}</div>
      <p class="tiny muted">手機發燙或卡頓時改成「低」。切換後會重新載入。</p></div>
    <div class="card"><h2>資料來源與隱私</h2>
      <p class="tiny">樹木資料：${esc(C.source.trees)}。<br>校舍輪廓：© ${esc(C.source.map)}，授權說明見 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">openstreetmap.org/copyright</a>。<br>樹的模型大小是示意，不代表實際樹高。</p>
      <p class="tiny muted">我們不收姓名、學號。暱稱、解鎖紀錄和隊伍存在學校使用的雲端伺服器（Cloudflare）。定位只在你按「定位」時讀取，在手機上計算距離，不會上傳你的位置。回報樹木狀況時，會送出那棵樹（或你選的區域）、狀況和你寫的說明，管理員看得到是誰回報的。</p></div>
    <div class="card"><h2>刪除帳號</h2>
      <p class="tiny muted">刪除後，你的暱稱、解鎖紀錄會從伺服器上清除，也會退出隊伍，而且不能復原。</p>
      <button class="btn danger" data-act="delete" type="button">刪除我的帳號</button></div>
    ${stage === "production" ? "" : `<div class="card"><h2>開發者工具 <span class="mock">${stage === "test" ? "測試站" : "本機"}</span></h2>
      <p class="tiny muted">電腦上沒有 GPS，可以假裝站在某棵樹旁邊來測試定位解鎖。</p>
      <label class="field"><span>模擬定位</span>
        <select id="sim-tree" class="btn">
          <option value="">關閉（用真的 GPS）</option>
          ${FEATURED.map((f) => `<option value="${f.id}" ${sim?.tree === f.id ? "selected" : ""}>站在 No.${f.no} ${esc(short(f.sp))} 旁</option>`).join("")}
          ${SAMPLE_OTHERS.map((t) => `<option value="${t.id}" ${sim?.tree === t.id ? "selected" : ""}>站在一般樹 ${esc(short(t.sp))}（${t.id}）旁</option>`).join("")}
          <option value="outside" ${sim?.tree === "outside" ? "selected" : ""}>在校外</option>
        </select></label>
      <label class="field"><span>模擬定位誤差</span>
        <select id="sim-acc" class="btn">${[4, 12, 30].map((a) => `<option value="${a}" ${(sim?.acc ?? 4) === a ? "selected" : ""}>${a} 公尺${a > MAX_ACC ? "（太不準）" : ""}</option>`).join("")}</select></label>
      <details id="qr-dev"><summary class="linkbtn">QR 樹牌測試連結</summary>
        <ul class="list" id="qr-links"><li class="tiny muted">讀取中…</li></ul></details>
      <label class="field dev-all"><span>圖鑑與角色全開</span>
        <span class="seg"><button class="${devAll() ? "" : "on"}" data-devall="0" type="button">關</button><button class="${devAll() ? "on" : ""}" data-devall="1" type="button">開</button></span></label>
      <p class="tiny muted">測試用：只改這支手機的畫面，圖鑑 ${SPECIES.length} 種全部看得到、角色造型全部能穿；伺服器上的解鎖紀錄和等級不變，關掉就恢復。</p>
      <button class="btn danger" data-act="reset" type="button">清除所有資料，重新開始</button></div>`}
  </div>`;
  const qrDev = $("#qr-dev");
  if (qrDev) qrDev.addEventListener("toggle", async () => {
    const ul = $("#qr-links");
    if (!qrDev.open || ul.dataset.done) return;
    try {
      const keys = await api.devQrLinks(FEATURED.map((f) => f.id));
      ul.innerHTML = FEATURED.map((f) => `<li><a href="#/tree/${f.id}?k=${esc(keys[f.id])}">No.${f.no} ${esc(short(f.sp))}</a><span class="tag">k=${esc(keys[f.id])}</span></li>`).join("")
        + `<li><a href="#/tree/${FEATURED[0].id}?k=XXXXXX">錯誤的驗證碼（應該失敗）</a></li>`;
      ul.dataset.done = "1";
    } catch (err) { ul.innerHTML = `<li class="tiny err">${esc(err.message)}</li>`; }
  });
  el.onclick = async (e) => {
    const qb = e.target.closest("[data-q]");
    if (qb) { store.set("quality", +qb.dataset.q); store.set("loading", 0); location.reload(); return; }
    const da = e.target.closest("[data-devall]");
    if (da) {
      store.set("dev.all", da.dataset.devall === "1");
      el.querySelectorAll("[data-devall]").forEach((x) => x.classList.toggle("on", x === da));
      toast(devAll() ? "圖鑑與角色已全開（只有這支手機看得到）" : "已關閉全開，回到真的解鎖進度");
      return;
    }
    const sb = e.target.closest("[data-snd]");
    if (sb) {
      setMuted(sb.dataset.snd === "off");
      el.querySelectorAll("[data-snd]").forEach((x) => x.classList.toggle("on", x === sb));
      if (!isMuted()) SFX.unlock();   // 打開時讓學生聽一下
      return;
    }
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (a === "showrc") {
      // 顯示後換成「複製」按鈕（2026-12-09 使用者要求）
      $("#rc").textContent = player.recoveryCode;
      e.target.outerHTML = `<button class="btn" data-act="copyrc" type="button">複製恢復碼</button>`;
    }
    if (a === "copyrc") {
      try { await navigator.clipboard.writeText(player.recoveryCode); toast("已複製恢復碼，貼到安全的地方存起來"); }
      catch {
        // 沒有剪貼簿權限（例如不是 https）：把碼選起來，讓學生自己按複製
        const r = document.createRange(); r.selectNodeContents($("#rc"));
        getSelection().removeAllRanges(); getSelection().addRange(r);
        let ok = false;
        try { ok = document.execCommand("copy"); } catch { /* 舊方法也不行 */ }
        toast(ok ? "已複製恢復碼，貼到安全的地方存起來" : "沒辦法自動複製，已經幫你選好，請長按或按 Ctrl+C 複製");
      }
    }
    if (a === "rename") renameDialog();
    if (a === "report") openReport();
    if (a === "reset" && await confirmBox("清除所有資料？", "暱稱、解鎖紀錄、隊伍都會刪掉，而且不能復原。", "清除")) { await api.resetAll(); location.reload(); }
    if (a === "delete" && await confirmBox("刪除你的帳號？", "暱稱、解鎖紀錄會從伺服器上清除，也會退出隊伍。刪除後不能復原，恢復碼也會失效。", "刪除")) {
      try { await api.deleteMe(); location.reload(); } catch (err) { toast(err.message, 4000); }
    }
  };
  el.onchange = (e) => {
    if (e.target.id === "sim-tree" || e.target.id === "sim-acc") {
      const tree = $("#sim-tree").value;
      store.set("dev.sim", tree ? { tree, acc: +$("#sim-acc").value } : null);
      toast(tree ? "已開啟模擬定位，回地圖按「定位」試試" : "已改回真的 GPS");
    }
  };
}
function renameDialog() {
  modal(`<h2>改暱稱</h2>
    <label class="field"><span>新暱稱</span><input id="rn" maxlength="12" value="${esc(player.nickname)}"></label>
    <p class="err" id="rn-err"></p>
    <div class="row-btns"><button class="btn" data-close type="button">取消</button><button class="btn primary" data-save type="button">儲存</button></div>`,
    async (e, close) => {
      if (!e.target.closest("[data-save]")) return;
      try { player = await api.updateMe({ nickname: $("#rn").value }); close(); renderMe(); toast("暱稱已更新"); }
      catch (err) { $("#rn-err").textContent = err.message; }
    });
}

/* ================= 隊伍 ================= */
// 加油貼圖（固定幾種、不能打字）。隊友的動態：可以按；自己的動態：只顯示收到幾個
const CHEERS = [["wow", "好厲害"], ["want", "我也想去看"], ["clap", "加油"]];
function cheerRow(a) {
  const n = (k) => a.cheers?.[k] || 0;
  if (a.self) {
    const got = CHEERS.filter(([k]) => n(k));
    return got.length ? `<div class="cheers got">${got.map(([k, label]) => `<span class="cheer-tag">${label} ×${n(k)}</span>`).join("")}</div>` : "";
  }
  return `<div class="cheers" data-row="${esc(a.playerId + "|" + a.species)}">${CHEERS.map(([k, label]) =>
    `<button type="button" class="${a.myCheer === k ? "on" : ""}" data-cheer="${k}" data-to="${esc(a.playerId)}" data-sp="${esc(a.species)}" aria-pressed="${a.myCheer === k}">${label}${n(k) ? ` ${n(k)}` : ""}</button>`).join("")}</div>`;
}
// 加油貼圖：按下去先在畫面上改好（只換那一列），再在背景送出。
// 同一則動態連按時，請求照順序一個一個送，只拿最後一次的伺服器結果對回畫面。
const cheerQueue = {}, cheerSeq = {};
function drawCheerRow(a, focusKind) {
  const row = document.querySelector(`.cheers[data-row="${CSS.escape(a.playerId + "|" + a.species)}"]`);
  if (!row) return;
  row.outerHTML = cheerRow(a);
  if (focusKind) document.querySelector(`.cheers[data-row="${CSS.escape(a.playerId + "|" + a.species)}"] [data-cheer="${focusKind}"]`)?.focus();
}
function pressCheer(btn) {
  const to = btn.dataset.to, sp = btn.dataset.sp, key = to + "|" + sp;
  const a = team?.activity?.find((x) => x.playerId === to && x.species === sp);
  if (!a) return;
  const kind = btn.dataset.cheer;
  const next = a.myCheer === kind ? "none" : kind;   // 按同一個貼圖第二次＝收回
  const counts = { ...(a.cheers || {}) };
  if (a.myCheer) counts[a.myCheer] = (counts[a.myCheer] || 0) - 1;
  if (next !== "none") counts[next] = (counts[next] || 0) + 1;
  for (const k of Object.keys(counts)) if (counts[k] <= 0) delete counts[k];
  a.cheers = counts; a.myCheer = next === "none" ? null : next;
  drawCheerRow(a, btn === document.activeElement ? kind : null);
  if (next !== "none") SFX.tap();
  const seq = cheerSeq[key] = (cheerSeq[key] || 0) + 1;
  cheerQueue[key] = (cheerQueue[key] || Promise.resolve())
    .then(() => api.cheer(to, sp, next))
    .then((t) => {
      if (cheerSeq[key] !== seq) return;   // 後面還有新的點擊，等最後一次
      // 只把這一則的數字換成伺服器的（別的列可能也正在送，不整個換掉 team）
      const s = t?.activity?.find((x) => x.playerId === to && x.species === sp);
      const cur = team?.activity?.find((x) => x.playerId === to && x.species === sp);
      if (!s || !cur) return;
      cur.cheers = s.cheers || {}; cur.myCheer = s.myCheer || null;
      drawCheerRow(cur);
    }, (err) => {
      toast(err.message, 4000);
      if (cheerSeq[key] === seq) renderTeam();   // 失敗：整頁重新抓，回到伺服器上的狀態
    });
}
// 隊伍拼圖：校園小地圖分成 9 塊（public/js/zones.js），全隊在那一塊認識夠多棵樹就點亮。
// 小地圖：x 往右、z 往下（跟地圖一開始的方向一樣）。每一塊＝那塊樹的外圍輪廓＋建築＋樹點。
let puzzleGeo = null;
function puzzleGeometry() {
  if (puzzleGeo) return puzzleGeo;
  const xs = C.boundary.map((p) => p[0]), zs = C.boundary.map((p) => p[1]);
  const pad = 8, minX = Math.min(...xs) - pad, minZ = Math.min(...zs) - pad;
  const W = Math.max(...xs) + pad - minX, H = Math.max(...zs) + pad - minZ;
  const pt = ([x, z]) => `${(x - minX).toFixed(1)},${(z - minZ).toFixed(1)}`;
  const poly = (p) => p.map(pt).join(" ");
  // 凸包（Andrew's monotone chain）：一塊的外圍輪廓
  const hull = (ps) => {
    ps = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of ps) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
    for (const p of ps.reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const areaOf = { "操場": [C.areas[0], C.areas[1]], "公園": [C.areas[2]] };
  const zones = ZONES.map((z) => {
    const ts = z.trees.split(" ").map((id) => treeById[id]).filter(Boolean);
    const pts = ts.map((t) => [t.x, t.z]);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const shapes = z.places.flatMap((name) => areaOf[name] ? areaOf[name].filter(Boolean).map((a) => a.poly) : C.buildings.filter((b) => b.name === name).map((b) => b.poly));
    return { id: z.id, name: z.name, hull: poly(hull(pts)), shapes: shapes.map(poly), dots: pts.map(pt), label: [cx - minX, cz - minZ] };
  });
  return (puzzleGeo = { W, H, outline: poly(C.boundary), zones });
}
function puzzleCard(puzzle) {
  const g = puzzleGeometry(), by = Object.fromEntries((puzzle || []).map((p) => [p.id, p]));
  const lit = (puzzle || []).filter((p) => p.done).length;
  const svg = `<svg class="puzzle-map" viewBox="0 0 ${g.W.toFixed(0)} ${g.H.toFixed(0)}" role="img" aria-label="校園拼圖，點亮 ${lit} 塊，共 ${g.zones.length} 塊">
    <polygon class="pz-outline" points="${g.outline}"/>
    ${g.zones.map((z) => `<g class="pz ${by[z.id]?.done ? "on" : ""}">
      <polygon class="pz-hull" points="${z.hull}"/>
      ${z.shapes.map((s) => `<polygon class="pz-bld" points="${s}"/>`).join("")}
      ${z.dots.map((d) => { const [x, y] = d.split(","); return `<circle class="pz-dot" cx="${x}" cy="${y}" r="1.7"/>`; }).join("")}
    </g>`).join("")}
    ${g.zones.map((z) => `<text class="pz-label ${by[z.id]?.done ? "on" : ""}" x="${z.label[0].toFixed(1)}" y="${z.label[1].toFixed(1)}">${esc(z.name)}</text>`).join("")}
  </svg>`;
  return `<div class="card"><h2>隊伍拼圖</h2>
    <div class="level"><span class="lv">${lit}</span><div class="grow"><b>/ ${g.zones.length} 塊</b><div class="progress"><i style="width:${(lit / g.zones.length) * 100}%"></i></div></div></div>
    ${svg}
    <ul class="pz-list">${(puzzle || []).map((p) => `<li class="${p.done ? "on" : ""}">${p.done ? mi("b-star") : ""}<span>${esc(p.name)}</span><b>${p.count}/${p.need}</b></li>`).join("")}</ul>
    <p class="tiny muted">校園分成 ${g.zones.length} 塊，全隊在同一塊認識 ${puzzle?.[0]?.need ?? 3} 棵不同的樹，那塊就會亮起來。大家分頭找，比較快喔！</p></div>`;
}
// 隊徽編輯：每一列只畫自己那一項，組合結果只在最上面的預覽（捲動時固定在上面）
const BADGE_NAMES = {
  shape: { shield: "盾牌", circle: "圓形", hex: "六角形", flag: "旗子" },
  split: { none: "不分割", v: "左右分", h: "上下分", diag: "斜切" },
  color: { green: "綠", teal: "青", blue: "藍", purple: "紫", pink: "粉紅", red: "紅", orange: "橘", yellow: "黃" },
  pattern: { none: "沒有紋樣", stripe: "斜紋", dot: "點點", wave: "波浪" },
  icon: { leaf: "葉子", tree: "大樹", flower: "花", bird: "小鳥", sun: "太陽", drop: "水滴", star: "星星", mushroom: "香菇" },
  ribbon: { none: "沒有飾帶", on: "飾帶" },
};
BADGE_NAMES.color2 = { ...BADGE_NAMES.color, white: "白" };
const BADGE_ROWS = [["shape", "形狀"], ["split", "分割"], ["color", "主色"], ["color2", "副色"], ["pattern", "紋樣"], ["icon", "圖案"], ["ribbon", "飾帶"]];
const litOf = (puzzle) => (puzzle || []).filter((p) => p.done).length;
function growthLine(puzzle) {
  const lit = litOf(puzzle), total = (puzzle || []).length || 9, g = badgeGrowth(lit);
  const now = g.name ? `：${g.name}` : "";
  const next = g.next ? `，再點亮 ${g.next.need} 塊換${g.next.name}` : "，外框滿級了";
  return `隊伍拼圖點亮 ${lit}/${total} 塊${now}${next}`;
}
function badgeDialog() {
  let cur = { ...team.badge };
  const lit = litOf(team.puzzle);
  const body = () => `<div class="badge-head"><h2>設計隊徽</h2>
    <div class="badge-preview">${badgeSvg(cur, 132, lit)}</div>
    <p class="tiny muted">${esc(growthLine(team.puzzle))}</p></div>
    ${BADGE_ROWS.filter(([k]) => k !== "color2" || cur.split !== "none" || cur.ribbon !== "none").map(([k, label]) =>
      `<p class="badge-row-label">${label}${k === "color2" ? `<span class="tiny muted">（分割和飾帶的顏色）</span>` : ""}</p><div class="badge-opts" role="group" aria-label="${label}">${Object.keys(BADGE_FIELDS[k]).map((v) =>
      `<button type="button" class="${cur[k] === v ? "on" : ""}" data-k="${k}" data-v="${v}" aria-pressed="${cur[k] === v}" aria-label="${BADGE_NAMES[k][v]}">${badgeOptionSvg(k, v)}</button>`).join("")}</div>`).join("")}
    <p class="err" id="bd-err"></p>
    <div class="row-btns"><button class="btn" data-close type="button">取消</button><button class="btn primary" data-save type="button">儲存</button></div>`;
  modal(`<div id="bd">${body()}</div>`, async (e, close) => {
    const o = e.target.closest("[data-k]");
    if (o) { cur = { ...cur, [o.dataset.k]: o.dataset.v }; $("#bd").innerHTML = body(); SFX.tap(); return; }
    if (!e.target.closest("[data-save]")) return;
    try { team = await api.setBadge(cur); close(); renderTeam(); toast("隊徽換好了"); }
    catch (err) { $("#bd-err").textContent = err.message; }
  });
  $("#modal-body").scrollTop = 0;   // modal() 會把焦點放在「儲存」而捲到底，打開時從頭看
}
// 隊友的小人：world.js 畫成圖片（第一次要載入 3D 程式，所以先顯示空框，畫好再補上）
async function fillAvatars(root) {
  const imgs = [...root.querySelectorAll("img[data-av]")];
  if (!imgs.length) return;
  try {
    const { avatarSnapshot } = await import("./world.js");
    for (const img of imgs) img.src = avatarSnapshot(JSON.parse(img.dataset.av), 160);
  } catch { /* 手機不支援 3D 時就只顯示空框 */ }
}
async function showMember(m) {
  const { avatarSnapshot } = await import("./world.js");
  modal(`<div class="member-big">
      <img src="${avatarSnapshot(m.avatar || {}, 320)}" alt="${esc(m.nickname)}的角色" width="200" height="250">
      <h2>${esc(m.nickname)} <span class="tag">#${esc(m.tag)}</span></h2>
      <p class="muted">${m.id === team.ownerId ? "隊長・" : ""}認識 ${m.self ? unlockedSpecies().size : (m.species || []).length} 種樹</p>
    </div>
    <div class="row-btns"><button class="btn primary" data-close type="button">好</button></div>`);
}
async function renderTeam() {
  const el = $("#tab-team");
  try { team = await api.getMyTeam(); }
  catch (err) {
    el.innerHTML = `<div class="page-inner"><h1>隊伍</h1><p class="err">${esc(err.message)}</p><button class="btn" data-act="retry" type="button">再試一次</button></div>`;
    el.onclick = (e) => { if (e.target.closest("[data-act=retry]")) renderTeam(); };
    return;
  }
  if (!team) {
    el.innerHTML = `<div class="page-inner">
      <h1>隊伍</h1>
      <p class="muted">和同學組隊，一起把校園的樹找齊。每隊最多 5 人。</p>
      <div class="card"><h2>建立隊伍</h2>
        <label class="field"><span>隊名</span><input id="tn" maxlength="10" placeholder="2～10 個字"></label>
        <p class="err" id="tn-err"></p>
        <button class="btn primary big" data-act="create" type="button">建立</button></div>
      <div class="card"><h2>用邀請碼加入</h2>
        <label class="field"><span>邀請碼</span><input id="tc" maxlength="6" placeholder="6 碼英文和數字" style="text-transform:uppercase;font-family:var(--font-num);letter-spacing:.15em"></label>
        <p class="err" id="tc-err"></p>
        <button class="btn big" data-act="join" type="button">加入</button>
        ${stage === "local" ? `<p class="tiny muted">本機預覽沒有伺服器，只能加入示範隊伍 <b>DEMO01</b>。</p>` : ""}</div>
    </div>`;
    el.onclick = async (e) => {
      const a = e.target.closest("[data-act]")?.dataset.act;
      try {
        if (a === "create") { await api.createTeam($("#tn").value); renderTeam(); toast("隊伍建立好了，把邀請碼給同學吧"); }
        if (a === "join") { await api.joinTeam($("#tc").value); renderTeam(); toast("加入隊伍了！"); }
      } catch (err) { $(a === "create" ? "#tn-err" : "#tc-err").textContent = err.message; }
    };
    return;
  }
  const mine = unlockedSpecies();
  const union = new Set(mine);
  team.members.forEach((m) => (m.species || []).forEach((s) => union.add(s)));
  const isOwner = team.ownerId === player.id;
  el.innerHTML = `<div class="page-inner">
    <div class="team-head">
      <button class="team-badge" type="button" ${isOwner ? `data-act="badge" aria-label="設計隊徽"` : `disabled aria-label="隊徽"`}>${badgeSvg(team.badge, 76, litOf(team.puzzle))}${isOwner ? `<span class="badge-edit">${mi("i-pen")}</span>` : ""}</button>
      <div class="grow"><h1>${esc(team.name)}${team.mock ? `<span class="mock">示範隊伍</span>` : ""}</h1>
        <p class="tiny muted">${isOwner ? "你是隊長，點隊徽可以重新設計" : "隊徽由隊長設計"}</p></div>
    </div>
    <div class="card"><h2>邀請碼</h2>
      <div class="code-row"><p class="code" id="team-code">${esc(team.code)}</p>
        <button class="copy-btn" data-act="copycode" type="button" aria-label="複製邀請碼" title="複製邀請碼">${mi("i-copy")}</button></div>
      <p class="tiny muted">同學在「隊伍」分頁輸入這組碼就能加入。目前 ${team.members.length} / ${team.settings.maxMembers} 人。</p></div>
    <div class="card"><h2>隊伍圖鑑</h2>
      <div class="level"><span class="lv">${union.size}</span><div class="grow"><b>/ ${SPECIES.length} 種</b><div class="progress"><i style="width:${(union.size / SPECIES.length) * 100}%"></i></div></div></div>
      <p class="tiny muted">全隊認識的樹種合起來算。你貢獻了 ${mine.size} 種。</p></div>
    ${puzzleCard(team.puzzle)}
    <div class="card"><h2>隊伍動態</h2>
      ${(team.activity || []).length ? `<ul class="feed">${team.activity.map((a) => `
        <li><span class="feed-art" aria-hidden="true">${icon(a.species)}</span>
          <div class="grow"><b>${a.self ? "你" : esc(a.nickname)}</b> 認識了 <b>${esc(short(a.species))}</b>${featuredSpecies.has(a.species) ? ` ${mi("b-star")}` : ""}${a.mock ? `<span class="mock">示範</span>` : ""}
            ${cheerRow(a)}</div>
          <span class="tiny muted">${esc(dayLabel(a.day))}</span></li>`).join("")}</ul>`
        : `<p class="tiny muted">還沒有動態。隊友認識新的樹種時，會出現在這裡。</p>`}
      <p class="tiny muted">只顯示是哪一天，不顯示時間和是哪一棵樹，保護大家的位置。隊友的動態可以按貼圖幫他加油。</p></div>
    <div class="card"><h2>成員</h2><ul class="list members">${team.members.map((m) => `
      <li><button class="member-av" type="button" data-member="${esc(m.id)}" aria-label="看${esc(m.nickname)}的角色">
          <img data-av="${esc(JSON.stringify(m.avatar || {}))}" alt="" width="48" height="60">
          ${m.id === team.ownerId ? `<span class="crown" title="隊長">${mi("b-crown")}</span>` : ""}</button>
        <span class="grow"><b>${esc(m.nickname)}</b> <span class="tag">#${esc(m.tag)}</span>${m.self ? "（你）" : ""}${m.mock ? `<span class="mock">示範</span>` : ""}
        <div class="tiny muted">認識 ${m.self ? mine.size : (m.species || []).length} 種</div></span>
        ${m.self ? "" : `<button class="linkbtn" data-report="${esc(m.id)}" data-name="${esc(m.nickname)}" type="button">檢舉暱稱</button>`}</li>`).join("")}</ul></div>
    <div class="card"><h2>隊伍任務</h2><p class="muted tiny">規劃中。之後會在這裡放全隊一起完成的目標。</p></div>
    <button class="btn danger" data-act="leave" type="button">退出隊伍</button>
  </div>`;
  fillAvatars(el);
  el.onclick = async (e) => {
    const r = e.target.closest("[data-report]");
    const c = e.target.closest("[data-cheer]");
    const mb = e.target.closest("[data-member]");
    if (mb) return showMember(team.members.find((m) => m.id === mb.dataset.member));
    if (e.target.closest("[data-act]")?.dataset.act === "badge") return badgeDialog();
    if (e.target.closest("[data-act]")?.dataset.act === "copycode") {
      try { await navigator.clipboard.writeText(team.code); toast("已複製邀請碼，傳給同學吧"); }
      catch {
        // 沒有剪貼簿權限（例如不是 https）：把碼選起來，讓學生自己按複製
        const rg = document.createRange(); rg.selectNodeContents($("#team-code"));
        getSelection().removeAllRanges(); getSelection().addRange(rg);
        toast("請長按選取的邀請碼複製");
      }
      return;
    }
    if (c) return pressCheer(c);
    try {
      if (r && await confirmBox(`檢舉「${r.dataset.name}」？`, "老師會收到通知，確認暱稱不適當後會請對方改名。", "檢舉")) {
        await api.reportNickname(r.dataset.report, "nickname");
        toast("已送出檢舉，謝謝你");
      }
      if (e.target.closest("[data-act]")?.dataset.act === "leave" && await confirmBox("退出隊伍？", "你的解鎖紀錄會保留，但不會再算進這個隊伍。", "退出")) {
        await api.leaveTeam();
        renderTeam();
      }
    } catch (err) { toast(err.message, 4000); }
  };
}

/* ================= 第一次進入 ================= */
function onboard() {
  return new Promise((resolve) => {
    const wrap = $("#onboard"), form = $("#onboard-form"), input = $("#onboard-name"), err = $("#onboard-err");
    const rForm = $("#recover-form"), rInput = $("#recover-code"), rErr = $("#recover-err");
    const show = (recovering) => {
      form.hidden = recovering; rForm.hidden = !recovering;
      (recovering ? rInput : input).focus();
    };
    wrap.hidden = false;
    show(false);
    input.addEventListener("input", () => (err.textContent = ""));
    rInput.addEventListener("input", () => (rErr.textContent = ""));
    $("#to-recover").addEventListener("click", () => show(true));
    $("#to-new").addEventListener("click", () => show(false));
    const busy = (f, on) => f.querySelectorAll("button").forEach((b) => (b.disabled = on));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = checkName(input.value);
      if (msg) { err.textContent = msg; return; }
      busy(form, true);
      try {
        const p = await api.createPlayer(input.value);
        wrap.hidden = true;
        resolve(p);
      } catch (ex) { err.textContent = ex.message; }
      finally { busy(form, false); }
    });
    rForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      busy(rForm, true);
      try {
        const p = await api.recover(rInput.value);
        wrap.hidden = true;
        toast(`歡迎回來，${p.nickname}！`);
        resolve(p);
      } catch (ex) { rErr.textContent = ex.message; }
      finally { busy(rForm, false); }
    });
  });
}

/* ================= 啟動 ================= */
(async () => {
  const quality = pickQuality();
  await say("載入 3D 引擎…", 0.2);
  let mod;
  try { mod = await import("./world.js"); }
  catch (e) { console.error(e); throw new Error("3D 引擎載入失敗。請確認網路連線（校園 Wi-Fi 不穩時可以換行動網路），再重新整理。"); }
  bootSpin();   // 不用等
  await say("整理校園地圖…", 0.45);
  nav = createNav(C.boundary, C.buildings, { blocked: terrain.steep, inPassage: terrain.inPassage, yards: terrain.yards });
  await say("種下校園的樹…", 0.7);   // 2026-12-09 使用者：載入畫面不顯示樹木總數
  world = mod.createWorld($("#stage"), {
    C, trees, featured: FEATURED, quality, reduced, terrain, nav,
    onTapTree: walkToTree,
    onTapGround: walkToPoint,
    onView,
  });
  setupAttribution();
  world.renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (quality < 2) { store.set("quality", quality + 1); location.reload(); }
    else bootFail("手機的顯示晶片暫時撐不住，請關掉其他 App 後重新整理。");
  });
  setTimeout(() => store.set("loading", 0), 15000);

  await say("讀取你的紀錄…", 0.9);
  stage = (await api.info()).stage;
  const chip = $("#stage-chip");
  chip.textContent = { local: "本機預覽・假資料", test: "測試站", unknown: "伺服器連線中斷" }[stage] || "";
  chip.hidden = !chip.textContent;
  player = await api.getMe();
  document.body.classList.remove("loading");
  if (!player) player = await onboard();
  unlocks = await api.getUnlocks();
  try { water = await api.getWater(); } catch { water = null; } // 伺服器還沒建澆水資料表時，先不顯示澆水
  try { carbon = await api.getCarbon(); } catch { carbon = null; } // 伺服器還沒跑 0006 時，先不顯示減碳任務
  loadFortunes();   // 不用等：抽籤前拿到就用新的，沒拿到就用手機上存的
  setupWeather();   // 不用等：天氣拿到才慢慢變過去
  world.setAvatar(player.avatar);
  world.setUnlocked(unlocks);
  const saved = store.get("pos");
  const start = (saved && nav.walkable(saved.x, saved.z)) ? [saved.x, saved.z] : nav.nearestWalkable(0, 20);
  world.place(start[0], start[1]);
  refreshHud();
  refreshAvDot();

  setupPill("daily", goDaily);
  setupPill("fortune", openFortune);
  refreshDaily();
  refreshFortune();
  fitPills();
  addEventListener("resize", () => fitPills());   // 轉橫直或視窗變窄
  // 過了午夜回到畫面：紅點再亮、兩個按鈕回到預設展開／收合
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshFortune(); applyPill("daily"); fitPills(); } });
  // 過了午夜回到畫面：換成新的一天的今日主角樹、澆水次數、減碳任務（新的一張）
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) return;
    if (carbon && carbon.today !== taipeiToday()) { try { carbon = await api.getCarbon(); } catch { /* 下次再試 */ } }
    if (!water || water.today === taipeiToday()) return;
    try { water = await api.getWater(); } catch { /* 下次再試 */ }
    refreshDaily();
  });
  $("#btn-locate").addEventListener("click", locate);
  $("#btn-me").addEventListener("click", () => world.centerOnMe());
  $("#btn-home").addEventListener("click", () => world.home());
  $("#btn-compass").addEventListener("click", () => world.northUp());
  // 第一次玩：提示可以調上下角度（只出現一次，記在 fuxing.tiltTip）
  if (!store.get("tiltTip")) setTimeout(() => {
    if (current !== "map" || !$("#modal").hidden) return;   // 正在看別的頁或視窗：下次開遊戲再提示
    store.set("tiltTip", 1);
    toast(matchMedia("(pointer: coarse)").matches ? "兩指一起上下滑，可以調整地圖的角度" : "按住 Shift 上下拖曳，可以調整地圖的角度", 4500);
  }, 6000);
  handleRoute();
  window.__fuxing = { world, nav, treeById, walkToTree, walkToPoint }; // 測試用
  if (!store.get("seenHint")) {
    store.set("seenHint", 1);
    setTimeout(() => toast("點地圖讓小人走過去，點樹看資料；兩指可以縮放、旋轉", 5000), 600);
  }
})().catch((e) => {
  console.error(e);
  bootFail(e.message?.startsWith("3D") ? e.message : "啟動失敗：" + (e.message || e));
});
