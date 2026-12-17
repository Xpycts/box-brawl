// Процедурная анимация: для каждого состояния бойца вычисляются целевые
// углы сегментов, текущие значения экспоненциально сглаживаются.
// Конвенция: модель смотрит в +X; положительный rotation.z отводит конечность
// вперёд (+X), для корпуса — назад.
const lerp = (a, b, t) => a + (b - a) * t;

export class Animator {
  constructor(visual) {
    this.v = visual;
    this.t = 0;
    this.cur = {
      rootY: 0, bodyRz: 0, torsoRz: 0.05, torsoRy: 0, headRz: 0,
      shLz: 0.45, shRz: 0.45, elLz: 1.9, elRz: 1.9,
      hipLz: 0.03, hipRz: -0.03, kneeLz: -0.1, kneeRz: -0.1,
    };
  }

  // Фаза текущей атаки: { n: 'startup'|'active'|'recovery', p: 0..1 }
  phase(f) {
    if (f.state !== 'attack' || !f.moveData) return null;
    const m = f.moveData, tt = f.moveT;
    if (tt <= m.startup) return { n: 'startup', p: tt / Math.max(1, m.startup) };
    if (tt <= m.startup + m.active) return { n: 'active', p: (tt - m.startup) / Math.max(1, m.active) };
    return { n: 'recovery', p: (tt - m.startup - m.active) / Math.max(1, m.recovery) };
  }

  targets(f) {
    const t = this.t;
    const T = {
      rootY: 0, bodyRz: 0, torsoRz: 0.05, torsoRy: 0, headRz: 0,
      shLz: 0.45, shRz: 0.45, elLz: 1.9, elRz: 1.9,
      hipLz: 0.03, hipRz: -0.03, kneeLz: -0.1, kneeRz: -0.1,
    };
    const st = f.state;

    switch (st) {
      case 'idle': {
        const b = Math.sin(t * 2.6);
        T.rootY = b * 0.02;
        T.torsoRz = 0.05 + b * 0.02;
        T.shLz = 0.5 + b * 0.06;
        T.shRz = 0.5 - b * 0.06;
        break;
      }
      case 'walk': {
        const p = t * 9.5, sw = Math.sin(p);
        T.hipLz = sw * 0.55;
        T.hipRz = -sw * 0.55;
        T.kneeLz = -(0.12 + Math.max(0, -sw) * 0.55);
        T.kneeRz = -(0.12 + Math.max(0, sw) * 0.55);
        T.shLz = 0.45 - sw * 0.3;
        T.shRz = 0.45 + sw * 0.3;
        T.elLz = 1.7; T.elRz = 1.7;
        T.rootY = Math.abs(Math.sin(p)) * 0.035;
        break;
      }
      case 'air': {
        T.hipLz = 0.85; T.hipRz = 0.55;
        T.kneeLz = -1.35; T.kneeRz = -1.1;
        T.shLz = 1.0; T.shRz = 1.0;
        T.elLz = 0.7; T.elRz = 0.7;
        T.torsoRz = -0.15; T.headRz = -0.08;
        break;
      }
      case 'dash': {
        T.torsoRz = -0.35; T.rootY = -0.06;
        T.hipLz = 0.55; T.hipRz = -0.35;
        T.kneeLz = -0.2; T.kneeRz = -0.9;
        T.shLz = 0.9; T.shRz = -0.5;
        T.elLz = 1.2; T.elRz = 0.5;
        break;
      }
      case 'block': case 'blockstun': {
        const hard = st === 'blockstun';
        T.shLz = 1.15; T.shRz = 1.15;
        T.elLz = 2.2; T.elRz = 2.2;
        T.torsoRz = hard ? 0.3 : 0.2;
        T.headRz = 0.1;
        T.rootY = hard ? -0.07 : -0.05;
        T.hipLz = 0.18; T.hipRz = -0.18;
        T.kneeLz = -0.35; T.kneeRz = -0.35;
        break;
      }
      case 'hitstun': {
        T.torsoRz = 0.4; T.headRz = 0.4;
        T.shLz = -0.35; T.shRz = -0.35;
        T.elLz = 0.9; T.elRz = 0.9;
        T.hipLz = 0.3; T.hipRz = -0.2;
        T.kneeLz = -0.4; T.kneeRz = -0.2;
        T.rootY = -0.02;
        break;
      }
      case 'ko': {
        const p = Math.min(1, f.stateT / 38);
        const e = 1 - Math.pow(1 - p, 3);
        T.bodyRz = e * 1.5;
        T.shLz = -0.5; T.shRz = -0.5;
        T.elLz = 0.4; T.elRz = 0.4;
        T.hipLz = 0.5; T.hipRz = 0.2;
        T.kneeLz = -0.5; T.kneeRz = -0.3;
        T.headRz = 0.3;
        break;
      }
      case 'attack': {
        this.attackPose(f, T);
        break;
      }
    }
    return T;
  }

  attackPose(f, T) {
    const ph = this.phase(f);
    const mv = f.move;
    if (!ph) return;

    if (mv === 'light') {
      // Джаб: активна правая рука
      if (ph.n === 'startup') {
        T.shRz = lerp(0.45, -0.15, ph.p); T.elRz = lerp(1.9, 2.3, ph.p);
        T.torsoRy = -0.3 * ph.p;
      } else if (ph.n === 'active') {
        T.shRz = 1.57; T.elRz = 0.05;
        T.torsoRy = 0.35; T.torsoRz = -0.08;
        T.hipLz = 0.3; T.kneeLz = -0.15;
        T.shLz = 0.2; T.elLz = 2.0;
      } else {
        T.shRz = lerp(1.57, 0.45, ph.p); T.elRz = lerp(0.05, 1.9, ph.p);
        T.torsoRy = 0.35 * (1 - ph.p);
      }
    } else if (mv === 'heavy') {
      // Роунхаус: удар ногой правой
      if (ph.n === 'startup') {
        T.hipRz = 0.6 * ph.p; T.kneeRz = -(0.1 + 0.9 * ph.p);
        T.torsoRz = 0.1 * ph.p;
      } else if (ph.n === 'active') {
        T.hipRz = 1.6; T.kneeRz = -0.05;
        T.torsoRz = 0.3;
        T.shLz = -0.35; T.shRz = -0.25;
        T.elLz = 0.6; T.elRz = 0.6;
        T.hipLz = -0.1;
      } else {
        T.hipRz = lerp(1.6, 0.03, ph.p); T.kneeRz = lerp(-0.05, -0.1, ph.p);
        T.torsoRz = lerp(0.3, 0.05, ph.p);
        T.shLz = lerp(-0.35, 0.45, ph.p); T.shRz = lerp(-0.25, 0.45, ph.p);
      }
    } else if (mv === 'special') {
      // Рывковой удар обоими руками
      if (ph.n === 'startup') {
        T.rootY = -0.1 * ph.p; T.torsoRz = -0.2 * ph.p;
        T.shLz = lerp(0.45, -0.3, ph.p); T.shRz = T.shLz;
        T.elLz = T.elRz = lerp(1.9, 2.2, ph.p);
      } else if (ph.n === 'active') {
        T.shLz = 1.57; T.shRz = 1.57;
        T.elLz = 0.05; T.elRz = 0.05;
        T.torsoRz = -0.45; T.headRz = -0.15;
        T.hipLz = 0.6; T.hipRz = -0.45;
        T.kneeLz = -0.7; T.kneeRz = -0.5;
        T.rootY = -0.05;
      } else {
        const p = ph.p;
        T.shLz = lerp(1.57, 0.45, p); T.shRz = T.shLz;
        T.elLz = T.elRz = lerp(0.05, 1.9, p);
        T.torsoRz = lerp(-0.45, 0.05, p);
        T.hipLz = lerp(0.6, 0.03, p); T.hipRz = lerp(-0.45, -0.03, p);
        T.rootY = lerp(-0.05, 0, p);
      }
    }
  }

  update(f, dt) {
    this.t += dt;
    const T = this.targets(f);
    const s = 1 - Math.exp(-16 * dt); // скорость сглаживания
    const c = this.cur;
    for (const k in T) c[k] = lerp(c[k], T[k], s);

    const v = this.v, p = v.parts;
    v.root.position.set(f.x, f.y + c.rootY, 0);
    v.root.rotation.y = f.facing > 0 ? 0 : Math.PI;
    v.body.rotation.z = c.bodyRz;
    p.torso.rotation.z = c.torsoRz;
    p.torso.rotation.y = c.torsoRy;
    p.head.rotation.z = c.headRz;
    p.shoulderL.rotation.z = c.shLz;
    p.shoulderR.rotation.z = c.shRz;
    p.elbowL.rotation.z = c.elLz;
    p.elbowR.rotation.z = c.elRz;
    p.hipL.rotation.z = c.hipLz;
    p.hipR.rotation.z = c.hipRz;
    p.kneeL.rotation.z = c.kneeLz;
    p.kneeR.rotation.z = c.kneeRz;

    // Вспышка при получении урона
    const fl = f.flashT > 0 ? f.flashT / 8 : 0;
    for (const m of v.mats) m.emissive.setRGB(fl * 0.9, fl * 0.12, fl * 0.05);
  }
}
