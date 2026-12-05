/* 音效：不用任何音檔，用 Web Audio 即時合成（檔案小、離線也有聲音）。
   - 第一次點擊／觸控才建立 AudioContext（手機禁止自動播放）。
   - 固定的聲部池輪流使用，最後接限幅器避免破音；切到背景就暫停。
   - 靜音狀態記在 localStorage（fuxing.sound）。iOS 側邊靜音開關打開時 Web Audio 本來就不會出聲。 */
// 音效架構改寫自 Abyssal Garden (c) 2026 Maksymilian Dendura, MIT License
import { store } from "./store.js";

const VOL = 0.55;
let AC = null, OUT = null, voices = null, wet = null;
let muted = store.get("sound") === "off";

function build(ac) {
  const sr = ac.sampleRate, R = Math.random;
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to);
  // 殘響：會淡出、越來越暗的噪音
  const ir = new AudioBuffer({ length: sr * 2 | 0, numberOfChannels: 2, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0, b = 0; i < d.length; i++) { const t = i / sr; b += (R() * 2 - 1 - b) * (0.04 + 0.5 * Math.exp(-t * 2.5)); d[i] = b * (1 - Math.exp(-t * 30)) * Math.exp(-t * 2.6); }
  }
  const lim = N(DynamicsCompressorNode, { threshold: -6, knee: 6, ratio: 20, attack: 0.003, release: 0.3 }, ac.destination);
  OUT = G(0, lim);
  wet = N(ConvolverNode, { buffer: ir }, OUT);
  // 聲部池：振盪器 → 音量包絡 → 左右聲道 → 乾聲＋殘響。三角波像木琴／鐘琴，正弦波疊高八度當亮音
  voices = Array.from({ length: 10 }, (_, i) => {
    const p = N(StereoPannerNode, {}, OUT, G(0.35, wet)), g = G(0, p);
    return { p, g, o: N(OscillatorNode, { type: i % 2 ? "sine" : "triangle" }, g) };
  });
  OUT.gain.setTargetAtTime(muted ? 0 : VOL, ac.currentTime, 0.05);
}
// 一個音：頻率 f、從 t 開始、dur 秒、音量 vol
function note(t, f, dur, vol, pan = 0, slide = 1) {
  const v = voices.shift(); voices.push(v);
  const fq = v.o.frequency, g = v.g.gain, att = 0.008;
  v.p.pan.setValueAtTime(pan, t);
  fq.cancelScheduledValues(t); fq.setValueAtTime(f, t); if (slide !== 1) fq.exponentialRampToValueAtTime(f * slide, t + dur);
  g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(vol, t + att); g.setTargetAtTime(0, t + att, dur / 4);
}
const hz = (n) => 523.25 * 2 ** (n / 12); // 以 C5 為 0 的半音
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export function unlockAudio() {
  if (!AC) {
    try { AC = new AudioContext({ latencyHint: "interactive" }); build(AC); } catch { AC = null; return; }
  }
  if (AC.state === "suspended" && !document.hidden) AC.resume();
}
addEventListener("pointerdown", unlockAudio);
addEventListener("keydown", unlockAudio);
document.addEventListener("visibilitychange", () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  store.set("sound", m ? "off" : "on");
  if (OUT) OUT.gain.setTargetAtTime(m ? 0 : VOL, AC.currentTime, 0.08);
}

const ready = () => AC && !muted && AC.state !== "closed";
export const SFX = {
  // 解鎖：五聲音階往上四個音，最後一個長一點
  unlock() {
    if (!ready()) return;
    const t = AC.currentTime + 0.02;
    [0, 4, 7, 12].forEach((n, i) => {
      note(t + i * 0.085, hz(n), i === 3 ? 1.2 : 0.35, 0.22, -0.3 + i * 0.2);
      if (i === 3) note(t + i * 0.085, hz(n + 12), 1.0, 0.08, 0.3);
    });
  },
  // 圖鑑新增一種（比 unlock 再多一串閃亮的高音）
  newSpecies() {
    if (!ready()) return;
    const t = AC.currentTime + 0.4;
    for (let i = 0; i < 5; i++) note(t + i * 0.06, hz(PENTA[5 + i]), 0.5, 0.07, (Math.random() - 0.5) * 1.2);
  },
  // 升級／拿到新造型：小號角似的大三和弦往上
  levelUp() {
    if (!ready()) return;
    const t = AC.currentTime + 0.75;
    [[0, 4, 7], [5, 9, 12], [7, 11, 14], [12, 16, 19]].forEach((ch, i) =>
      ch.forEach((n, k) => note(t + i * 0.13, hz(n - 12), i === 3 ? 1.4 : 0.3, 0.1, (k - 1) * 0.4)));
  },
  // 澆水：一串往上滑的短促高音，像水滴落下的「啵」聲，最後一個溫暖的和弦
  water() {
    if (!ready()) return;
    const t = AC.currentTime + 0.05;
    for (let i = 0; i < 7; i++) {
      const f = 900 + Math.random() * 700;
      note(t + i * 0.11 + Math.random() * 0.04, f, 0.12, 0.09, (Math.random() - 0.5) * 1.4, 1.9);
    }
    [0, 4, 7].forEach((n, k) => note(t + 0.85, hz(n), 1.0, 0.09, (k - 1) * 0.3));
  },
  // 搖籤筒：一串短促往下掉的木頭碰撞聲（約 1 秒）
  shake() {
    if (!ready()) return;
    const t = AC.currentTime + 0.02;
    for (let i = 0; i < 9; i++) note(t + i * 0.12 + Math.random() * 0.03, 360 + Math.random() * 280, 0.06, 0.16, (Math.random() - 0.5) * 1.2, 0.7);
  },
  // 籤掉出來：清脆的「叮」＋往上三個音
  fortune() {
    if (!ready()) return;
    const t = AC.currentTime + 0.02;
    note(t, 520, 0.07, 0.18, 0, 0.8);
    [7, 12, 16, 19].forEach((n, i) => note(t + 0.12 + i * 0.09, hz(n), i === 3 ? 1.3 : 0.35, 0.13, -0.3 + i * 0.2));
    note(t + 0.39, hz(31), 1.0, 0.05, 0.3);
  },
  // 輕輕的按鍵音（只給主要動作用）
  tap() {
    if (!ready()) return;
    note(AC.currentTime + 0.01, 800, 0.08, 0.05, 0, 1.5);
  },
};
