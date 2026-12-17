// Сборка низкополи-бойца из боксов.
// Иерархия: root (позиция у ног, разворот через rotation.y)
//   └ body (группа для кивка/падения, pivot в ногах)
//     └ hips (y=0.95)
//       ├ таз, legL/legR (hip-группа → бедро, knee-группа → голень+ступня)
//       └ torso (y=+0.13)
//         ├ торс, пояс, наплечники
//         ├ head (y=+0.62)
//         └ shoulderL/R (z=±0.38) → elbow → предплечье+кулак
// Модель "смотрит" в +X; разворот на ±1 делается у root.rotation.y.
import * as THREE from 'three';

export const PALETTES = {
  p1: { main: 0x2f6bff, dark: 0x1b3faa, skin: 0xf0c8a0, accent: 0x35e0ff },
  p2: { main: 0xff4433, dark: 0x992211, skin: 0xf0c8a0, accent: 0xffcc33 },
};

const LT = 0.45; // длина бедра
const LS = 0.40; // длина голени

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export function buildFighter(paletteKey) {
  const pal = PALETTES[paletteKey] || PALETTES.p1;
  const mainMat  = new THREE.MeshLambertMaterial({ color: pal.main });
  const darkMat  = new THREE.MeshLambertMaterial({ color: pal.dark });
  const skinMat  = new THREE.MeshLambertMaterial({ color: pal.skin });
  const accentMat= new THREE.MeshLambertMaterial({ color: pal.accent });
  const mats = [mainMat, darkMat, skinMat, accentMat];

  const root = new THREE.Group();
  const body = new THREE.Group(); // для наклона корпуса и кувырка при нокауте
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 0.95;
  body.add(hips);
  hips.add(box(0.32, 0.26, 0.52, darkMat, 0, 0, 0)); // таз

  // Ноги: hip-группа (pivot в бедре) → бедро, knee-группа (pivot в колене) → голень+ступня
  const legs = {};
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'L' : 'R';
    const hip = new THREE.Group();
    hip.position.set(0, -0.05, side * 0.15);
    hips.add(hip);
    hip.add(box(0.2, LT, 0.2, darkMat, 0, -LT / 2, 0)); // бедро
    const knee = new THREE.Group();
    knee.position.y = -LT;
    hip.add(knee);
    knee.add(box(0.17, LS, 0.17, darkMat, 0, -LS / 2, 0));            // голень
    knee.add(box(0.34, 0.1, 0.24, mainMat, 0.07, -LS, 0));            // ступня
    legs[name] = { hip, knee };
  }

  // Корпус
  const torso = new THREE.Group();
  torso.position.y = 0.13;
  hips.add(torso);
  torso.add(box(0.36, 0.6, 0.62, mainMat, 0, 0.3, 0));   // торс
  torso.add(box(0.38, 0.09, 0.64, accentMat, 0, 0.03, 0)); // пояс

  // Голова
  const head = new THREE.Group();
  head.position.y = 0.62;
  torso.add(head);
  head.add(box(0.36, 0.36, 0.36, skinMat, 0, 0.2, 0));
  head.add(box(0.38, 0.09, 0.38, accentMat, 0, 0.28, 0)); // повязка

  // Руки: shoulder (pivot в плече) → плечо, elbow (pivot в локте) → предплечье+кулак
  const arms = {};
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'L' : 'R';
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.5, side * 0.38);
    torso.add(shoulder);
    shoulder.add(box(0.2, 0.12, 0.26, accentMat, 0, 0.06, 0));   // наплечник
    shoulder.add(box(0.16, 0.42, 0.16, mainMat, 0, -0.21, 0));   // плечо
    const elbow = new THREE.Group();
    elbow.position.y = -0.42;
    shoulder.add(elbow);
    elbow.add(box(0.15, 0.4, 0.15, skinMat, 0, -0.2, 0));         // предплечье
    elbow.add(box(0.19, 0.19, 0.19, darkMat, 0, -0.44, 0));       // кулак
    arms[name] = { shoulder, elbow };
  }

  return {
    root, body, mats,
    parts: {
      hips, torso, head,
      hipL: legs.L.hip, kneeL: legs.L.knee,
      hipR: legs.R.hip, kneeR: legs.R.knee,
      shoulderL: arms.L.shoulder, elbowL: arms.L.elbow,
      shoulderR: arms.R.shoulder, elbowR: arms.R.elbow,
    },
  };
}
