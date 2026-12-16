// 可走區域與找路：校界（外擴 3%，和島的草地一樣大）減去建築，1 公尺一格，A* 找路後拉直。
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// blocked(x, z)：地形太陡（擋土牆、邊坡）走不過去；inPassage(x, z)：建築的穿堂，雖然在建築範圍內也可以走；yards：校界外也能走的空地（側門前）
export function createNav(boundary, buildings, { cell = 1, grow = 1.03, blocked = null, inPassage = null, yards = [] } = {}) {
  const outer = boundary.map(([x, z]) => [x * grow, z * grow]);
  const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]);
  const minX = Math.floor(Math.min(...xs)) - 2, minZ = Math.floor(Math.min(...zs)) - 2;
  const W = Math.ceil((Math.max(...xs) + 2 - minX) / cell), H = Math.ceil((Math.max(...zs) + 2 - minZ) / cell);
  const grid = new Uint8Array(W * H); // 1 = 可以走
  const bboxes = buildings.map((b) => {
    const bx = b.poly.map((p) => p[0]), bz = b.poly.map((p) => p[1]);
    return [Math.min(...bx) - 0.4, Math.max(...bx) + 0.4, Math.min(...bz) - 0.4, Math.max(...bz) + 0.4, b.poly];
  });
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = minX + (i + 0.5) * cell, z = minZ + (j + 0.5) * cell;
      if (!pointInPoly(x, z, outer) && !yards.some((p) => pointInPoly(x, z, p))) continue;
      let wall = false;
      if (!inPassage?.(x, z)) {
        for (const [x0, x1, z0, z1, poly] of bboxes) {
          if (x < x0 || x > x1 || z < z0 || z > z1) continue;
          if (pointInPoly(x, z, poly)) { wall = true; break; }
        }
      }
      if (!wall && !blocked?.(x, z)) grid[j * W + i] = 1;
    }
  }

  const toCell = (x, z) => [Math.floor((x - minX) / cell), Math.floor((z - minZ) / cell)];
  const center = (i, j) => [minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell];
  const ok = (i, j) => i >= 0 && j >= 0 && i < W && j < H && grid[j * W + i] === 1;
  const walkable = (x, z) => { const [i, j] = toCell(x, z); return ok(i, j); };

  function nearestWalkable(x, z, maxR = 60) {
    const [ci, cj] = toCell(x, z);
    if (ok(ci, cj)) return [x, z];
    let best = null, bd = Infinity;
    for (let r = 1; r <= maxR; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !ok(ci + di, cj + dj)) continue;
          const [px, pz] = center(ci + di, cj + dj);
          const d = Math.hypot(px - x, pz - z);
          if (d < bd) { bd = d; best = [px, pz]; }
        }
      }
      if (best) return best;
    }
    return null;
  }

  function lineClear(ax, az, bx, bz) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.4));
    for (let k = 1; k < n; k++) if (!walkable(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  }

  /** 回傳路徑點 [[x,z], ...]（不含起點）；走不到就回傳 null */
  function findPath(from, to) {
    const s = nearestWalkable(from[0], from[1]);
    const g = nearestWalkable(to[0], to[1]);
    if (!s || !g) return null;
    if (lineClear(s[0], s[1], g[0], g[1])) return [g];
    const [si, sj] = toCell(...s), [gi, gj] = toCell(...g);
    const N = W * H, start = sj * W + si, goal = gj * W + gi;
    const gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = [], push = (f, id) => {
      heap.push([f, id]);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    const h = (i, j) => { const dx = Math.abs(i - gi), dy = Math.abs(j - gj); return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    gs[start] = 0;
    push(h(si, sj), start);
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let found = false;
    while (heap.length) {
      const [, id] = pop();
      if (closed[id]) continue;
      if (id === goal) { found = true; break; }
      closed[id] = 1;
      const i = id % W, j = (id / W) | 0;
      for (const [di, dj, c] of D) {
        const ni = i + di, nj = j + dj;
        if (!ok(ni, nj)) continue;
        if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue; // 不切牆角
        const nid = nj * W + ni, ng = gs[id] + c;
        if (ng < gs[nid]) { gs[nid] = ng; came[nid] = id; push(ng + h(ni, nj), nid); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let id = goal; id !== -1; id = came[id]) cells.push(center(id % W, (id / W) | 0));
    cells.reverse();
    cells[0] = s;
    cells[cells.length - 1] = g;
    // 拉直：能直線走到的就跳過中間點
    const out = [];
    let a = 0;
    while (a < cells.length - 1) {
      let b = cells.length - 1;
      while (b > a + 1 && !lineClear(cells[a][0], cells[a][1], cells[b][0], cells[b][1])) b--;
      out.push(cells[b]);
      a = b;
    }
    return out;
  }

  const inCampus = (x, z, margin = 1) => pointInPoly(x / margin, z / margin, boundary);

  return { walkable, nearestWalkable, findPath, inCampus };
}
