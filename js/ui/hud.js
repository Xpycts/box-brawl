// HUD на DOM: полоски здоровья (с "призраком" урона), метры, раунды,
// таймер, объявления, счётчик комбо.
export class HUD {
  constructor() {
    this.el = {
      hp: [document.getElementById('hp1'), document.getElementById('hp2')],
      ghost: [document.getElementById('hpd1'), document.getElementById('hpd2')],
      meter: [document.getElementById('mp1'), document.getElementById('mp2')],
      meterBar: [null, null],
      rounds: [document.getElementById('rounds1'), document.getElementById('rounds2')],
      names: [document.getElementById('name1'), document.getElementById('name2')],
      timer: document.getElementById('timer'),
      announce: document.getElementById('announce'),
      combo: document.getElementById('combo'),
      help: document.getElementById('help'),
      ping: document.getElementById('ping'),
      pingbox: document.getElementById('pingbox'),
    };
    this.el.meterBar[0] = this.el.meter[0].parentElement;
    this.el.meterBar[1] = this.el.meter[1].parentElement;
    this.ghostHp = [100, 100];
    this.comboTimer = 0;
    this._announceTimer = 0;
    this.setRounds([0, 0]);
  }

  setNames(n1, n2) {
    this.el.names[0].textContent = n1;
    this.el.names[1].textContent = n2;
  }

  setHealth(i, pct) {
    this.el.hp[i].style.width = Math.max(0, pct) + '%';
  }

  setMeter(i, pct, ready) {
    this.el.meter[i].style.width = Math.max(0, Math.min(100, pct)) + '%';
    this.el.meterBar[i].classList.toggle('ready', !!ready);
  }

  setRounds(wins) {
    for (let i = 0; i < 2; i++) {
      const box = this.el.rounds[i];
      box.innerHTML = '';
      for (let r = 0; r < 2; r++) {
        const pip = document.createElement('div');
        pip.className = 'pip' + (r < wins[i] ? ' won' : '');
        box.appendChild(pip);
      }
    }
  }

  setTimer(sec) { this.el.timer.textContent = String(Math.max(0, sec)).padStart(2, '0'); }

  announce(text, holdMs = 1400) {
    const a = this.el.announce;
    a.textContent = text;
    a.classList.remove('pop');
    void a.offsetWidth; // перезапуск CSS-анимации
    a.classList.add('pop', 'show');
    clearTimeout(this._announceTimer);
    if (holdMs > 0) {
      this._announceTimer = setTimeout(() => a.classList.remove('show'), holdMs);
    }
  }

  clearAnnounce() { this.el.announce.classList.remove('show'); }

  combo(count) {
    const c = this.el.combo;
    if (count >= 2) {
      c.textContent = count + ' HITS!';
      c.classList.remove('show');
      void c.offsetWidth;
      c.classList.add('show');
      this.comboTimer = 1.1;
    }
  }

  toggleHelp() { this.el.help.hidden = !this.el.help.hidden; }

  setPing(ms) {
    if (this.el.pingbox) this.el.pingbox.hidden = false;
    if (this.el.ping) this.el.ping.textContent = String(ms);
  }

  // Вызывается каждый кадр: "призрак" полоски здоровья плавно догоняет текущую
  update(dt, hp) {
    for (let i = 0; i < 2; i++) {
      const target = hp[i];
      if (this.ghostHp[i] > target) {
        this.ghostHp[i] += (target - this.ghostHp[i]) * (1 - Math.exp(-3.2 * dt));
        if (this.ghostHp[i] - target < 0.4) this.ghostHp[i] = target;
      } else {
        this.ghostHp[i] = target;
      }
      this.el.ghost[i].style.width = Math.max(0, this.ghostHp[i]) + '%';
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.el.combo.classList.remove('show');
    }
  }
}
