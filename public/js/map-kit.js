// 校園微縮模型（12/11 起的地圖風格）的小工具：把所有零件合成少數幾個網格（省繪製次數），顏色與暗部直接寫進頂點
import * as THREE from "three";

const cache = new Map();
export function rgb(hex) {
  if (!cache.has(hex)) { const c = new THREE.Color(hex); cache.set(hex, [c.r, c.g, c.b]); }
  return cache.get(hex);
}
export function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

export class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.leaf = 0; } // leaf＝1 的頂點會染上樹種的顏色
  tri(a, b, c, n, col, s = [1, 1, 1], ns = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    const V = d >= 0 ? [a, b, c] : [a, c, b], S = d >= 0 ? s : [s[0], s[2], s[1]], N = ns && (d >= 0 ? ns : [ns[0], ns[2], ns[1]]);
    const k = typeof col === "number" ? rgb(col) : col;
    for (let i = 0; i < 3; i++) {
      const m = N ? N[i] : n;
      this.p.push(V[i][0], V[i][1], V[i][2]); this.n.push(m[0], m[1], m[2]);
      this.c.push(k[0] * S[i], k[1] * S[i], k[2] * S[i]); this.f.push(this.leaf);
    }
  }
  quad(a, b, c, d, n, col, s = [1, 1, 1, 1]) {
    this.tri(a, b, c, n, col, [s[0], s[1], s[2]]);
    this.tri(a, c, d, n, col, [s[0], s[2], s[3]]);
  }
  // 併入任何 three 幾何（圓柱、圓環、球…）
  geo(g, col, m4 = null, shade = null) {
    const q = g.index ? g.toNonIndexed() : g.clone();
    if (m4) q.applyMatrix4(m4);
    const P = q.attributes.position, N = q.attributes.normal, k = typeof col === "number" ? rgb(col) : col;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      const s = shade ? shade(P.getX(i), P.getY(i), P.getZ(i), N.getY(i)) : 1;
      this.c.push(k[0] * s, k[1] * s, k[2] * s); this.f.push(this.leaf);
    }
    q.dispose();
  }
  // 法線用 8 位元、顏色用 16 位元存：一個頂點 24 bytes（全用浮點數要 36），手機記憶體省三分之一
  build() {
    const N = this.p.length / 3, g = new THREE.BufferGeometry(), n = new Int8Array(N * 4), c = new Uint16Array(N * 4);
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
      n[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, this.n[i * 3 + k])) * 127);
      c[i * 4 + k] = Math.round(Math.max(0, Math.min(1, this.c[i * 3 + k])) * 65535);
    }
    for (let i = 0; i < N; i++) { c[i * 4 + 3] = 65535; n[i * 4 + 3] = this.f[i] * 127; }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
    const nb = new THREE.InterleavedBuffer(n, 4);
    g.setAttribute("normal", new THREE.InterleavedBufferAttribute(nb, 3, 0, true));
    if (this.f.includes(1)) g.setAttribute("aLeaf", new THREE.InterleavedBufferAttribute(nb, 1, 3, true)); // 放在法線空著的第四格，不多佔記憶體
    g.setAttribute("color", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(c, 4), 3, 0, true));
    g.computeBoundingSphere();
    return g;
  }
}

export const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(sx, sy, sz));

/* ---------- 平面工具 ---------- */
export const ringOf = (poly) => {
  const n = poly.length;
  return poly[0][0] === poly[n - 1][0] && poly[0][1] === poly[n - 1][1] ? poly.slice(0, -1) : poly;
};
export function orient(poly) { // 統一成「邊的外側＝(uz, -ux)」的方向
  const p = ringOf(poly);
  let a = 0;
  p.forEach(([x, z], i) => { const [x2, z2] = p[(i + 1) % p.length]; a += x * z2 - x2 * z; });
  return a < 0 ? [...p].reverse() : p;
}
export function inset(ring, d) {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n];
    const e = (q, r) => { const L = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[0] - q[0]) / L, (r[1] - q[1]) / L]; };
    const u = e(a, p), v = e(p, b), nu = [-u[1], u[0]], nv = [-v[1], v[0]]; // 往內
    const mx = nu[0] + nv[0], mz = nu[1] + nv[1], k = Math.max(0.35, 1 + nu[0] * nv[0] + nu[1] * nv[1]);
    return [p[0] + (mx / k) * d, p[1] + (mz / k) * d];
  });
}
export const inPoly = (x, z, poly) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
};
// 牆面座標：o 起點、u 沿牆、n 朝外；P(沿牆, 高度, 往外)
export function frame(a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [u[1], -u[0]];
  return { L, u, n, a, b, P: (s, y, d = 0) => [a[0] + u[0] * s + n[0] * d, y, a[1] + u[1] * s + n[1] * d] };
}
export const offset = (f, d, s0 = 0, s1 = f.L) => { const p = f.P(s0, 0, d), q = f.P(s1, 0, d); return frame([p[0], p[2]], [q[0], q[2]]); };
