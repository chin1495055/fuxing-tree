// 暱稱、隊名檢查。正式版伺服器會用同一份規則再檢查一次，以伺服器為準。
// 字詞表只放常見例子，老師可以自行補充（全部寫小寫、不含空白）。
const BLOCKED = [
  // 髒話、辱罵
  "幹", "靠北", "靠杯", "機掰", "雞掰", "機八", "雞巴", "屌", "操你", "肏", "婊", "賤", "白痴", "白癡", "智障", "腦殘",
  "去死", "垃圾", "廢物", "低能", "北七", "王八", "混蛋", "滾", "三小", "啥小", "媽的", "他媽", "你娘", "妳娘", "淫", "色情", "做愛",
  "fuck", "fck", "shit", "bitch", "damn", "dick", "pussy", "sex", "porn", "nigger", "nigga", "asshole", "wtf", "stfu",
  // 冒充身分
  "老師", "校長", "主任", "教官", "管理員", "admin", "官方", "客服",
];

// 去掉空白、符號，英文轉小寫，常見替代字還原，避免用「幹 . 」「f*ck」繞過
function normalize(s) {
  return String(s).toLowerCase()
    .replace(/[\s._\-*~!@#$%^&()+=|\\/'"`,，。！？、:;：；]/g, "")
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/\$/g, "s");
}

const ALLOWED = /^[一-鿿A-Za-z0-9]+$/;

/** 回傳 null 代表可以用；否則回傳給學生看的原因 */
export function checkName(raw, { min = 2, max = 12, label = "暱稱" } = {}) {
  const s = String(raw || "").trim();
  if ([...s].length < min) return `${label}至少要 ${min} 個字`;
  if ([...s].length > max) return `${label}最多 ${max} 個字`;
  if (!ALLOWED.test(s)) return `${label}只能用中文、英文和數字`;
  const n = normalize(s);
  const plain = s.toLowerCase();
  if (BLOCKED.some((w) => n.includes(normalize(w)) || plain.includes(w))) return `這個${label}不適合使用，請換一個`;
  return null;
}
