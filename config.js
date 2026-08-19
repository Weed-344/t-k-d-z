// 全局数值配置表 —— 所有可调参数集中在此
const CONFIG = {
  world: { width: 1280, height: 720 },

  player: {
    radius: 18, hp: 100, speed: 230,
    fireRate: 2.6, damage: 12, bulletSpeed: 540, bulletRadius: 4,
    baseExp: 5,
  },

  enemy: {
    chaser:  { hp: 30, speed: 115, damage: 10, radius: 16, color: '#ff2d55', exp: 3, score: 10 },
    shooter: { hp: 26, speed: 75,  damage: 8,  radius: 16, color: '#ff9500', exp: 4, score: 15, fireRate: 0.7, bulletSpeed: 280 },
    scout:   { hp: 16, speed: 185, damage: 8,  radius: 13, color: '#ffd60a', exp: 3, score: 12 },
    heavy:   { hp: 95, speed: 60,  damage: 18, radius: 23, color: '#bf5af2', exp: 8, score: 30 },
    bomber:  { hp: 42, speed: 145, damage: 25, radius: 16, color: '#ff375f', exp: 6, score: 20, explodeRadius: 75 },
  },

  spawner: {
    startMax: 1, cap: 5, growthInterval: 10,
    startInterval: 2.0, minInterval: 0.8, intervalDecay: 0.012,
    difficultyInterval: 30, difficultyFactor: 0.15,
  },

  boss: {
    interval: 60,
    fleeHpRatio: 0.05,   // 血量 < 该比例 触发逃跑
    // Boss 升级倍率（每成功逃跑 1 次，下一次出现时按此倍率增强）
    upgrade: {
      hpMul: 1.55,       // 每次出现血量 ×
      damageMul: 1.22,   // 每次出现伤害 ×
      radiusAdd: 7,      // 每次出现半径 +
      speedAdd: 12,      // 每次出现速度 +
      extraAttacks: 1,   // 每次出现额外攻击模式种数 +
    },
    // 出场台词（每次出场随机一条）
    entryQuotes: [
      '准备受死吧，桀桀桀桀桀桀桀',
      '吃老子一炮！',
      '出山！！',
      '哈哈哈哈哈哈哈哈哈，受死吧！',
    ],
    // 逃跑台词（每次逃跑随机一条）
    fleeQuotes: [
      '君子报仇十年不晚，你等着，我去摇人',
      '我一定会回来的',
      '你小子，算你狠',
      '痛死你爹了',
      '溜了溜了',
    ],
    // Boss 外观颜色阶梯（逃跑次数对应色，1 次→2号位，循环最后颜色）
    tierColors: ['#ff00aa', '#ff2d55', '#ff9500', '#ff3b30', '#ff0066', '#bf00ff', '#9900ff'],
    types: [
      { name: '钢铁巨核',   hp: 800,  radius: 55, speed: 55, color: '#ff00aa', damage: 24, exp: 80,  score: 500 },
      { name: '量子分裂者', hp: 1000, radius: 50, speed: 65, color: '#ff00aa', damage: 22, exp: 100, score: 700 },
      { name: '相位猎手',   hp: 1200, radius: 48, speed: 95, color: '#ff00aa', damage: 28, exp: 120, score: 900 },
    ],
  },

  pickup: {
    dropChanceNormal: 0.08, dropChanceHeavy: 0.28,
    lifetime: 15, radius: 12,
    types: {
      heart:     { color: '#ff3b30', icon: '♥' },
      shield:    { color: '#00f0ff', icon: '◈' },
      rapidfire: { color: '#ff9500', icon: '⚡' },
      speed:     { color: '#ffd60a', icon: '»' },
      magnet:    { color: '#30ff8a', icon: '◎' },
      bomb:      { color: '#ff00aa', icon: '✸' },
      coin:      { color: '#ffd60a', icon: '◆' },
    },
  },

  // 升级词条池：apply 函数直接修改玩家属性
  upgrades: [
    { id: 'dmg1',   name: '伤害强化',  desc: '伤害 +25%',          rarity: 'common', apply: p => p.damage *= 1.25 },
    { id: 'dmg2',   name: '伤害精通',  desc: '伤害 +50%',          rarity: 'rare',   apply: p => p.damage *= 1.5 },
    { id: 'rapid',  name: '急速射击',  desc: '射速 +25%',          rarity: 'common', apply: p => p.fireRate *= 1.25 },
    { id: 'speed',  name: '灵巧',      desc: '移速 +15%',          rarity: 'common', apply: p => p.speed *= 1.15 },
    { id: 'hp',     name: '强韧',      desc: '最大生命 +30 并回满', rarity: 'common', apply: p => { p.maxHp += 30; p.hp = p.maxHp; } },
    { id: 'pierce', name: '穿甲弹',    desc: '子弹穿透 +1',        rarity: 'rare',   apply: p => p.bulletPierce += 1 },
    { id: 'bounce', name: '弹射弹',    desc: '子弹弹射 +1',        rarity: 'rare',   apply: p => p.bulletBounce += 1 },
    { id: 'multi',  name: '多重射击',  desc: '同时多发 +1',        rarity: 'rare',   apply: p => p.multishot += 1 },
    { id: 'crit',   name: '致命一击',  desc: '暴击率 +15% (×2)',   rarity: 'rare',   apply: p => p.critChance += 0.15 },
    { id: 'lifesteal', name: '吸血',   desc: '造成伤害 8% 回血',   rarity: 'rare',   apply: p => p.lifesteal += 0.08 },
    { id: 'chain',  name: '连锁闪电',  desc: '命中后跳跃附近敌人', rarity: 'epic',   apply: p => p.chainLightning += 1 },
    { id: 'overload', name: '超载',    desc: '子弹体积+伤害 +50%', rarity: 'epic',   apply: p => { p.bulletRadius *= 1.5; p.damage *= 1.5; } },
    { id: 'autoshield', name: '过载护盾', desc: '每 10s 自动护盾',  rarity: 'epic',   apply: p => { p.autoShield += 1; p.autoShieldTimer = 10; } },
  ],

  colors: {
    bg: '#05060f', grid: '#0e2a3a', player: '#00f0ff',
    playerBullet: '#7df9ff', enemy: '#ff2d55', boss: '#ff00aa',
    exp: '#30ff8a', pickup: '#ffd60a', hud: '#e8f4ff', danger: '#ff3b30',
  },
};
