// 主程序：世界状态 / 游戏循环 / 输入 / 碰撞 / 状态机 / Boss 触发

// ───── 世界 ─────
function createWorld() {
  const W = CONFIG.world.width, H = CONFIG.world.height;
  const world = {
    W, H,
    state: 'MENU',
    player: new Player(W / 2, H / 2),
    enemies: [], bullets: [], enemyBullets: [],
    pickups: [], gems: [], lightnings: [],
    particles: makeParticles(),
    spawner: new Spawner(),
    audio: new AudioSystem(),
    boss: null,
    bossWarn: 0,
    bossDefeated: false,
    bossFleeCount: 0,   // 全局 Boss 成功逃跑次数（每逃一次下次 Boss 增强）
    time: 0, kills: 0, score: 0, shake: 0,
    pendingLevelUps: 0,
    spawnBoss(index) {
      this.boss = new Boss(this.W / 2, -80, index, 1 + this.spawner.bossIndex * 0.2, this.bossFleeCount);
      this.bossWarn = 2.2;
      this.audio.play('bosswarn');
      this.shake = Math.max(this.shake, 12);
    },
  };
  setWorldRef(world);
  return world;
}

function makeParticles() {
  const CAP = 260;
  return {
    particles: [],
    add(p) {
      this.particles.push(p);
      // 超出上限丢弃最旧的，防止无限堆积导致渲染卡顿
      if (this.particles.length > CAP) this.particles.splice(0, this.particles.length - CAP);
    },
    hit(x, y, color) {
      for (let i = 0; i < 6; i++) {
        const a = rand(0, TAU), s = rand(40, 150);
        this.add(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.2, 0.4), color, rand(1.5, 3)));
      }
    },
    explosion(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), s = rand(60, 270);
        this.add(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.3, 0.85), color, rand(2, 5)));
      }
    },
    trail(x, y, color) { this.add(new Particle(x, y, rand(-12, 12), rand(-12, 12), 0.3, color, rand(1, 2.2))); },
    update(dt) {
      for (const p of this.particles) p.update(dt);
      this.particles = this.particles.filter(p => p.alive);
    },
  };
}

// ───── 输入（键盘 + 鼠标 + 触屏双摇杆）─────
class Input {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseX = world.W / 2;
    this.mouseY = world.H / 2;
    // 摇杆向量（-1..1）；左摇杆=移动，右摇杆=射击方向（右摇杆有输入时覆盖鼠标瞄准）
    this.moveVec = { x: 0, y: 0 };     // 触屏左摇杆
    this.aimVec = { x: 0, y: 0 };      // 触屏右摇杆
    this.aimActive = false;            // 右摇杆是否激活（激活时玩家朝它射击）
    this.touch = false;                // 是否触屏设备
    this._joysticks = {};

    canvas.addEventListener('mousemove', e => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = (e.clientX - r.left) * (world.W / r.width);
      this.mouseY = (e.clientY - r.top) * (world.H / r.height);
    });

    this._setupTouch(world);
  }

  _setupTouch(world) {
    const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    if (!isTouch) return;
    this.touch = true;
    const jl = document.getElementById('joystick-left');
    const jr = document.getElementById('joystick-right');
    this._joysticks = {
      left:  { el: jl, base: jl.querySelector('.joystick-base'), stick: jl.querySelector('.joystick-stick') },
      right: { el: jr, base: jr.querySelector('.joystick-base'), stick: jr.querySelector('.joystick-stick') },
    };

    // 全屏触摸分发：左半屏控制左摇杆（移动），右半屏控制右摇杆（射击）
    const wrap = document.getElementById('game-wrap');
    const halfW = () => window.innerWidth / 2;

    const activeTouches = {}; // touchId -> 'left' | 'right'
    wrap.addEventListener('touchstart', e => {
      // 仅 PLAYING 状态响应摇杆
      if (window.__game.world.state !== 'PLAYING') return;
      for (const t of e.changedTouches) {
        const side = t.clientX < halfW() ? 'left' : 'right';
        if (activeTouches[t.identifier]) continue;
        activeTouches[t.identifier] = side;
        this._joystickStart(side, t.clientX, t.clientY);
      }
      e.preventDefault();
    }, { passive: false });

    wrap.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        const side = activeTouches[t.identifier];
        if (side) this._joystickMove(side, t.clientX, t.clientY);
      }
      e.preventDefault();
    }, { passive: false });

    const endHandler = e => {
      for (const t of e.changedTouches) {
        const side = activeTouches[t.identifier];
        if (side) { this._joystickEnd(side); delete activeTouches[t.identifier]; }
      }
      e.preventDefault();
    };
    wrap.addEventListener('touchend', endHandler, { passive: false });
    wrap.addEventListener('touchcancel', endHandler, { passive: false });
  }

  _joystickStart(side, cx, cy) {
    const j = this._joysticks[side];
    // 摇杆基座跟随手指按下位置（浮动摇杆）
    j.el.style.left = (cx - 65) + 'px';
    j.el.style.top = (cy - 65) + 'px';
    j.el.style.bottom = 'auto';
    j.el.style.right = 'auto';
    j.cx = cx; j.cy = cy;
    j.stick.style.transform = 'translate(0,0)';
  }

  _joystickMove(side, cx, cy) {
    const j = this._joysticks[side];
    if (j.cx === undefined) return;
    let dx = cx - j.cx, dy = cy - j.cy;
    const max = 52;
    const d = Math.hypot(dx, dy);
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    j.stick.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / max, ny = dy / max;
    if (side === 'left') { this.moveVec.x = nx; this.moveVec.y = ny; }
    else { this.aimVec.x = nx; this.aimVec.y = ny; this.aimActive = (nx !== 0 || ny !== 0); }
  }

  _joystickEnd(side) {
    const j = this._joysticks[side];
    j.stick.style.transform = 'translate(0,0)';
    j.cx = undefined;
    if (side === 'left') { this.moveVec.x = 0; this.moveVec.y = 0; }
    else { this.aimVec.x = 0; this.aimVec.y = 0; this.aimActive = false; }
  }
}

// ───── 主类 ─────
class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.world = createWorld();
    this.input = new Input(this.canvas, this.world);
    this.world.input = this.input;
    this.renderer = new Renderer(this.ctx);
    this.ui = new UI();
    this.best = Number(localStorage.getItem('tank_best') || 0);
    this.bindEvents();
    this.ui.showMenu();
    this.last = performance.now();
    this.acc = 0;
    requestAnimationFrame(t => this.frame(t));
  }

  bindEvents() {
    document.getElementById('btn-start').addEventListener('click', () => this.start());
    document.getElementById('btn-retry').addEventListener('click', () => this.start());
    document.getElementById('btn-gomenu').addEventListener('click', () => this.toMenu());
    document.getElementById('btn-resume').addEventListener('click', () => this.resume());
    document.getElementById('btn-restart').addEventListener('click', () => this.start());
    document.getElementById('btn-menu').addEventListener('click', () => this.toMenu());

    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => this.input.keys.delete(e.key.toLowerCase()));

    // 手机触屏按钮（炸弹 / 暂停）
    const tb = document.getElementById('btn-touch-bomb');
    const tp = document.getElementById('btn-touch-pause');
    if (tb) tb.addEventListener('touchstart', e => { e.preventDefault(); if (this.world.state === 'PLAYING') this.useBomb(); }, { passive: false });
    if (tp) tp.addEventListener('touchstart', e => { e.preventDefault(); if (this.world.state === 'PLAYING') this.pause(); else if (this.world.state === 'PAUSED') this.resume(); }, { passive: false });
  }

  onKey(e) {
    // 忽略按住时的系统重复事件，防止 P/ESC 暂停状态快速闪烁、升级键连发
    if (e.repeat) {
      this.input.keys.add(e.key.toLowerCase());
      return;
    }
    const k = e.key.toLowerCase();
    this.input.keys.add(k);
    if (k === 'escape' || k === 'p') {
      if (this.world.state === 'PLAYING') this.pause();
      else if (this.world.state === 'PAUSED') this.resume();
    } else if (k === 'q') {
      if (this.world.state === 'PLAYING') this.useBomb();
    } else if (k === 'm') {
      this.world.audio.setMute(!this.world.audio.muted);
    } else if (k === '1' || k === '2' || k === '3') {
      if (this.world.state === 'LEVEL_UP') this.ui.pick(Number(k) - 1);
    }
  }

  start() {
    this.world.audio.init();
    const w = this.world;
    // 清空按键状态，防止上一局残留按键导致新局玩家自动移动
    this.input.keys.clear();
    w.player = new Player(w.W / 2, w.H / 2);
    w.enemies = []; w.bullets = []; w.enemyBullets = [];
    w.pickups = []; w.gems = []; w.lightnings = [];
    w.particles.particles = [];
    w.spawner = new Spawner();
    w.boss = null; w.bossWarn = 0; w.bossDefeated = false;
    w.time = 0; w.kills = 0; w.score = 0; w.shake = 0;
    w.pendingLevelUps = 0;
    w.state = 'PLAYING';
    this.ui.hideAll();
    // 开始播放战斗背景音乐
    w.audio.startMusic();
  }

  toMenu() { this.world.state = 'MENU'; this.world.audio.stopMusic(); this.ui.showMenu(); }
  pause() { this.world.state = 'PAUSED'; this.ui.showPause(); }
  resume() { if (this.world.state === 'PAUSED') { this.world.state = 'PLAYING'; this.ui.hideAll(); } }

  useBomb() {
    const w = this.world;
    if (w.player.bombs <= 0) return;
    w.player.bombs--;
    w.shake = Math.max(w.shake, 16);
    for (const e of w.enemies) e.takeDamage(60, w, false);
    if (w.boss) w.boss.takeDamage(120, w);
    w.enemyBullets.length = 0;
    w.particles.explosion(w.player.x, w.player.y, CONFIG.colors.boss, 44);
    w.audio.play('bomb');
  }

  // ───── 循环 ─────
  frame(now) {
    let dt = now - this.last;
    this.last = now;
    if (dt > 200) dt = 200;
    const STEP = 1000 / 60;
    this.acc += dt;
    // 防止螺旋死亡
    if (this.acc > 200) this.acc = 200;
    while (this.acc >= STEP) {
      this.update(STEP / 1000);
      this.acc -= STEP;
    }
    this.renderer.render(this.world);
    requestAnimationFrame(t => this.frame(t));
  }

  update(dt) {
    const w = this.world;
    if (w.state !== 'PLAYING') return;

    w.time += dt;
    w.player.update(dt, w);
    w.spawner.update(dt, w);
    for (const e of w.enemies) e.update(dt, w);
    if (w.boss) w.boss.update(dt, w);
    for (const b of w.bullets) b.update(dt, w);
    for (const b of w.enemyBullets) b.update(dt, w);
    // 限制同屏敌方子弹数，超出回收最旧的，防止弹幕堆积拖垮渲染
    const EB_CAP = 160;
    if (w.enemyBullets.length > EB_CAP) w.enemyBullets.splice(0, w.enemyBullets.length - EB_CAP);
    for (const p of w.pickups) p.update(dt, w);
    for (const g of w.gems) g.update(dt, w);
    w.particles.update(dt);

    // 闪电衰减
    for (const l of w.lightnings) l.life -= dt;
    w.lightnings = w.lightnings.filter(l => l.life > 0);

    // Boss 警告衰减
    if (w.bossWarn > 0) w.bossWarn -= dt;

    this.collide(w);

    w.shake *= 0.85; if (w.shake < 0.2) w.shake = 0;

    // 清理死亡实体
    w.bullets = w.bullets.filter(b => b.alive);
    w.enemyBullets = w.enemyBullets.filter(b => b.alive);
    w.enemies = w.enemies.filter(e => e.alive);
    w.pickups = w.pickups.filter(p => p.alive);
    w.gems = w.gems.filter(g => g.alive);

    // 升级触发
    if (w.pendingLevelUps > 0 && w.state === 'PLAYING') {
      w.state = 'LEVEL_UP';
      this.openLevelUp();
    }
    // 死亡
    if (!w.player.alive && w.state === 'PLAYING') this.gameOver();
  }

  collide(w) {
    const p = w.player;

    // 玩家子弹 → 敌人 / Boss
    for (const b of w.bullets) {
      if (!b.alive) continue;
      for (const e of w.enemies) {
        if (!e.alive || b.hitSet.has(e.id)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          e.takeDamage(b.damage, w, true);
          b.hitSet.add(e.id);
          if (p.chainLightning > 0)
            this.chainLightning(e, b.damage * 0.5, p.chainLightning, new Set([e.id]), w);
          if (b.pierce > 0) b.pierce--;
          else { b.alive = false; break; }
        }
      }
      if (w.boss && b.alive && !b.hitSet.has(w.boss.id)) {
        if (dist2(b.x, b.y, w.boss.x, w.boss.y) < (b.radius + w.boss.radius) ** 2) {
          w.boss.takeDamage(b.damage, w);
          b.hitSet.add(w.boss.id);
          if (p.chainLightning > 0)
            this.chainLightning(w.boss, b.damage * 0.5, p.chainLightning, new Set([w.boss.id]), w);
          if (b.pierce > 0) b.pierce--; else b.alive = false;
        }
      }
    }

    // 敌人子弹 → 玩家
    for (const b of w.enemyBullets) {
      if (!b.alive) continue;
      if (dist2(b.x, b.y, p.x, p.y) < (b.radius + p.radius) ** 2) {
        p.takeDamage(b.damage, w);
        b.alive = false;
      }
    }

    // 敌人接触 → 玩家（受无敌帧节流）
    for (const e of w.enemies) {
      if (!e.alive) continue;
      if (dist2(e.x, e.y, p.x, p.y) < (e.radius + p.radius) ** 2) p.takeDamage(e.damage * 0.5, w);
    }
    if (w.boss && dist2(w.boss.x, w.boss.y, p.x, p.y) < (w.boss.radius + p.radius) ** 2)
      p.takeDamage(w.boss.damage * 0.3, w);

    // 玩家 → 道具
    for (const pk of w.pickups) {
      if (!pk.alive) continue;
      if (dist2(pk.x, pk.y, p.x, p.y) < (pk.radius + p.radius + 8) ** 2) {
        pk.apply(p, w);
        pk.alive = false;
      }
    }
  }

  chainLightning(from, dmg, jumps, visited, w) {
    let best = null, bd = 170 * 170;
    for (const e of w.enemies) {
      if (visited.has(e.id) || !e.alive) continue;
      const d = dist2(from.x, from.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (w.boss && !visited.has(w.boss.id)) {
      const d = dist2(from.x, from.y, w.boss.x, w.boss.y);
      if (d < bd) { bd = d; best = w.boss; }
    }
    if (best) {
      visited.add(best.id);
      best.takeDamage(dmg, w, false);
      w.lightnings.push({ x1: from.x, y1: from.y, x2: best.x, y2: best.y, life: 0.15 });
      if (jumps > 1) this.chainLightning(best, dmg * 0.7, jumps - 1, visited, w);
    }
  }

  openLevelUp() {
    const opts = rollUpgrades(this.world.player.level);
    this.ui.showLevelUp(opts, (chosen) => {
      chosen.apply(this.world.player);
      this.world.pendingLevelUps--;
      if (this.world.pendingLevelUps > 0) {
        this.openLevelUp();
      } else {
        this.world.state = 'PLAYING';
        this.ui.hideAll();
      }
    });
  }

  gameOver() {
    const w = this.world;
    w.state = 'GAME_OVER';
    w.audio.stopMusic();
    if (w.score > this.best) { this.best = w.score; localStorage.setItem('tank_best', String(this.best)); }
    this.ui.showGameOver(w.score, this.best);
  }
}

// 启动（挂到 window 便于调试 / 自动化测试，不影响功能）
window.__game = new Game();
