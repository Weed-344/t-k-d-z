// DOM 覆盖层：主菜单 / 升级三选一 / 暂停 / 结束

const RARITY = {
  common: { color: '#7df9ff', label: '普通' },
  rare:   { color: '#bf5af2', label: '稀有' },
  epic:   { color: '#ffd60a', label: '史诗' },
};

class UI {
  constructor() {
    this.menu = document.getElementById('menu');
    this.levelup = document.getElementById('levelup');
    this.pause = document.getElementById('pause');
    this.gameover = document.getElementById('gameover');
    this.cards = document.getElementById('levelup-cards');
    this.currentOptions = [];
    this.currentOnPick = null;
  }

  showMenu() { this._only(this.menu); }
  showPause() { this._only(this.pause); }
  showGameOver(score, best) {
    document.getElementById('go-score').textContent = score;
    document.getElementById('go-best').textContent = best;
    this._only(this.gameover);
  }
  hideAll() { [this.menu, this.levelup, this.pause, this.gameover].forEach(e => e.classList.add('hidden')); }

  // 升级界面
  showLevelUp(options, onPick) {
    this.currentOptions = options;
    this.currentOnPick = onPick;
    this.cards.innerHTML = '';
    options.forEach((opt, i) => {
      const r = RARITY[opt.rarity];
      const card = document.createElement('div');
      card.className = 'card';
      card.style.setProperty('--rc', r.color);
      card.innerHTML = `
        <div class="card-idx">${i + 1}</div>
        <div class="card-name">${opt.name}</div>
        <div class="card-rarity" style="color:${r.color}">${r.label}</div>
        <div class="card-desc">${opt.desc}</div>`;
      card.addEventListener('click', () => this.pick(i));
      this.cards.appendChild(card);
    });
    this._only(this.levelup);
  }

  pick(index) {
    if (!this.currentOnPick) return;
    const opt = this.currentOptions[index];
    const cb = this.currentOnPick;
    this.currentOnPick = null;
    this.currentOptions = [];
    cb(opt, index);
  }

  _only(el) {
    [this.menu, this.levelup, this.pause, this.gameover].forEach(e => {
      e.classList.toggle('hidden', e !== el);
    });
  }
}
