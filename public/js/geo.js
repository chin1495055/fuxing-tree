// 經緯度 ↔ 校園公尺座標（x 向東、z 向南，原點是校界中心；和 campus-data.js 同一套換算）
// 定位只在按下「定位」時讀，座標只在手機上計算，不上傳。
const [LAT0, LON0] = window.CAMPUS.origin;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const KZ = 110574;

export function toLocal(lat, lon) {
  return { x: (lon - LON0) * KX, z: -(lat - LAT0) * KZ };
}

/**
 * 連續讀幾次定位，用精度加權平均。
 * 回傳 { x, z, acc }（acc 單位公尺）。失敗時丟出寫給學生看的錯誤訊息。
 */
export function readPosition({ samples = 4, timeout = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("這支手機的瀏覽器不支援定位"));
    if (!window.isSecureContext) return reject(new Error("定位需要 https 網址才能使用"));
    const got = [];
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      if (!got.length) return reject(new Error("讀不到位置，請到空曠處再試一次"));
      let sw = 0, sx = 0, sz = 0;
      got.forEach((p) => { const w = 1 / Math.max(p.acc, 1) ** 2; sw += w; sx += p.x * w; sz += p.z * w; });
      const best = Math.min(...got.map((p) => p.acc));
      resolve({ x: sx / sw, z: sz / sw, acc: best, samples: got.length });
    };
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        got.push({ ...toLocal(latitude, longitude), acc: accuracy });
        if (got.length >= samples) finish();
      },
      (err) => {
        if (done) return;
        done = true;
        navigator.geolocation.clearWatch(watch);
        clearTimeout(timer);
        reject(new Error(err.code === 1
          ? "沒有定位權限。請到瀏覽器設定允許這個網站使用位置"
          : "讀不到位置，請到空曠處再試一次"));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout },
    );
    const timer = setTimeout(finish, timeout);
  });
}

/** 解鎖距離規則：距離 − 定位誤差（最多扣 10 m）≤ 5 m */
export const UNLOCK_RADIUS = 5;
export const MAX_ACC = 20;
export function canUnlock(dist, acc) {
  return dist - Math.min(acc, 10) <= UNLOCK_RADIUS;
}
