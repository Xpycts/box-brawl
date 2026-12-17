// Ввод: клавиатура → действия игрока.
// Игрок 0 (P1): WASD + J/K/L. Игрок 1 (P2): стрелки + Numpad 1/2/3 (или , . /).
// fighter.js читает ввод только через интерфейс { isDown(action), wasPressed(action) },
// поэтому бот и сетевой игрок подключаются без изменений в боевой логике.

export const ACTIONS = ['left', 'right', 'up', 'down', 'light', 'heavy', 'special'];

const P1_KEYS = {
  left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
  light: ['KeyJ'], heavy: ['KeyK'], special: ['KeyL'],
};
const P2_KEYS = {
  left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
  light: ['Numpad1', 'Comma'], heavy: ['Numpad2', 'Period'], special: ['Numpad3', 'Slash'],
};

const PREVENT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Slash']);

export class InputManager {
  constructor() {
    this.maps = [P1_KEYS, P2_KEYS];
    this.down = new Set();
    this.pressed = new Set();
    this._players = [0, 1].map(i => ({
      isDown: (a) => this.isDown(i, a),
      wasPressed: (a) => this.wasPressed(i, a),
      endTick: () => {},
    }));

    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => { this.down.clear(); this.pressed.clear(); });
  }

  player(i) { return this._players[i]; }

  isDown(playerIdx, action) {
    const codes = this.maps[playerIdx][action];
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  wasPressed(playerIdx, action) {
    const codes = this.maps[playerIdx][action];
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }

  // Вызывается раз в тик логики после обновления бойцов: фронтальные события
  // "нажатия" считаются использованными.
  endTick() { this.pressed.clear(); }
}

// Пустой ввод — для фаз, когда управление заморожено (интро, конец раунда).
export const NULL_INPUT = { isDown: () => false, wasPressed: () => false, endTick: () => {} };
