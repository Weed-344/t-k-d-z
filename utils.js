// 通用数学工具与碰撞加速结构
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
};
const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));

// 加权随机：pool = [{ t, w }]
function weightedPick(pool) {
  let total = 0;
  for (const item of pool) total += item.w;
  let r = Math.random() * total;
  for (const item of pool) { r -= item.w; if (r <= 0) return item.t; }
  return pool[pool.length - 1].t;
}

// 圆角矩形路径
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 空间哈希（敌人/子弹数量增大后可启用，v1 默认不使用）
class SpatialHash {
  constructor(cell = 64) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  _key(cx, cy) { return cx + ',' + cy; }
  insert(e) {
    const cs = this.cell;
    const x0 = Math.floor((e.x - e.radius) / cs), x1 = Math.floor((e.x + e.radius) / cs);
    const y0 = Math.floor((e.y - e.radius) / cs), y1 = Math.floor((e.y + e.radius) / cs);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = this._key(cx, cy);
        let arr = this.map.get(k);
        if (!arr) { arr = []; this.map.set(k, arr); }
        arr.push(e);
      }
  }
}
