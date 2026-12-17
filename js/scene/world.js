// Сцена, свет, арена, камера с тряской, искры попаданий.
import * as THREE from 'three';
import { ARENA_HALF } from '../core/config.js';

export class World {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0b12);
    this.scene.fog = new THREE.Fog(0x0b0b12, 20, 48);

    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
    this.camPos = new THREE.Vector3(0, 2.7, 11);
    this.shakeAmt = 0;

    this._lights();
    this._arena();
    this._sparksInit();

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  _lights() {
    this.scene.add(new THREE.HemisphereLight(0x8899ff, 0x332211, 0.85));
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(6, 12, 7);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const c = dir.shadow.camera;
    c.left = -14; c.right = 14; c.top = 10; c.bottom = -4; c.near = 1; c.far = 40;
    this.scene.add(dir);
    const rim = new THREE.DirectionalLight(0x4466ff, 0.5);
    rim.position.set(-8, 4, -6);
    this.scene.add(rim);
  }

  _arena() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 34),
      new THREE.MeshLambertMaterial({ color: 0x15151f })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(44, 44, 0x2c2c52, 0x1c1c30);
    grid.position.y = 0.015;
    this.scene.add(grid);

    // Границы ринга — светящиеся столбы
    for (const side of [-1, 1]) {
      const col = side < 0 ? 0x35e0ff : 0xff5533;
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 6, 0.4),
        new THREE.MeshLambertMaterial({ color: 0x111122, emissive: col, emissiveIntensity: 0.9 })
      );
      pillar.position.set(side * (ARENA_HALF + 0.6), 3, 0);
      this.scene.add(pillar);
      const glow = new THREE.PointLight(col, 6, 9);
      glow.position.set(side * (ARENA_HALF + 0.6), 2.2, 0);
      this.scene.add(glow);
    }

    // Силуэты "трибун" на фоне
    const bgMat = new THREE.MeshLambertMaterial({ color: 0x101018 });
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2 + Math.random() * 5, 1.6), bgMat);
      b.position.set(-20 + i * 3 + Math.random() * 1.5, b.geometry.parameters.height / 2, -10 - Math.random() * 6);
      this.scene.add(b);
    }
  }

  _sparksInit() {
    this.sparkGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffee88 });
    this.sparks = [];
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      m.visible = false;
      this.scene.add(m);
      this.sparks.push({ mesh: m, life: 0, vx: 0, vy: 0, vz: 0 });
    }
  }

  spark(x, y, color, n = 7) {
    this.sparkMat.color.set(color);
    let spawned = 0;
    for (const s of this.sparks) {
      if (spawned >= n) break;
      if (s.life > 0) continue;
      s.life = 0.35 + Math.random() * 0.15;
      s.mesh.visible = true;
      s.mesh.position.set(x, y, 0.2);
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 5;
      s.vx = Math.cos(a) * sp;
      s.vy = Math.sin(a) * sp * 0.8 + 2;
      s.vz = (Math.random() - 0.5) * 3;
      spawned++;
    }
  }

  shake(amount) { this.shakeAmt = Math.min(1.6, this.shakeAmt + amount); }

  update(dt, f1, f2) {
    // Искры
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.vy -= 22 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      const k = Math.max(0.2, s.life * 3);
      s.mesh.scale.setScalar(k);
      if (s.mesh.position.y < 0.05) { s.mesh.position.y = 0.05; s.vy *= -0.4; }
    }

    // Камера: средняя точка + отдавление по разбросу + тряска
    const mid = (f1.x + f2.x) / 2;
    const spread = Math.abs(f1.x - f2.x);
    const dist = Math.min(15, Math.max(9.5, 8 + spread * 0.4));
    const k = 1 - Math.exp(-6 * dt);
    this.camPos.x += (mid - this.camPos.x) * k;
    this.camPos.z += (dist - this.camPos.z) * k;
    this.shakeAmt *= Math.exp(-5 * dt);
    const sh = this.shakeAmt * 0.18;
    this.camera.position.set(
      this.camPos.x + (Math.random() - 0.5) * sh,
      2.7 + (Math.random() - 0.5) * sh,
      this.camPos.z
    );
    this.camera.lookAt(this.camPos.x, 1.3, 0);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
