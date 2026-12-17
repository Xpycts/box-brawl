// Фрейм-данные приёмов. Всё в тиках (60 Гц) и единицах дистанции.
// box — хитбокс в пространстве бойца: x откладывается вперёд от центра
// (в сторону противника), y — от ног. cancelInto — приёмы, в которые можно
// отменить этот только после попадания/блока (комбо-окно).
export const MOVES = {
  light: {
    name: 'Jab', startup: 4, active: 3, recovery: 9,
    damage: 5, hitstun: 14, blockstun: 9,
    kb: 2.5, launch: 0,
    meterHit: 8, meterGuard: 3, meterBlock: 2,
    box: { x0: 0.4, x1: 1.55, y0: 0.95, y1: 1.55 },
    cancelInto: ['heavy', 'special'],
  },
  heavy: {
    name: 'Roundhouse', startup: 10, active: 4, recovery: 18,
    damage: 12, hitstun: 22, blockstun: 14,
    kb: 6, launch: 0,
    meterHit: 12, meterGuard: 4, meterBlock: 3,
    box: { x0: 0.4, x1: 1.85, y0: 0.55, y1: 1.6 },
    cancelInto: ['special'],
  },
  special: {
    name: 'Dash Strike', startup: 8, active: 6, recovery: 20,
    damage: 18, hitstun: 30, blockstun: 16,
    kb: 9, launch: 7,
    meterCost: 50, meterHit: 6, meterGuard: 2, meterBlock: 1,
    chip: 2,               // урон через блок
    moveSpeed: 16,         // рывок вперёд во время активных кадров (ед/сек)
    box: { x0: 0.3, x1: 1.7, y0: 0.5, y1: 1.75 },
    cancelInto: [],
  },
};

export const MOVE_ORDER = ['light', 'heavy', 'special'];

export function totalTicks(m) { return m.startup + m.active + m.recovery; }
export function canCancel(fromName, toName) { return MOVES[fromName].cancelInto.includes(toName); }
