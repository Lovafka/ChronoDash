/**
 * Модуль дропа оружия и 3D-моделей ближнего боя (Катана и Бейсбольная бита).
 * - Создает узнаваемые Low-Poly модели для рук игрока, рук ботов и лута на земле
 * - Физика подброса и вращения с неоновым световым лучом (голубой — Катана, оранжевый — Бита)
 * - Автоподбор при пробегании/подкате или через контекстную кнопку «Подобрать»
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  function buildKatanaMesh(scale = 1.0) {
    return window.PulseGame.Models.buildKatana(scale);
  }

  function buildBatMesh(scale = 1.0, useCarbon = false) {
    return window.PulseGame.Models.buildBat(scale, useCarbon);
  }

  const WEAPON_SPECS = {
    katana: {
      type: 'katana',
      nameRu: 'КАТАНА',
      colorHex: 0x00e5ff,
      maxDurability: 14,
      damage: 78,
      range: 4.3,
      cooldown: 0.24,
      lungeDist: 6.4,
      speedBonus: 1.20 // +20% к скорости бега и Wall-run
    },
    bat: {
      type: 'bat',
      nameRu: 'БИТА',
      colorHex: 0xff6d00,
      maxDurability: 10,
      damage: 112,
      range: 4.6,
      cooldown: 0.46,
      lungeDist: 5.8,
      speedBonus: 1.0
    }
  };

  const Loot = {
    scene: null,
    drops: [],
    nearbyDrop: null,
    buildKatanaMesh,
    buildBatMesh,
    SPECS: WEAPON_SPECS,

    init(scene) {
      this.scene = scene;
      this.drops = [];
      this.nearbyDrop = null;
    },

    reset() {
      this.drops.forEach((d) => this.scene.remove(d.group));
      this.drops = [];
      this.nearbyDrop = null;
    },

    /**
     * Выбрасывает оружие на землю с физикой подброса, вращением и световым лучом.
     */
    spawnDrop(type, pos) {
      if (!this.scene || !WEAPON_SPECS[type]) return;
      const spec = WEAPON_SPECS[type];
      const group = new THREE.Group();

      // Сама модель оружия
      const weaponModel = type === 'katana' ? buildKatanaMesh(1.08) : buildBatMesh(1.08);
      weaponModel.rotation.set(0.35, 0, 0.45);
      weaponModel.position.y = 0.95;
      group.add(weaponModel);

      // Светящийся вертикальный луч маяка
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.52, 4.6, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: spec.colorHex,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      beam.position.y = 2.3;
      group.add(beam);

      // Контурное кольцо на полу
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1.05, 24),
        new THREE.MeshBasicMaterial({
          color: spec.colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(ring);

      const startPos = pos.clone();
      startPos.y += 0.9;
      group.position.copy(startPos);
      this.scene.add(group);

      const angle = Math.random() * Math.PI * 2;
      this.drops.push({
        type,
        spec,
        group,
        weaponModel,
        ring,
        beam,
        pos: startPos,
        vel: new THREE.Vector3(Math.cos(angle) * 2.8, 7.6, Math.sin(angle) * 2.8),
        grounded: false,
        life: 32,
        phase: Math.random() * Math.PI * 2
      });
    },

    pickupDrop(drop, weaponSys, player) {
      if (!drop) return false;
      const idx = this.drops.indexOf(drop);
      if (idx === -1) return false;

      this.scene.remove(drop.group);
      this.drops.splice(idx, 1);
      if (this.nearbyDrop === drop) this.nearbyDrop = null;

      weaponSys.equipSecondary(drop.type, drop.spec.maxDurability, true);
      window.PulseGame.AudioSys.playPickup(drop.type);
      player.triggerTrick(
        drop.type === 'katana' ? 'КАТАНА ПОДОБРАНА' : 'БИТА ПОДОБРАНА',
        8,
        0.10
      );
      return true;
    },

    update(scaledDt, rawTime, player, weaponSys, controls) {
      this.nearbyDrop = null;
      let bestDistSq = 999;

      const Arena = window.PulseGame.Arena;
      const autoPickupRadius = player.sliding ? 2.5 : 1.95;
      const promptRadius = 4.6;

      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.life -= scaledDt;
        if (d.life <= 0) {
          this.scene.remove(d.group);
          this.drops.splice(i, 1);
          continue;
        }

        // Физика подброса и приземления на ближайшую платформу / пол
        if (!d.grounded) {
          d.vel.y -= 20 * scaledDt;
          d.pos.x += d.vel.x * scaledDt;
          d.pos.z += d.vel.z * scaledDt;
          const prevY = d.pos.y;
          d.pos.y += d.vel.y * scaledDt;

          let floorY = 0;
          for (let c = 0; c < Arena.colliders.length; c++) {
            const b = Arena.colliders[c];
            if (d.pos.x >= b.minX && d.pos.x <= b.maxX && d.pos.z >= b.minZ && d.pos.z <= b.maxZ) {
              if (prevY >= b.maxY - 0.5 && b.maxY > floorY) floorY = b.maxY;
            }
          }

          if (d.pos.y <= floorY) {
            d.pos.y = floorY;
            if (Math.abs(d.vel.y) > 2.8) {
              d.vel.y = -d.vel.y * 0.38;
              d.vel.x *= 0.55;
              d.vel.z *= 0.55;
            } else {
              d.vel.set(0, 0, 0);
              d.grounded = true;
            }
          }
          d.group.position.copy(d.pos);
        }

        // Плавное левитирование и вращение
        d.weaponModel.rotation.y = rawTime * 2.3 + d.phase;
        d.weaponModel.position.y = 0.95 + Math.sin(rawTime * 3.8 + d.phase) * 0.16;
        const pulse = 0.88 + Math.sin(rawTime * 5 + d.phase) * 0.14;
        d.ring.scale.set(pulse, pulse, 1);
        d.beam.material.opacity = d.life < 4 ? (0.12 + Math.abs(Math.sin(rawTime * 12)) * 0.25) : 0.26;

        // Проверка дистанции до игрока
        if (player.alive) {
          const dx = player.pos.x - d.pos.x;
          const dy = player.pos.y - d.pos.y;
          const dz = player.pos.z - d.pos.z;
          const distSq = dx * dx + dz * dz;

          if (Math.abs(dy) < 2.3) {
            // Авто-подбор при пробегании/подкате вплотную (если нет более свежего такого же оружия)
            if (distSq < autoPickupRadius * autoPickupRadius) {
              const sec = weaponSys.secondary;
              const shouldAuto = !sec || sec.type !== d.type || sec.durability < sec.maxDurability * 0.7;
              if (shouldAuto) {
                this.pickupDrop(d, weaponSys, player);
                continue;
              }
            }
            // Контекстная кнопка «Подобрать»
            if (distSq < promptRadius * promptRadius && distSq < bestDistSq) {
              bestDistSq = distSq;
              this.nearbyDrop = d;
            }
          }
        }
      }

      // Нажата ли контекстная кнопка «Подобрать»
      if (this.nearbyDrop && controls.consumePickup()) {
        this.pickupDrop(this.nearbyDrop, weaponSys, player);
      } else {
        controls.consumePickup();
      }
    }
  };

  window.PulseGame.Loot = Loot;
})();
