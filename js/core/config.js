// Глобальные константы баланса. Всё в единицах three.js и тиках 60 Гц,
// если не указано иное.
export const ARENA_HALF   = 9;     // половина ширины арены по X
export const MAX_HP        = 100;
export const MAX_METER     = 100;
export const ROUND_TIME    = 99;   // секунд на раунд
export const START_X       = 3.2;  // стартовая дистанция от центра

export const WALK_SPEED    = 5.5;  // единиц/сек вперёд
export const BACK_WALK_MULT= 0.62; // множитель при ходьбе назад
export const GRAVITY       = -34;  // ед/сек²
export const JUMP_VY       = 13.5; // стартовая вертикальная скорость прыжка
export const AIR_ACCEL     = 22;   // управление в воздухе, ед/сек²
export const AIR_MAX       = 6.5;  // максимум горизонтальной скорости в воздухе

export const DASH_SPEED      = 13;
export const DASH_TICKS      = 13;
export const DASH_CANCEL_TICKS= 5; // через скок_ticks дэш отменяется в атаку
export const DOUBLE_TAP_TICKS = 14; // окно дабл-тапа

export const BODY_SEP = 0.8;   // минимальная дистанция между бойцами (pushbox)
export const HURT_W   = 0.9;   // ширина hurtbox
export const HURT_H   = 1.95;  // высота hurtbox
export const KO_TICKS = 55;     // через столько тиков после нокаута конец раунда
export const SPECIAL_COST = 50; // цена супер-удара в метрах
