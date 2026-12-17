// Фиксированный шаг логики (60 Гц) + рендер каждый кадр.
// Детерминированность тиков нужна и для фрейм-данных боёвки, и для сетевой
// синхронизации (позиции/состояния считаются в целых тиках).
export class FixedLoop {
  constructor({ update, render, hz = 60 }) {
    this.update = update;      // (dt, tick) — логика
    this.render = render;      // (alpha) — отрисовка
    this.step = 1 / hz;
    this.acc = 0;
    this.tick = 0;
    this.running = false;
    this._last = 0;
    this._frame = this._frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    requestAnimationFrame(this._frame);
  }

  stop() { this.running = false; }

  _frame(now) {
    if (!this.running) return;
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.25) dt = 0.25; // защита от Spiral of Death после сворачивания окна
    this.acc += dt;

    let steps = 0;
    while (this.acc >= this.step && steps < 6) {
      this.update(this.step, this.tick++);
      this.acc -= this.step;
      steps++;
    }
    if (steps === 6) this.acc = 0; // не догоняем бесконечно

    this.render(this.acc / this.step);
    requestAnimationFrame(this._frame);
  }
}
