/**
 * Модуль камеры от третьего лица.
 * Ключевая особенность: скорость поворота камеры пальцем НЕ замедляется в Bullet Time,
 * чтобы игрок мог молниеносно переводить прицел между врагами в полете!
 * Также включает:
 * - Надплечный сдвиг (прицел в центре полностью свободен)
 * - Кинематографичный зум при Bullet Time и ADS
 * - Расширение FOV при высоком импульсе (Momentum)
 * - Наклон (roll) при беге по стене
 * - Защита от прохождения сквозь стены
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const CamSys = {
    camera: null,
    yaw: 0,
    pitch: -0.14,
    currentFov: 70,
    currentRoll: 0,
    currentDist: 5.2,
    shake: 0,
    orbitAngle: 0,

    // Переиспользуемые векторы для нулевых аллокаций GC
    _pivot: new THREE.Vector3(),
    _desired: new THREE.Vector3(),
    _dir: new THREE.Vector3(),
    _lookTarget: new THREE.Vector3(),
    _rayOrigin: new THREE.Vector3(),

    init(camera) {
      this.camera = camera;
    },

    reset(yaw = 0) {
      this.yaw = yaw;
      this.pitch = -0.12;
      this.currentFov = 70;
      this.currentRoll = 0;
      this.currentDist = 5.2;
      this.shake = 0;
    },

    /**
     * Поворот камеры от касаний/мыши. Вызывается БЕЗ умножения на timeScale!
     */
    applyLookDelta(dx, dy, sensitivity) {
      this.yaw -= dx * sensitivity;
      this.pitch -= dy * sensitivity;
      const maxPitch = 1.05;
      const minPitch = -0.95;
      if (this.pitch > maxPitch) this.pitch = maxPitch;
      if (this.pitch < minPitch) this.pitch = minPitch;
    },

    addShake(amount) {
      this.shake = Math.min(0.65, this.shake + amount);
    },

    updateMenuOrbit(rawDt) {
      if (!this.camera) return;
      this.orbitAngle += rawDt * 0.16;
      const r = 34;
      this.camera.position.set(
        Math.sin(this.orbitAngle) * r,
        17 + Math.sin(this.orbitAngle * 1.6) * 2.5,
        Math.cos(this.orbitAngle) * r
      );
      this.camera.lookAt(0, 5.5, 0);
      this.camera.fov = 66;
      this.camera.updateProjectionMatrix();
    },

    update(rawDt, player, timeMode, input) {
      if (!this.camera || !player) return;

      const isBT = timeMode.isBulletTimeActive;
      const isAds = input.ads;

      // Целевой FOV: зум в Bullet Time / ADS, расширение от скорости/импульса
      let targetFov = 72 + player.momentum * 14;
      if (isBT) targetFov -= 14;
      if (isAds) targetFov -= 16;
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, rawDt * 10);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      // Дистанция камеры и правое плечо
      let targetDist = isAds ? 3.2 : (isBT ? 3.9 : 5.15);
      if (player.sliding) targetDist -= 0.4;
      this.currentDist += (targetDist - this.currentDist) * Math.min(1, rawDt * 11);

      const shoulderRight = isAds ? 1.05 : 0.92;
      const targetPivotH = player.sliding ? 0.78 : (player.vaultTimer > 0 ? 1.48 : 1.56);
      if (this._pivotH === undefined) this._pivotH = targetPivotH;
      this._pivotH += (targetPivotH - this._pivotH) * Math.min(1, rawDt * 12);
      const pivotHeight = this._pivotH;

      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      this._pivot.set(
        player.pos.x + rightX * shoulderRight,
        player.pos.y + pivotHeight,
        player.pos.z + rightZ * shoulderRight
      );

      // Направление от точки фокуса к камере
      const cosP = Math.cos(this.pitch);
      this._dir.set(
        Math.sin(this.yaw) * cosP,
        -Math.sin(this.pitch),
        Math.cos(this.yaw) * cosP
      );

      // Проверяем столкновение луча камеры со стенами арены
      const safeDist = this._clipCameraDist(this._pivot, this._dir, this.currentDist);
      this._desired.copy(this._pivot).addScaledVector(this._dir, safeDist);

      // Тряска камеры при выстрелах, уроне и рывке
      if (this.shake > 0.001) {
        this._desired.x += (Math.random() - 0.5) * this.shake * 0.45;
        this._desired.y += (Math.random() - 0.5) * this.shake * 0.45;
        this.shake = Math.max(0, this.shake - rawDt * 2.4);
      }

      this.camera.position.copy(this._desired);

      // Смотрим точно вперед по центру экрана через надплечный прицел
      this._lookTarget.copy(this._pivot).addScaledVector(this._dir, -22);
      this.camera.lookAt(this._lookTarget);

      // Наклон камеры при беге по стене
      const targetRoll = player.wallRunning ? player.wallSide * -0.17 : (player.sliding ? 0.03 : 0);
      this.currentRoll += (targetRoll - this.currentRoll) * Math.min(1, rawDt * 10);
      this.camera.rotation.z += this.currentRoll;
    },

    _clipCameraDist(origin, dir, maxDist) {
      const colliders = window.PulseGame.Arena.colliders;
      let dist = maxDist;
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const d = (s / steps) * maxDist;
        const px = origin.x + dir.x * d;
        const py = origin.y + dir.y * d;
        const pz = origin.z + dir.z * d;
        let hit = false;
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          if (px > b.minX - 0.25 && px < b.maxX + 0.25 &&
              py > b.minY - 0.25 && py < b.maxY + 0.25 &&
              pz > b.minZ - 0.25 && pz < b.maxZ + 0.25) {
            hit = true;
            break;
          }
        }
        if (hit) {
          dist = Math.max(1.2, ((s - 1) / steps) * maxDist);
          break;
        }
      }
      return dist;
    },

    getForwardRay(outOrigin, outDir) {
      if (!this.camera) return;
      this.camera.getWorldPosition(outOrigin);
      this.camera.getWorldDirection(outDir);
    }
  };

  window.PulseGame.CamSys = CamSys;
})();
