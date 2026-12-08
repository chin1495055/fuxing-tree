/* 地圖天氣：把中央氣象署的資料變成地圖上 5 種天氣。伺服器（src/api.js）和測試共用這一份。
   2026-12-08 使用者決定（建議版）：跟北投當下天氣一樣；只改畫面、不改玩法；不跟著時間變黑夜。

   資料來源（中央氣象署開放資料，要金鑰 CWA_KEY）：
   - 天空樣子：F-D0047-061 臺北市鄉鎮天氣預報，取北投區「現在這個時段」的天氣現象（例如「多雲時陰短暫陣雨」）
   - 現在有沒有下雨：O-A0002-001 自動雨量站，取離學校最近（5 公里內）的雨量站，最近 10 分鐘或 1 小時有雨量就算在下雨
   預報說會下雨、但雨量站沒量到雨 → 只畫陰天或多雲；雨量站量到雨 → 一定畫雨（預報有「雷」就畫雷雨）。 */

// 座標＝campus-data.js 的 origin（復興高中校園）。預報最細只到行政區，所以天空和溫度用北投區預報；
// 學校裡沒有雨量站，下雨與否用離這個點最近的雨量站（目前是北投國小站）。
export const SCHOOL = { name: "復興高中", lat: 25.1431703, lon: 121.5020904, town: "北投區" };

export const KINDS = {
  sunny: { name: "晴" },
  cloudy: { name: "多雲" },
  overcast: { name: "陰" },
  rain: { name: "雨" },
  storm: { name: "雷雨" },
};
export const isKind = (k) => Object.prototype.hasOwnProperty.call(KINDS, k);

/* 天氣現象文字＋現在有沒有在下雨 → 5 種之一。
   rainNow：true＝雨量站量到雨、false＝沒量到、null＝沒有雨量資料（只能相信預報） */
export function decideKind(text, rainNow = null) {
  const t = String(text || "");
  const thunder = t.includes("雷");
  const base = t.includes("陰") ? "overcast" : t.includes("雲") ? "cloudy" : t.includes("晴") ? "sunny" : t.includes("雨") ? "overcast" : "cloudy";
  if (rainNow === true) return thunder ? "storm" : "rain";
  if (rainNow === false) return thunder && base === "sunny" ? "cloudy" : base;
  if (thunder) return "storm";
  if (t.includes("雨")) return "rain";
  return base;
}

/* ---------- 讀氣象署 JSON（新舊兩種欄位名稱都認得，找不到就回 null，不丟錯） ---------- */
const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
// 氣象署時間：新版是 "2026-12-08T09:00:00+08:00"；舊版是 "2026-12-08 09:00:00"（沒寫時區＝台灣時間，伺服器在 UTC，要自己補 +08:00）
const parseTime = (s) => {
  const t = String(s || "").trim();
  return Date.parse(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(t) ? t.replace(" ", "T") + "+08:00" : t);
};

/** 鄉鎮預報 → { text, temp }（找不到就是 null） */
export function parseForecast(json, town = SCHOOL.town, nowMs = Date.now()) {
  const recs = json?.records || {};
  const groups = arr(pick(recs, "Locations", "locations"));
  let loc = null;
  for (const g of groups) {
    loc = arr(pick(g, "Location", "location")).find((l) => pick(l, "LocationName", "locationName") === town);
    if (loc) break;
  }
  if (!loc) return { text: null, temp: null };
  const els = arr(pick(loc, "WeatherElement", "weatherElement"));
  const el = (...names) => els.find((e) => names.includes(pick(e, "ElementName", "elementName")));
  const times = (e) => arr(pick(e, "Time", "time")).map((x) => {
    const s = parseTime(pick(x, "StartTime", "startTime", "DataTime", "dataTime")), e2 = parseTime(pick(x, "EndTime", "endTime"));
    const v = arr(pick(x, "ElementValue", "elementValue"))[0] || {};
    return { s, e: Number.isFinite(e2) ? e2 : null, v };
  }).filter((x) => Number.isFinite(x.s));
  // 有起訖的時段：取包含現在的那段，沒有就取最近的下一段；只有單一時間點的（溫度）：取最接近現在的
  const nearest = (list) => {
    if (!list.length) return null;
    const cur = list.find((x) => x.e !== null && x.s <= nowMs && nowMs < x.e);
    if (cur) return cur;
    return [...list].sort((a, b) => Math.abs(a.s - nowMs) - Math.abs(b.s - nowMs))[0];
  };
  const wx = nearest(times(el("天氣現象", "Wx")));
  const tp = nearest(times(el("溫度", "T")));
  const text = wx ? pick(wx.v, "Weather", "value") ?? null : null;
  const temp = tp ? num(pick(tp.v, "Temperature", "value")) : null;
  return { text: text === null ? null : String(text), temp };
}

function distKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r), y = (lat2 - lat1) * r;
  return Math.hypot(x, y) * 6371;
}
function stationLatLon(s) {
  const geo = pick(s, "GeoInfo", "geoInfo") || {};
  const coords = arr(pick(geo, "Coordinates", "coordinates"));
  const c = coords.find((x) => /WGS84/i.test(pick(x, "CoordinateName", "coordinateName") || "")) || coords[coords.length - 1];
  const lat = num(pick(c, "StationLatitude", "stationLatitude") ?? pick(s, "lat", "StationLatitude"));
  const lon = num(pick(c, "StationLongitude", "stationLongitude") ?? pick(s, "lon", "StationLongitude"));
  return lat === null || lon === null ? null : [lat, lon];
}
// 雨量：-998 當作沒下雨（0）；其他負數（-999 之類）是儀器沒資料，不算。接上真資料時再對一次氣象署的說明。
const rainVal = (v) => { const n = num(v); return n === -998 ? 0 : n === null || n < 0 ? null : n; };

/** 自動雨量站 → { rainNow: true/false/null, station, km }：離學校最近、而且有資料的那一站 */
export function parseRain(json, at = SCHOOL, maxKm = 5) {
  const list = arr(pick(json?.records || {}, "Station", "station", "location"));
  let best = null;
  for (const s of list) {
    const ll = stationLatLon(s);
    if (!ll) continue;
    const km = distKm(at.lat, at.lon, ll[0], ll[1]);
    if (km > maxKm || (best && km >= best.km)) continue;
    const re = pick(s, "RainfallElement", "rainfallElement") || {};
    const p10 = rainVal(pick(pick(re, "Past10Min") || {}, "Precipitation"));
    const p1h = rainVal(pick(pick(re, "Past1hr") || {}, "Precipitation"));
    const now = rainVal(pick(pick(re, "Now") || {}, "Precipitation"));
    if (p10 === null && p1h === null) continue;
    // 最近 10 分鐘有雨＝正在下；1 小時累積要 0.5 毫米以上才算（避免一小時前飄過幾滴就一直畫雨）
    const rainNow = (p10 ?? 0) > 0 || (p1h ?? 0) >= 0.5 || (now !== null && p10 === null && now > 0);
    best = { rainNow, station: String(pick(s, "StationName", "stationName", "locationName") || ""), km: Math.round(km * 10) / 10 };
  }
  return best || { rainNow: null, station: null, km: null };
}

/** 兩份資料 → 前端要的樣子
    place＝天氣代表的地點；area＝預報用的行政區；station／stationKm＝參考的雨量站和它離學校幾公里 */
export function buildWeather(forecastJson, rainJson, nowMs = Date.now()) {
  const f = forecastJson ? parseForecast(forecastJson, SCHOOL.town, nowMs) : { text: null, temp: null };
  const r = rainJson ? parseRain(rainJson) : { rainNow: null, station: null, km: null };
  if (f.text === null && r.rainNow === null) return null; // 兩份都讀不到：不要亂猜
  return {
    kind: decideKind(f.text, r.rainNow), text: f.text, temp: f.temp === null ? null : Math.round(f.temp), rainNow: r.rainNow,
    place: SCHOOL.name, area: SCHOOL.town, station: r.station, stationKm: r.km ?? null,
  };
}
