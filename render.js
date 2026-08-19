// 渲染层：背景网格 / 实体 / 粒子 / 闪电 / 扫描线 / HUD / Boss 血条
// 原则：零 shadowBlur（GPU 合成黑洞），全部用纯几何画法模拟辉光
class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.t = 0;
    // 离屏预烘焙静态背景（网格 + 径向光 + 扫描线），每帧只 drawImage 一次
    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = 1280; this.bgCanvas.height = 720;
    this._bakeBackground(this.bgCanvas.getContext('2d'));
  }

  _bakeBackground(bc) {
    // 网格
    bc.strokeStyle = CONFIG.colors.grid; bc.lineWidth = 1; bc.globalAlpha = 0.55;
    const gap = 40;
    bc.beginPath();
    for (let x = 0; x <= 1280; x += gap) { bc.moveTo(x, 0); bc.lineTo(x, 720); }
    for (let y = 0; y <= 720; y += gap) { bc.moveTo(0, y); bc.lineTo(1280, y); }
    bc.stroke();
    bc.globalAlpha = 1;
    // 径向辉光
    const grd = bc.createRadialGradient(640, 360, 80, 640, 360, 1280 * 0.7);
    grd.addColorStop(0, 'rgba(0,240,255,0.06)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    bc.fillStyle = grd; bc.fillRect(0, 0, 1280, 720);
    // 扫描线
    bc.globalAlpha = 0.04; bc.fillStyle = '#000';
    for (let y = 0; y < 720; y += 3) bc.fillRect(0, y, 1280, 1);
    bc.globalAlpha = 1;
    // 固定背景大字「浩源  浪尖儿社区」——几乎占满屏幕，极低透明度不抢视觉
    bc.save();
    bc.translate(640, 360);
    bc.textAlign = 'center'; bc.textBaseline = 'middle';
    bc.font = 'bold 170px "Rajdhani", "Microsoft YaHei", sans-serif';
    bc.fillStyle = 'rgba(0, 240, 255, 0.045)';
    bc.fillText('浩源  浪尖儿社区', 0, 0);
    bc.restore();
  }

  render(world) {
    const ctx = this.ctx;
    this.t += 0.016;
    // 震屏前铺底色，防止抖动露黑边
    ctx.fillStyle = CONFIG.colors.bg;
    ctx.fillRect(0, 0, world.W, world.H);
    ctx.save();
    if (world.shake > 0) ctx.translate(rand(-world.shake, world.shake), rand(-world.shake, world.shake));

    // 背景：单次 drawImage（含网格+辉光+扫描线）
    ctx.drawImage(this.bgCanvas, 0, 0);

    for (const g of world.gems) this.drawGem(g);
    for (const p of world.pickups) this.drawPickup(p);
    for (const b of world.enemyBullets) this.drawBullet(b);
    for (const e of world.enemies) this.drawEnemy(e);
    if (world.boss) this.drawBoss(world.boss);
    for (const b of world.bullets) this.drawBullet(b);
    this.drawPlayer(world.player);
    this.drawLightnings(world);
    this.drawParticles(world);

    ctx.restore();
    this.drawHUD(world);
    this.drawSignature(world);
    if (world.boss) this.drawBossBar(world.boss);
    if (world.bossWarn) this.drawBossWarning(world);
  }

  // 左下角署名「From ctt」——醒目标识，带辉光描边
  drawSignature(world) {
    const ctx = this.ctx;
    const x = 18, y = world.H - 10;
    ctx.save();
    ctx.font = 'bold 18px "Orbitron", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    // 辉光：粗半透明描边（替代 shadowBlur）
    ctx.strokeStyle = CONFIG.colors.player; ctx.globalAlpha = 0.4; ctx.lineWidth = 5;
    ctx.strokeText('From ctt', x, y);
    // 实色描边
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5;
    ctx.strokeText('From ctt', x, y);
    // 实色填充
    ctx.fillStyle = '#7df9ff';
    ctx.fillText('From ctt', x, y);
    ctx.restore();
  }

  // 通用辉光描边：先画粗半透明，再画细实色，替代 shadowBlur
  _glowStroke(pathFn, color, width) {
    const ctx = this.ctx;
    ctx.strokeStyle = color; ctx.globalAlpha = 0.22; ctx.lineWidth = width + 4;
    pathFn(); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = width;
    pathFn(); ctx.stroke();
  }
  // 通用辉光填充圆：先画大半透明圆，再画实色圆
  _glowCircle(x, y, r, color, glowR) {
    const ctx = this.ctx;
    ctx.fillStyle = color; ctx.globalAlpha = 0.22;
    ctx.beginPath(); ctx.arc(x, y, glowR, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  drawTank(x, y, r, color, aim) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    // 履带辉光：粗半透明描边 + 细实色描边（替代 shadowBlur）
    ctx.strokeStyle = color; ctx.fillStyle = 'rgba(10,20,30,0.9)';
    ctx.globalAlpha = 0.22; ctx.lineWidth = 6;
    roundRect(ctx, -r, -r * 0.85, r * 2, r * 1.7, 5); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 2;
    roundRect(ctx, -r, -r * 0.85, r * 2, r * 1.7, 5); ctx.fill(); ctx.stroke();
    // 炮塔（纯实色，无辉光，省成本）
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0, TAU); ctx.fill();
    // 炮管
    ctx.rotate(aim);
    ctx.fillRect(r * 0.2, -2.5, r * 1.1, 5);
    ctx.restore();
  }

  drawPlayer(p) {
    const ctx = this.ctx;
    if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0) ctx.globalAlpha = 0.4;
    this.drawTank(p.x, p.y, p.radius, CONFIG.colors.player, p.aim);
    ctx.globalAlpha = 1;
    // 护盾光环（辉光描边替代 shadowBlur）
    if (p.shield > 0) {
      ctx.strokeStyle = CONFIG.colors.player;
      ctx.globalAlpha = 0.2; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius + 8, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.radius + 8, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  drawEnemy(e) {
    const ctx = this.ctx;
    this.drawTank(e.x, e.y, e.radius, e.color, e.aim);
    // 小血条
    if (e.hp < e.maxHp) {
      const w = e.radius * 2, hpr = e.hp / e.maxHp;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - w / 2, e.y - e.radius - 12, w, 4);
      ctx.fillStyle = e.color; ctx.fillRect(e.x - w / 2, e.y - e.radius - 12, w * hpr, 4);
    }
    if (e.type === 'bomber') {
      ctx.save(); ctx.strokeStyle = e.color; ctx.globalAlpha = 0.3; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(e.x, e.y, CONFIG.enemy.bomber.explodeRadius, 0, TAU); ctx.stroke(); ctx.restore();
    }
  }

  drawBoss(b) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);
    const col = b.hitFlash > 0 ? '#ffffff' : b.color;
    const tier = b.tier || 0;
    // tier 等级：多边形边数升级（8→10→12→14→16…）+ 卫星光点数量升级
    const polySides = 8 + tier * 2;
    const satelliteN = Math.min(12, 6 + tier * 2);

    // 卫星光点（环绕 Boss，tier 越高越多，旋转方向相反）
    for (let i = 0; i < satelliteN; i++) {
      const a = (i / satelliteN) * TAU - b.t * (0.9 + tier * 0.12);
      const r = b.radius + 22 + tier * 1.5;
      const sx = Math.cos(a) * r, sy = Math.sin(a) * r;
      // 辉光卫星（外层半透明+内层实色）
      ctx.fillStyle = col; ctx.globalAlpha = 0.28;
      ctx.beginPath(); ctx.arc(sx, sy, 5 + tier * 0.4, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(sx, sy, 2.6 + tier * 0.2, 0, TAU); ctx.fill();
    }

    // 旋转光环：tier 越高刺越多
    ctx.rotate(b.t * 0.5);
    ctx.strokeStyle = b.color; ctx.globalAlpha = 0.4; ctx.lineWidth = 2;
    ctx.beginPath();
    const spikes = 6 + tier * 2;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * TAU, r = b.radius + 14 + tier * 1.2;
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + 0.3) * (r + 10 + tier), Math.sin(a + 0.3) * (r + 10 + tier));
    }
    ctx.stroke();
    ctx.rotate(-b.t * 0.5); ctx.globalAlpha = 1;
    // 主体：多边形边数随 tier 升级
    const polyPath = () => {
      ctx.beginPath();
      for (let i = 0; i <= polySides; i++) {
        const a = (i / polySides) * TAU + b.t * 0.2, r = b.radius;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    ctx.fillStyle = 'rgba(10,5,15,0.92)';
    ctx.strokeStyle = col; ctx.globalAlpha = 0.25; ctx.lineWidth = 8 + tier * 0.6;
    polyPath(); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 3;
    polyPath(); ctx.fill(); ctx.stroke();
    // 内层装饰多边形（tier ≥ 2 时显示，小一圈、反方向旋转）
    if (tier >= 2) {
      ctx.save();
      ctx.rotate(-b.t * 0.35);
      const n2 = polySides - 2;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= n2; i++) {
        const a = (i / n2) * TAU, r = b.radius * 0.62;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
    // 核心辉光圆（tier 高时更大）
    this._glowCircle(0, 0, b.radius * (0.38 + tier * 0.02), col, b.radius * (0.62 + tier * 0.03));
    // tier 等级角标（屏幕空间，不随旋转）
    if (tier > 0) {
      ctx.rotate(0); ctx.identity ? '' : ''; // 保持 restore 后不变
    }
    ctx.restore();
    // tier 等级角标：Boss 名旁显示（屏幕空间，贴在 Boss 上方）
    if (tier > 0) {
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.95;
      ctx.font = 'bold 12px "Orbitron", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ TIER ' + tier, b.x, b.y - b.radius - 22);
      ctx.restore();
    }
  }

  drawBullet(b) {
    const ctx = this.ctx;
    const col = b.crit ? '#ffffff' : b.color;
    const tl = b.trailLen;
    // 拖尾：单条线段（一次 stroke，无 shadowBlur）。有效点在数组末尾 tl 个
    if (tl > 1) {
      const start = (4 - tl) * 2;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = b.radius * 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.trail[start], b.trail[start + 1]);
      for (let i = start + 2; i < 8; i += 2) ctx.lineTo(b.trail[i], b.trail[i + 1]);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 辉光：外层半透明圆（替代 shadowBlur，几乎零成本）
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.3;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 1.9, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // 主弹体
    ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, TAU); ctx.fill();
  }

  drawGem(g) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(g.x, g.y); ctx.rotate(g.t * 2);
    ctx.fillStyle = CONFIG.colors.exp;
    // 外层辉光菱形（替代 shadowBlur）
    ctx.globalAlpha = 0.25;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(11, 0); ctx.lineTo(0, 11); ctx.lineTo(-11, 0); ctx.closePath(); ctx.fill();
    // 实色菱形
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawPickup(p) {
    const ctx = this.ctx;
    const info = CONFIG.pickup.types[p.type];
    const bob = Math.sin(p.t * 4) * 3;
    const blink = p.lifetime < 3 && Math.floor(p.lifetime * 6) % 2 === 0 ? 0.3 : 1;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.globalAlpha = blink;
    // 辉光：外层半透明圆（替代 shadowBlur）
    ctx.fillStyle = info.color; ctx.globalAlpha = blink * 0.22;
    ctx.beginPath(); ctx.arc(0, 0, p.radius + 5, 0, TAU); ctx.fill();
    ctx.globalAlpha = blink;
    ctx.strokeStyle = info.color; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(5,6,15,0.8)';
    ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = info.color;
    ctx.font = 'bold 14px Rajdhani, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(info.icon, 0, 1);
    ctx.restore();
  }

  // 粒子批量绘制：按颜色分组，每组只设置一次 fillStyle，全程无 shadowBlur / 无 save-restore
  drawParticles(world) {
    const ctx = this.ctx;
    const parts = world.particles.particles;
    if (!parts.length) return;
    const buckets = new Map();
    for (const p of parts) {
      let arr = buckets.get(p.color);
      if (!arr) { arr = []; buckets.set(p.color, arr); }
      const a = p.life / p.maxLife;
      arr.push(p.x, p.y, p.size * a, a);
    }
    ctx.fillStyle = '#fff';
    for (const [color, arr] of buckets) {
      ctx.fillStyle = color;
      for (let i = 0; i < arr.length; i += 4) {
        ctx.globalAlpha = arr[i + 3];
        ctx.beginPath();
        ctx.arc(arr[i], arr[i + 1], arr[i + 2], 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawLightnings(world) {
    if (!world.lightnings.length) return;
    const ctx = this.ctx;
    // 外层粗半透明（辉光）+ 内层细实色，替代 shadowBlur
    for (const l of world.lightnings) {
      const segs = 4;
      const pts = [[l.x1, l.y1]];
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        pts.push([lerp(l.x1, l.x2, t) + rand(-8, 8), lerp(l.y1, l.y2, t) + rand(-8, 8)]);
      }
      pts.push([l.x2, l.y2]);
      ctx.strokeStyle = '#7df9ff';
      // 外层辉光
      ctx.globalAlpha = (l.life / 0.15) * 0.3; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      // 内层实色
      ctx.globalAlpha = l.life / 0.15; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ───── HUD ─────
  drawHUD(world) {
    const ctx = this.ctx, p = world.player, W = world.W;
    ctx.save();
    ctx.font = 'bold 16px Rajdhani, sans-serif'; ctx.textBaseline = 'middle';

    // 左上：HP 条 + 经验条 + 等级
    const x = 20, y = 20, bw = 240, bh = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(ctx, x, y, bw, bh, 4); ctx.fill();
    ctx.fillStyle = CONFIG.colors.danger;
    roundRect(ctx, x, y, bw * (p.hp / p.maxHp), bh, 4); ctx.fill();
    ctx.strokeStyle = CONFIG.colors.danger; ctx.lineWidth = 1; roundRect(ctx, x, y, bw, bh, 4); ctx.stroke();
    ctx.fillStyle = CONFIG.colors.hud; ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.ceil(p.hp)}/${p.maxHp}`, x + 6, y + bh / 2);
    const ey = y + 22;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(ctx, x, ey, bw, 8, 3); ctx.fill();
    ctx.fillStyle = CONFIG.colors.player;
    roundRect(ctx, x, ey, bw * (p.exp / p.expToNext), 8, 3); ctx.fill();
    ctx.fillStyle = CONFIG.colors.player; ctx.font = 'bold 18px Orbitron, sans-serif';
    ctx.fillText(`LV ${p.level}`, x, ey + 22);
    ctx.fillStyle = CONFIG.colors.pickup; ctx.font = 'bold 14px Rajdhani, sans-serif';
    ctx.fillText(`◆ ${p.coins}`, x + 70, ey + 22);

    // 右上：时间 / 击杀 / 敌人上限指示灯
    const rx = W - 20; ctx.textAlign = 'right';
    ctx.fillStyle = CONFIG.colors.hud; ctx.font = 'bold 20px Orbitron, sans-serif';
    ctx.fillText(fmtTime(world.time), rx, 28);
    ctx.font = 'bold 15px Rajdhani, sans-serif';
    ctx.fillText(`击杀 ${world.kills}   分数 ${world.score}`, rx, 52);
    const cap = world.spawner.maxConcurrent;
    for (let i = 0; i < CONFIG.spawner.cap; i++) {
      const lx = rx - (CONFIG.spawner.cap - i) * 16 + 8, ly = 74;
      ctx.beginPath(); ctx.arc(lx, ly, 5, 0, TAU);
      ctx.fillStyle = i < cap ? CONFIG.colors.enemy : 'rgba(255,45,85,0.2)';
      ctx.fill();
    }

    // 底部：buff 计时 + 炸弹
    ctx.textAlign = 'left';
    let bx = 20, by = world.H - 32;
    ctx.font = 'bold 14px Rajdhani, sans-serif';
    for (const k in p.buffTimers) {
      ctx.fillStyle = buffColor(k);
      roundRect(ctx, bx, by, 90, 22, 4); ctx.fill();
      ctx.fillStyle = '#05060f';
      ctx.fillText(`${buffLabel(k)} ${Math.ceil(p.buffTimers[k])}s`, bx + 6, by + 11);
      bx += 98;
    }
    ctx.fillStyle = CONFIG.colors.boss;
    roundRect(ctx, world.W - 110, by, 90, 22, 4); ctx.fill();
    ctx.fillStyle = '#05060f'; ctx.textAlign = 'center';
    ctx.fillText(`✸ 炸弹 ${p.bombs}  [Q]`, world.W - 65, by + 11);
    ctx.restore();
  }

  drawBossBar(b) {
    const ctx = this.ctx, W = worldRef.W;
    const w = 600, h = 16, x = (W - w) / 2, y = 24;
    const tier = b.tier || 0;
    ctx.save();
    ctx.font = 'bold 16px "Orbitron", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = b.color;
    const stage = b.fleeing ? '逃跑中' : b.entering ? '登场' : '阶段 ' + b.phase;
    const tierStr = tier > 0 ? `  [★${tier}]` : '';
    ctx.fillText(`⚠ ${b.name}${tierStr}  —  ${stage}`, W / 2, y - 10);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; roundRect(ctx, x, y, w, h, 4); ctx.fill();
    ctx.fillStyle = b.color;
    roundRect(ctx, x, y, w * (b.hp / b.maxHp), h, 4); ctx.fill();
    ctx.strokeStyle = b.color; ctx.lineWidth = 1.5; roundRect(ctx, x, y, w, h, 4); ctx.stroke();
    ctx.restore();
    // 台词气泡：出场（青色，Boss正上方） vs 逃跑（粉色，屏幕中央）
    if (b.quote && b.quoteTimer > 0) {
      const a = Math.min(1, b.quoteTimer / 0.4);
      const isEntry = !b.fleeing && b.entryQuoteTimer > 0 && b.quote === b.entryQuote;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const fontSize = isEntry ? 22 : 24;
      ctx.font = `bold ${fontSize}px "Rajdhani", "Microsoft YaHei", sans-serif`;
      ctx.save();
      const text = b.quote;
      ctx.font = `bold ${fontSize}px "Rajdhani", "Microsoft YaHei", sans-serif`;
      const tw = Math.max(520, ctx.measureText(text).width + 80);
      const th = isEntry ? 54 : 62;
      let bx, by;
      if (isEntry) {
        // 出场台词：贴在 Boss 上方
        bx = (W - tw) / 2;
        by = b.y - b.radius - th - 34;
        by = Math.max(90, by);
      } else {
        // 逃跑台词：屏幕中央
        bx = (W - tw) / 2;
        by = worldRef.H / 2 - th / 2 - 40;
      }
      // 气泡背景
      ctx.fillStyle = 'rgba(5,6,15,0.88)';
      roundRect(ctx, bx, by, tw, th, 10); ctx.fill();
      // 出场用青色边框+字，逃跑用粉色边框+字
      const borderColor = isEntry ? CONFIG.colors.player : CONFIG.colors.boss;
      const textColor = isEntry ? '#7df9ff' : '#ff8fb0';
      ctx.strokeStyle = borderColor; ctx.lineWidth = 2;
      roundRect(ctx, bx, by, tw, th, 10); ctx.stroke();
      // 角色提示前缀
      ctx.fillStyle = textColor;
      const prefix = isEntry ? 'BOSS：' : 'BOSS（逃跑）：';
      ctx.font = `bold ${fontSize - 4}px "Rajdhani", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = textColor;
      ctx.globalAlpha = a * 0.85;
      ctx.fillText(prefix + text, W / 2, by + th / 2 + 1);
      ctx.restore();
      ctx.restore();
    }
  }

  drawBossWarning(world) {
    const ctx = this.ctx, W = world.W, H = world.H;
    const blink = Math.floor(world.bossWarn * 6) % 2 === 0;
    ctx.save();
    ctx.globalAlpha = blink ? 0.85 : 0.2;
    ctx.fillStyle = CONFIG.colors.danger;
    ctx.fillRect(0, H / 2 - 50, W, 100);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 56px Orbitron, sans-serif';
    ctx.fillText('⚠ WARNING ⚠', W / 2, H / 2);
    ctx.font = 'bold 22px Rajdhani, sans-serif';
    ctx.fillText('BOSS 即将出现', W / 2, H / 2 + 38);
    ctx.restore();
  }
}

// 渲染器需要 world 引用（用于 Boss 血条定位），由 main 注入
let worldRef = { W: 1280 };
function setWorldRef(w) { worldRef = w; }

// ───── HUD 小工具 ─────
function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
function buffLabel(k) {
  return { rapidfire: '急速', speed: '加速', magnet: '磁铁' }[k] || k;
}
function buffColor(k) {
  return { rapidfire: '#ff9500', speed: '#ffd60a', magnet: '#30ff8a' }[k] || '#fff';
}
