// Хитбоксы/хёртбоксы — простые AABB в плоскости X-Y (2.5D файтинг).
// Пространство бойца: x — вперёд от центра (в сторону противника, уже
// с учётом facing), y — от ног.
import { HURT_W, HURT_H } from '../core/config.js';

// Тело бойца (уязвимость). При нокауте хёртбокс не проверяется.
export function fighterHurtbox(f) {
  return { x0: f.x - HURT_W / 2, x1: f.x + HURT_W / 2, y0: f.y, y1: f.y + HURT_H };
}

// Активный хитбокс приёма в мировых координатах.
export function moveHitbox(f, move) {
  const b = move.box;
  const x0 = f.facing > 0 ? f.x + b.x0 : f.x - b.x1;
  const x1 = f.facing > 0 ? f.x + b.x1 : f.x - b.x0;
  return { x0, x1, y0: f.y + b.y0, y1: f.y + b.y1 };
}

export function aabbOverlap(a, b) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}
