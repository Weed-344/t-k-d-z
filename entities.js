// 实体定义：玩家 / 敌人 / Boss / 子弹 / 道具 / 经验宝石 / 粒子

let _id = 1;

// 实体基类
class Entity {
  constructor(x, y, radius) {
    this.id = _id++;
    this.x = x; this.y = y;
    this.radius = radius;
    this.vx = 0; this.vy = 0;
    this.alive = true;
  }
}

// ───────── 玩家 ─────────
class Player extends Entity {
  constructor(x, y) {
    super(x, y, CONFIG.player.radius);
    const c = CONFIG.player;
    this.maxHp = c.hp; this.hp = c.hp;
    this.speed = c.speed;
    this.fireRate = c.fireRate; this.damage = c.damage;
    this.bulletSpeed = c.bulletSpeed; this.bulletRadius = c.bulletRadius;
    this.bulletPierce = 0; this.bulletBounce = 0;
    this.multishot = 1; this.critChance = 0; this.lifesteal = 0;
    this.chainLightning = 0; this.autoShield = 0; this.autoShieldTimer = 10;
    this.exp = 0; this.level = 1;
    this.expToNext = CONFIG.player.baseExp + this.level * 4;
    this.aim = 0; this.moving = false;
    this.invuln = 0; this.shield = 0;
    this.fireCooldown = 0;
    this.bombs = 1; this.coins = 0;
    this.buffs = {}; this.buffTimers = {};
  }

  update(dt, world) {
    const k = world.input.keys;
    let mx = 0, my = 0;
    // 键盘移动
    if (k.has('w') || k.has('arrowup')) my -= 1;
    if (k.has('s') || k.has('arrowdown')) my += 1;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    // 触屏左摇杆移动（叠加到键盘向量上，键盘优先）
    if (mx === 0 && my === 0 && world.input.touch) {
      mx = world.input.moveVec.x; my = world.input.moveVec.y;
    }
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; }
    this.moving = len > 0.1;
    const sp = this.speed * (this.buffs.speed ? 1.5 : 1);
    this.x = clamp(this.x + mx * sp * dt, this.radius, world.W - this.radius);
    this.y = clamp(this.y + my * sp * dt, this.radius, world.H - this.radius);

    // 瞄准：触屏右摇杆激活时朝摇杆方向射击，否则朝鼠标
    if (world.input.touch && world.input.aimActive) {
      const av = world.input.aimVec;
      if (av.x !== 0 || av.y !== 0) this.aim = Math.atan2(av.y, av.x);
    } else {
      this.aim = Math.atan2(world.input.mouseY - this.y, world.input.mouseX - this.x);
    }

    // 自动开火
    this.fireCooldown -= dt;
    const rate = this.fireRate * (this.buffs.rapidfire ? 2 : 1);
    if (this.fireCooldown <= 0) { this.fire(world); this.fireCooldown = 1 / rate; }

    // 引擎尾焰
    if (this.moving && Math.random() < 0.5)
      world.particles.trail(this.x - mx * this.radius, this.y - my * this.radius, CONFIG.colors.player);

    // buff 计时
    for (const key in this.buffTimers) {
      this.buffTimers[key] -= dt;
      if (this.buffTimers[key] <= 0) { delete this.buffTimers[key]; delete this.buffs[key]; }
    }

    if (this.invuln > 0) this.invuln -= dt;
    if (this.autoShield > 0) {
      this.autoShieldTimer -= dt;
      if (this.autoShieldTimer <= 0) { this.shield += 1; this.autoShieldTimer = 10; }
    }
  }

  fire(world) {
    const n = this.multishot;
    const spread = 0.16 * (n - 1);
    for (let i = 0; i < n; i++) {
      const a = this.aim + (n > 1 ? (i / (n - 1) - 0.5) * spread * 2 : 0);
      const crit = Math.random() < this.critChance;
      const dmg = this.damage * (crit ? 2 : 1);
      const bx = this.x + Math.cos(this.aim) * this.radius;
      const by = this.y + Math.sin(this.aim) * this.radius;
      world.bullets.push(new Bullet(bx, by, Math.cos(a) * this.bulletSpeed, Math.sin(a) * this.bulletSpeed, {
        owner: 'player', damage: dmg, pierce: this.bulletPierce, bounce: this.bulletBounce,
        radius: this.bulletRadius, crit, color: CONFIG.colors.playerBullet,
      }));
    }
    world.audio.play('shoot');
  }

  takeDamage(amount, world) {
    if (this.invuln > 0) return;
    if (this.shield > 0) { this.shield -= 1; this.invuln = 0.5; world.audio.play('shield'); return; }
    this.hp -= amount;
    this.invuln = 0.4;
    world.shake = Math.max(world.shake, 6);
    world.audio.play('hurt');
    if (this.hp <= 0) { this.hp = 0; this.alive = false; }
  }

  heal(amount) { this.hp = Math.min(this.maxHp, this.hp + amount); }

  addExp(amount, world) {
    this.exp += amount;
    while (this.exp >= this.expToNext) {
      this.exp -= this.expToNext;
      this.level += 1;
      this.expToNext = CONFIG.player.baseExp + this.level * 4;
      world.pendingLevelUps += 1;
      world.audio.play('levelup');
    }
  }
}

// ───────── 敌人 ─────────
class Enemy extends Entity {
  constructor(x, y, type, scale) {
    const c = CONFIG.enemy[type];
    super(x, y, c.radius);
    this.type = type;
    this.isBoss = false;
    this.maxHp = c.hp * scale; this.hp = this.maxHp;
    this.speed = c.speed * (1 + (scale - 1) * 0.3);
    this.damage = c.damage * scale;
    this.color = c.color;
    this.expValue = c.exp; this.scoreValue = c.score;
    this.fireCooldown = rand(1, 2.5);
    this.t = 0; this.aim = 0;
  }

  update(dt, world) {
    this.t += dt;
    const p = world.player;
    const dx = p.x - this.x, dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const c = CONFIG.enemy[this.type];

    if (this.type === 'shooter') {
      // 保持距离 300
      const desired = 300;
      let move = 0;
      if (d > desired + 30) move = 1; else if (d < desired - 30) move = -1;
      this.x += nx * this.speed * move * dt;
      this.y += ny * this.speed * move * dt;
      this.fireCooldown -= dt;
      if (this.fireCooldown <= 0 && d < 560) {
        world.enemyBullets.push(new Bullet(this.x, this.y, nx * c.bulletSpeed, ny * c.bulletSpeed,
          { owner: 'enemy', damage: this.damage, radius: 5, color: '#ff9500' }));
        this.fireCooldown = 1 / c.fireRate;
      }
    } else if (this.type === 'scout') {
      // 突进节奏
      const burst = Math.sin(this.t * 3) > 0 ? 1.7 : 0.25;
      this.x += nx * this.speed * burst * dt;
      this.y += ny * this.speed * burst * dt;
    } else if (this.type === 'bomber') {
      this.x += nx * this.speed * dt;
      this.y += ny * this.speed * dt;
      if (d < c.explodeRadius) {
        this.alive = false;
        world.particles.explosion(this.x, this.y, this.color, 32);
        world.shake = Math.max(world.shake, 9);
        world.audio.play('explosion');
        if (p.invuln <= 0 && d < c.explodeRadius + p.radius) p.takeDamage(this.damage, world);
      }
    } else {
      // chaser / heavy 追击
      this.x += nx * this.speed * dt;
      this.y += ny * this.speed * dt;
    }

    this.x = clamp(this.x, this.radius, world.W - this.radius);
    this.y = clamp(this.y, this.radius, world.H - this.radius);
    this.aim = Math.atan2(dy, dx);
  }

  takeDamage(amount, world, fromBullet) {
    this.hp -= amount;
    if (fromBullet && world.player.lifesteal > 0) world.player.heal(amount * world.player.lifesteal);
    world.particles.hit(this.x, this.y, this.color);
    if (this.hp <= 0) { this.alive = false; this.die(world); }
  }

  die(world) {
    world.particles.explosion(this.x, this.y, this.color, 18);
    world.shake = Math.max(world.shake, 4);
    world.kills += 1;
    world.score += this.scoreValue;
    world.gems.push(new ExpGem(this.x, this.y, this.expValue));
    const rate = this.type === 'heavy' ? CONFIG.pickup.dropChanceHeavy : CONFIG.pickup.dropChanceNormal;
    if (Math.random() < rate) {
      const types = Object.keys(CONFIG.pickup.types);
      world.pickups.push(new Pickup(this.x, this.y, types[randInt(0, types.length - 1)]));
    }
    world.audio.play('explosion');
  }
}

// ───────── Boss ─────────
class Boss extends Entity {
  // tier: 全局逃跑成功次数，越高 Boss 越强 / 攻击越多 / 外观越炫
  constructor(x, y, typeIndex, scale, tier) {
    const c = CONFIG.boss.types[typeIndex % CONFIG.boss.types.length];
    const up = CONFIG.boss.upgrade;
    tier = tier || 0;
    // 按 tier 升级数值
    const upgradedRadius = c.radius + up.radiusAdd * tier;
    super(x, y, upgradedRadius);
    this.name = c.name; this.isBoss = true;
    this.tier = tier;
    this.maxHp = c.hp * scale * Math.pow(up.hpMul, tier);
    this.hp = this.maxHp;
    this.speed = c.speed + up.speedAdd * tier;
    this.damage = c.damage * Math.pow(up.damageMul, tier);
    // 外观颜色：按 tier 阶梯色
    const colors = CONFIG.boss.tierColors;
    this.color = colors[Math.min(tier, colors.length - 1)];
    this.expValue = c.exp * (1 + tier * 0.5);
    this.scoreValue = c.score * (1 + tier * 0.6);
    this.typeIndex = typeIndex;
    this.phase = 1; this.attackTimer = 2; this.t = 0;
    this.entering = true; this.aim = Math.PI / 2;
    this.hitFlash = 0;
    // 可用攻击模式（tier 越高，攻击模式越多，且混出更频繁）
    this.attackPool = ['fan'];
    if (tier >= 1 || c.name !== '钢铁巨核') this.attackPool.push('ring');
    if (tier >= 1) this.attackPool.push('spiral');
    if (tier >= 2) this.attackPool.push('aimedBurst');
    if (tier >= 3) this.attackPool.push('doubleRing');
    if (tier >= 4) this.attackPool.push('laserCross');
    // 召唤小怪频率（tier 提升时更频繁）
    this.summonTimer = 6 + tier;
    // 逃跑状态
    this.fleeing = false; this.fleeTimer = 0;
    this.quote = ''; this.quoteTimer = 0;
    // 出场台词（进场完毕时显示）
    this.entryQuote = CONFIG.boss.entryQuotes[randInt(0, CONFIG.boss.entryQuotes.length - 1)];
    this.entryQuoteTimer = 0;
    // 逃跑成功标记（用于世界计数，避免重复计数）
    this.fleeCounted = false;
  }

  update(dt, world) {
    this.t += dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.quoteTimer > 0) this.quoteTimer -= dt;
    if (this.entryQuoteTimer > 0) this.entryQuoteTimer -= dt;

    // ── 逃跑状态：喊完台词向上飞出屏幕，飞走后把全局 fleeCount+1 ──
    if (this.fleeing) {
      if (this.fleeTimer > 0) {
        this.fleeTimer -= dt;
        this.x += Math.sin(this.t * 40) * 2;
        if (this.fleeTimer <= 0) this.quote = '';
      } else {
        this.y -= 520 * dt;
        if (this.y < -this.radius - 40) {
          this.alive = false;
          if (!this.fleeCounted) {
            world.bossFleeCount += 1;
            this.fleeCounted = true;
          }
          this.die(world);
        }
      }
      return;
    }
    // ── hp < fleeHpRatio(5%) 触发逃跑（随机台词） ──
    if (!this.fleeing && this.hp / this.maxHp < CONFIG.boss.fleeHpRatio && this.hp > 0) {
      this.fleeing = true;
      this.fleeTimer = 1.8;
      this.quote = CONFIG.boss.fleeQuotes[randInt(0, CONFIG.boss.fleeQuotes.length - 1)];
      this.quoteTimer = 3.5;
      world.shake = Math.max(world.shake, 14);
      world.audio.play('bosswarn');
      return;
    }
    // ── 进场阶段 ──
    if (this.entering) {
      this.y += 90 * dt;
      if (this.y >= 130) {
        this.y = 130; this.entering = false;
        // 进场完毕，显示出场台词
        this.quote = this.entryQuote;
        this.quoteTimer = 3.0;
        this.entryQuoteTimer = 3.0;
      }
      return;
    }
    const pct = this.hp / this.maxHp;
    this.phase = pct > 0.66 ? 1 : pct > 0.33 ? 2 : 3;
    this.x += Math.sin(this.t * 0.8) * this.speed * dt;
    this.x = clamp(this.x, this.radius, world.W - this.radius);
    this.aim = Math.atan2(world.player.y - this.y, world.player.x - this.x);

    // 召唤小怪（tier 高时更频繁 + 更多）
    this.summonTimer -= dt;
    if (this.summonTimer <= 0 && this.phase >= 2) {
      const aliveEnemies = world.enemies.filter(e => !e.isBoss).length;
      const maxMinions = 1 + Math.floor(this.tier / 2);
      if (aliveEnemies < 2 + maxMinions) {
        const toSummon = 1 + Math.floor(this.tier / 3);
        const kinds = ['chaser', 'shooter', 'heavy'];
        for (let i = 0; i < toSummon; i++) {
          const kind = kinds[randInt(0, Math.min(2, kinds.length - 1 + Math.floor(this.tier / 2)))];
          world.enemies.push(new Enemy(this.x + rand(-50, 50), this.y + 40 + rand(-10, 10), kind, world.spawner.difficultyScale));
        }
      }
      this.summonTimer = Math.max(3.2, 7 - this.tier * 0.4);
    }

    // 攻击：间隔随 phase 和 tier 缩短
    this.attackTimer -= dt;
    if (this.attackTimer <= 0) {
      this.attack(world);
      const base = this.phase === 3 ? 1.0 : this.phase === 2 ? 1.5 : 1.9;
      this.attackTimer = Math.max(0.55, base - this.tier * 0.08);
    }
  }

  attack(world) {
    const p = world.player;
    const baseA = Math.atan2(p.y - this.y, p.x - this.x);
    const eb = world.enemyBullets;
    const pool = this.attackPool;
    // 阶段3 时每次攻击随机抽 1-2 种混合出招，tier 高抽 2 种概率更高
    const combo = this.phase === 3 && (this.tier >= 1 || Math.random() < 0.3 + this.tier * 0.1) ? 2 : 1;
    const used = new Set();
    for (let c = 0; c < combo; c++) {
      let idx;
      // 阶段1只用第一种（基础扇形），否则随机
      if (this.phase === 1 && this.tier === 0 && c === 0) idx = 0;
      else {
        let tries = 0;
        do { idx = randInt(0, pool.length - 1); tries++; } while (used.has(idx) && tries < 6);
      }
      used.add(idx);
      const mode = pool[idx];
      const dmgMul = this.phase === 3 ? 0.55 : this.phase === 2 ? 0.45 : 0.5;
      switch (mode) {
        case 'fan': {
          const n = 5 + Math.floor(this.tier / 2);
          const spread = 0.22;
          for (let i = -(n - 1) / 2; i <= (n - 1) / 2; i++) {
            const a = baseA + i * spread;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 230, Math.sin(a) * 230,
              { owner: 'enemy', damage: this.damage * dmgMul, radius: 6, color: this.color }));
          }
          break;
        }
        case 'ring': {
          const n = 12 + this.tier * 2;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + this.t;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 205, Math.sin(a) * 205,
              { owner: 'enemy', damage: this.damage * 0.4, radius: 6, color: this.color }));
          }
          break;
        }
        case 'spiral': {
          const arms = 6 + Math.floor(this.tier / 1.5);
          for (let i = 0; i < arms; i++) {
            const a = this.t * 4 + (i / arms) * TAU;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 245, Math.sin(a) * 245,
              { owner: 'enemy', damage: this.damage * 0.4, radius: 6, color: this.color }));
          }
          if (Math.random() < 0.4 + this.tier * 0.05) {
            eb.push(new Bullet(this.x, this.y, Math.cos(baseA) * 320, Math.sin(baseA) * 320,
              { owner: 'enemy', damage: this.damage * 0.6, radius: 11, color: '#ffffff' }));
          }
          break;
        }
        case 'aimedBurst': {
          // 瞄准玩家三连发 + 左右发散
          for (let i = -1; i <= 1; i++) {
            const a = baseA + i * 0.14;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 290, Math.sin(a) * 290,
              { owner: 'enemy', damage: this.damage * 0.55, radius: 7, color: '#ffffff' }));
          }
          break;
        }
        case 'doubleRing': {
          // 双环：内圈 16 慢弹 + 外圈 24 快弹（相位相反）
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * TAU + this.t * 0.5;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 150, Math.sin(a) * 150,
              { owner: 'enemy', damage: this.damage * 0.4, radius: 5, color: this.color }));
          }
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * TAU - this.t * 0.7;
            eb.push(new Bullet(this.x, this.y, Math.cos(a) * 260, Math.sin(a) * 260,
              { owner: 'enemy', damage: this.damage * 0.35, radius: 6, color: this.color }));
          }
          break;
        }
        case 'laserCross': {
          // 十字激光：4 条高密度方向弹，从 Boss 向四面射出
          const ns = ['-1,0', '1,0', '0,-1', '0,1'];
          for (let i = 0; i < 4; i++) {
            const [dx, dy] = ns[i].split(',').map(Number);
            for (let j = 0; j < 8; j++) {
              eb.push(new Bullet(this.x + dx * j * 8, this.y + dy * j * 8,
                dx * 360, dy * 360,
                { owner: 'enemy', damage: this.damage * 0.45, radius: 5, color: '#ffffff' }));
            }
          }
          break;
        }
      }
    }
    world.audio.play('bossshoot');
  }

  takeDamage(amount, world) {
    if (this.fleeing) return;
    this.hp -= amount;
    this.hitFlash = 0.08;
    if (this.hp <= 0) { this.alive = false; this.die(world); }
  }

  die(world) {
    world.particles.explosion(this.x, this.y, this.color, 45);
    world.shake = Math.max(world.shake, 22);
    world.kills += 1; world.score += this.scoreValue;
    for (let i = 0; i < 8; i++)
      world.gems.push(new ExpGem(this.x + rand(-30, 30), this.y + rand(-30, 30), this.expValue / 8));
    world.pickups.push(new Pickup(this.x, this.y, 'heart'));
    world.pickups.push(new Pickup(this.x + 30, this.y, 'bomb'));
    // 逃跑过的 Boss 额外掉金币 + 小护盾
    if (this.tier > 0) {
      world.pickups.push(new Pickup(this.x - 30, this.y, 'coin'));
      if (this.tier >= 2) world.pickups.push(new Pickup(this.x, this.y + 30, 'shield'));
    }
    world.enemyBullets.length = 0; // 屏幕净化
    world.boss = null;
    world.spawner.bossActive = false;
    world.bossDefeated = true;
    world.audio.play('explosion');
  }
}

// ───────── 子弹 ─────────
class Bullet extends Entity {
  constructor(x, y, vx, vy, opts) {
    super(x, y, opts.radius || 4);
    this.vx = vx; this.vy = vy;
    this.damage = opts.damage;
    this.owner = opts.owner;
    this.pierce = opts.pierce || 0;
    this.bounce = opts.bounce || 0;
    this.color = opts.color || '#fff';
    this.crit = opts.crit || false;
    this.lifetime = 2.6;
    this.hitSet = new Set();
    // 拖尾：固定数字数组 [x0,y0,...]，初始化为出生位置，避免前几帧从(0,0)拉出假拖尾
    this.trail = [x, y, x, y, x, y, x, y];
    this.trailLen = 0;
  }

  update(dt, world) {
    // 滑动窗口拖尾（固定数组，无 push/shift，无对象创建）
    const tr = this.trail;
    tr[0] = tr[2]; tr[1] = tr[3]; tr[2] = tr[4]; tr[3] = tr[5]; tr[4] = tr[6]; tr[5] = tr[7];
    tr[6] = this.x; tr[7] = this.y;
    if (this.trailLen < 4) this.trailLen++;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.lifetime -= dt;
    if (this.lifetime <= 0) { this.alive = false; return; }
    if (this.bounce > 0) {
      if (this.x < this.radius || this.x > world.W - this.radius) { this.vx *= -1; this.bounce--; }
      if (this.y < this.radius || this.y > world.H - this.radius) { this.vy *= -1; this.bounce--; }
      this.x = clamp(this.x, this.radius, world.W - this.radius);
      this.y = clamp(this.y, this.radius, world.H - this.radius);
    } else if (this.x < -20 || this.x > world.W + 20 || this.y < -20 || this.y > world.H + 20) {
      this.alive = false;
    }
  }
}

// ───────── 道具 ─────────
class Pickup extends Entity {
  constructor(x, y, type) {
    super(x, y, CONFIG.pickup.radius);
    this.type = type;
    this.t = 0;
    this.lifetime = CONFIG.pickup.lifetime;
  }
  update(dt) {
    this.t += dt;
    this.lifetime -= dt;
    if (this.lifetime <= 0) this.alive = false;
  }
  apply(player, world) {
    const t = this.type;
    if (t === 'heart') player.heal(player.maxHp * 0.3);
    else if (t === 'shield') player.shield += 1;
    else if (t === 'rapidfire') { player.buffs.rapidfire = true; player.buffTimers.rapidfire = 10; }
    else if (t === 'speed') { player.buffs.speed = true; player.buffTimers.speed = 10; }
    else if (t === 'magnet') { player.buffs.magnet = true; player.buffTimers.magnet = 12; }
    else if (t === 'bomb') player.bombs += 1;
    else if (t === 'coin') { player.coins += 5; world.score += 50; }
    world.audio.play('pickup');
  }
}

// ───────── 经验宝石 ─────────
class ExpGem extends Entity {
  constructor(x, y, value) {
    super(x, y, 6);
    this.value = value;
    this.t = 0;
    this.vx = rand(-40, 40); this.vy = rand(-40, 40);
  }
  update(dt, world) {
    this.t += dt;
    this.vx *= 0.9; this.vy *= 0.9;
    const p = world.player;
    const magnetR = p.buffs.magnet ? 260 : 75;
    const dx = p.x - this.x, dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < magnetR) {
      const pull = 420 * (1 - d / magnetR) + 120;
      this.x += (dx / d) * pull * dt;
      this.y += (dy / d) * pull * dt;
    } else {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }
    if (d < p.radius + this.radius) {
      this.alive = false;
      p.addExp(this.value, world);
    }
  }
}

// ───────── 粒子 ─────────
class Particle {
  constructor(x, y, vx, vy, life, color, size) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.life = life; this.maxLife = life; this.color = color; this.size = size;
    this.alive = true;
  }
  update(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.vx *= 0.94; this.vy *= 0.94;
    this.life -= dt;
    if (this.life <= 0) this.alive = false;
  }
}
