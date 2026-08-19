// 系统层：敌人刷新器 / 音效合成 / 升级抽卡 / 敌人生成辅助

// 敌人类型随时间解锁
function pickEnemyType(t) {
  const pool = [{ t: 'chaser', w: 5 }];
  if (t > 20) pool.push({ t: 'shooter', w: 3 });
  if (t > 35) pool.push({ t: 'scout', w: 2 });
  if (t > 50) pool.push({ t: 'heavy', w: 2 });
  if (t > 70) pool.push({ t: 'bomber', w: 2 });
  return weightedPick(pool);
}

// 从屏幕外边缘生成
function spawnEdgePos(world) {
  const m = 30, side = randInt(0, 3);
  if (side === 0) return { x: rand(0, world.W), y: -m };
  if (side === 1) return { x: world.W + m, y: rand(0, world.H) };
  if (side === 2) return { x: rand(0, world.W), y: world.H + m };
  return { x: -m, y: rand(0, world.H) };
}

// 敌人动态刷新器：同屏 1 → 5 封顶
class Spawner {
  constructor() {
    this.elapsed = 0;
    this.maxConcurrent = CONFIG.spawner.startMax;
    this.spawnTimer = 1;
    this.spawnInterval = CONFIG.spawner.startInterval;
    this.difficultyScale = 1;
    this.bossActive = false;
    this.bossTimer = CONFIG.boss.interval;
    this.bossIndex = 0;
  }

  update(dt, world) {
    this.elapsed += dt;
    const s = CONFIG.spawner;
    // 同屏上限：每 10s +1，封顶 5
    this.maxConcurrent = Math.min(s.cap, s.startMax + Math.floor(this.elapsed / s.growthInterval));
    // 生成间隔随时间缩短
    this.spawnInterval = Math.max(s.minInterval, s.startInterval - this.elapsed * s.intervalDecay);
    // 强度系数：每 30s +15%
    this.difficultyScale = 1 + Math.floor(this.elapsed / s.difficultyInterval) * s.difficultyFactor;

    // Boss 触发（每 60s）
    if (!this.bossActive) {
      this.bossTimer -= dt;
      if (this.bossTimer <= 0) {
        this.bossActive = true;
        world.spawnBoss(this.bossIndex);
        this.bossIndex++;
        this.bossTimer = CONFIG.boss.interval;
      }
    }
    if (this.bossActive) return;

    this.spawnTimer -= dt;
    const aliveNormal = world.enemies.filter(e => !e.isBoss).length;
    if (this.spawnTimer <= 0 && aliveNormal < this.maxConcurrent) {
      const type = pickEnemyType(this.elapsed);
      const pos = spawnEdgePos(world);
      world.enemies.push(new Enemy(pos.x, pos.y, type, this.difficultyScale));
      this.spawnTimer = this.spawnInterval;
    }
  }
}

// 升级三选一抽卡
function rollUpgrades(level) {
  const rarityWeight = (r) => {
    if (r === 'common') return 5 + level * 0.1;
    if (r === 'rare') return 2 + level * 0.18;
    if (r === 'epic') return 0.5 + level * 0.06;
    return 1;
  };
  const pool = CONFIG.upgrades.map(u => ({ u, w: rarityWeight(u.rarity) }));
  const picked = [], used = new Set();
  while (picked.length < 3 && used.size < pool.length) {
    let total = 0;
    for (const p of pool) if (!used.has(p.u.id)) total += p.w;
    let r = Math.random() * total;
    for (const p of pool) {
      if (used.has(p.u.id)) continue;
      r -= p.w;
      if (r <= 0) { picked.push(p.u); used.add(p.u.id); break; }
    }
  }
  return picked;
}

// Web Audio 程序化音效合成 + 合成背景音乐
class AudioSystem {
  constructor() {
    this.ctx = null; this.master = null; this.muted = false;
    this.musicGain = null; this.musicTimer = null; this.musicStep = 0; this.musicPlaying = false;
  }

  // 必须在用户手势中调用
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.3;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.muted ? 0 : 0.18;
    this.musicGain.connect(this.master);
  }

  // ── 背景音乐：合成循环（bass + 鼓 + 琶音 lead），8 步循环 ──
  startMusic() {
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    // A 小调 bassline（半音阶频率）
    const bass = [110, 110, 146.83, 110, 130.81, 130.81, 164.81, 146.83];
    // 琶音 lead（高八度）
    const lead = [440, 0, 523.25, 0, 587.33, 523.25, 440, 0];
    const stepDur = 0.18; // 每步时长
    const sched = () => {
      if (!this.musicPlaying) return;
      const t = this.ctx.currentTime;
      const i = this.musicStep % 8;
      // bass（方波）
      this._musicNote(bass[i], t, stepDur * 0.9, 'square', 0.5, 60);
      // 鼓点（步 0/4 kick，步 2/6 hi-hat 噪声）
      if (i === 0 || i === 4) this._musicKick(t);
      if (i === 2 || i === 6) this._musicHat(t);
      // lead 琶音（三角波，明亮）
      if (lead[i] > 0) this._musicNote(lead[i], t, stepDur * 0.7, 'triangle', 0.35, 1200);
      this.musicStep++;
      this.musicTimer = setTimeout(sched, stepDur * 1000);
    };
    sched();
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) { clearTimeout(this.musicTimer); this.musicTimer = null; }
  }

  _musicNote(freq, t, dur, type, vol, filterFreq) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = filterFreq || 800;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.musicGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _musicKick(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g); g.connect(this.musicGain);
    o.start(t); o.stop(t + 0.16);
  }

  _musicHat(t) {
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.05), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 6000;
    s.buffer = buf; g.gain.value = 0.25;
    s.connect(f); f.connect(g); g.connect(this.musicGain); s.start(t);
  }

  setMute(m) {
    this.muted = m;
    if (this.musicGain) this.musicGain.gain.value = m ? 0 : 0.18;
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const preset = {
      shoot:     { type: 'square',   f: 440, f2: 180, dur: 0.07, vol: 0.12 },
      hurt:      { type: 'sawtooth', f: 200, f2: 80,  dur: 0.2,  vol: 0.22 },
      explosion: { type: 'sawtooth', f: 130, f2: 30,  dur: 0.4,  vol: 0.28, noise: true },
      pickup:    { type: 'sine',     f: 600, f2: 1000,dur: 0.14, vol: 0.18 },
      levelup:   { type: 'triangle', f: 400, f2: 900, dur: 0.18, vol: 0.2, arp: [1, 1.3, 1.6] },
      bosswarn:  { type: 'square',   f: 320, f2: 320, dur: 0.25, vol: 0.25, arp: [1, 1, 1] },
      bossshoot: { type: 'square',   f: 200, f2: 120, dur: 0.1,  vol: 0.14 },
      shield:    { type: 'sine',     f: 300, f2: 600, dur: 0.18, vol: 0.18 },
      bomb:      { type: 'sawtooth', f: 90,  f2: 20,  dur: 0.6,  vol: 0.32, noise: true },
    }[name];
    if (!preset) return;

    if (preset.arp) {
      preset.arp.forEach((mult, i) => {
        const dt = i * (preset.dur + 0.04);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = preset.type; o.frequency.value = preset.f * mult;
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.exponentialRampToValueAtTime(preset.vol, t + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + preset.dur);
        o.connect(g); g.connect(this.master);
        o.start(t + dt); o.stop(t + dt + preset.dur + 0.02);
      });
      return;
    }

    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = preset.type;
    o.frequency.setValueAtTime(preset.f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, preset.f2), t + preset.dur);
    g.gain.setValueAtTime(preset.vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + preset.dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + preset.dur + 0.02);

    if (preset.noise) {
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * preset.dur), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const ns = ctx.createBufferSource(), ng = ctx.createGain();
      ns.buffer = buf; ng.gain.value = preset.vol * 0.7;
      ns.connect(ng); ng.connect(this.master); ns.start(t);
    }
  }
}
