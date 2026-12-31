/**
 * Модуль оружия, ближнего боя и баллистики:
 * - Слот 1: Скорострельный ПП (SMG) с яркими 3D-трассерами и Aim Assist (Standard)
 * - Слот 2: Подобранное оружие ближнего боя (Катана / Бита) с ограниченной прочностью
 * - Катана: быстрые взмахи со Slash Trail, +20% скорости, реген Dash+Focus на килле, Deflect пуль!
 * - Бита: мощный удар с отбрасыванием (Home Run), сбивающим соседних ботов и тряской камеры!
 * - Рывок к цели (Lunge Attack), Удар в подкате (Slide Slash) и Удар сверху (Aerial Slam)
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const Weapon = {
    scene: null,
    magSize: 36,
    ammo: 36,
    reloading: false,
    reloadTime: 1.05,
    reloadTimer: 0,
    fireRate: 0.088,
    fireCooldown: 0,

    // Система слотов
    activeSlot: 'primary', // 'primary' | 'secondary'
    secondary: null,       // { type: 'katana'|'bat', durability, maxDurability }
    meleeCooldown: 0,
    deflectWindowTimer: 0,

    muzzleFlash: null,
    muzzleFlashTimer: 0,

    tracers: [],
    sparks: [],
    slashTrails: [],
    shells: [],
    _rayOrigin: new THREE.Vector3(),
    _rayDir: new THREE.Vector3(),
    _aimTarget: new THREE.Vector3(),
    _tracerGeo: null,
    _sparkGeo: null,

    init(scene) {
      this.scene = scene;
      this._tracerGeo = new THREE.BoxGeometry(0.08, 0.08, 3.8);
      this._sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

      // Объемная дульная вспышка (перекрестные светящиеся плоскости)
      const flashGroup = new THREE.Group();
      const coreMat = window.PulseGame.Models.mats.muzzleCore;
      const outerMat = window.PulseGame.Models.mats.muzzleOuter;
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.72, 6), outerMat);
      cone1.rotation.x = -Math.PI / 2;
      cone1.position.z = -0.32;
      flashGroup.add(cone1);
      const planeA = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), coreMat);
      flashGroup.add(planeA);
      const planeB = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), outerMat);
      planeB.rotation.y = Math.PI / 2;
      flashGroup.add(planeB);
      flashGroup.visible = false;
      this.muzzleFlash = flashGroup;
      scene.add(this.muzzleFlash);
    },

    reset() {
      this.ammo = this.magSize;
      this.reloading = false;
      this.reloadTimer = 0;
      this.fireCooldown = 0;
      this.activeSlot = 'primary';
      this.secondary = null;
      this.meleeCooldown = 0;
      this.deflectWindowTimer = 0;
      if (this.muzzleFlash) this.muzzleFlash.visible = false;

      this.tracers.forEach((t) => this.scene.remove(t.mesh));
      this.tracers = [];
      this.sparks.forEach((s) => this.scene.remove(s.mesh));
      this.sparks = [];
      this.slashTrails.forEach((s) => this.scene.remove(s.mesh));
      this.slashTrails = [];
      this.shells.forEach((sh) => this.scene.remove(sh.mesh));
      this.shells = [];

      if (window.PulseGame.Player) {
        window.PulseGame.Player.setEquippedVisual('smg', null);
      }
    },

    getActiveWeaponType() {
      if (this.activeSlot === 'secondary' && this.secondary) {
        return this.secondary.type;
      }
      return 'smg';
    },

    equipSecondary(type, durability, autoSwitch = true) {
      const spec = window.PulseGame.Loot.SPECS[type];
      if (!spec) return;
      this.secondary = {
        type,
        nameRu: spec.nameRu,
        durability: durability || spec.maxDurability,
        maxDurability: spec.maxDurability
      };
      if (autoSwitch) {
        this.activeSlot = 'secondary';
        this.reloading = false;
        window.PulseGame.Player.setEquippedVisual(type, type);
      } else {
        window.PulseGame.Player.setEquippedVisual(this.activeSlot === 'primary' ? 'smg' : this.secondary.type, type);
      }
    },

    swapWeapon() {
      if (!this.secondary) return;
      if (this.activeSlot === 'primary') {
        this.activeSlot = 'secondary';
        this.reloading = false;
        window.PulseGame.Player.setEquippedVisual(this.secondary.type, this.secondary.type);
      } else {
        this.activeSlot = 'primary';
        window.PulseGame.Player.setEquippedVisual('smg', this.secondary.type);
      }
    },

    isDeflectActive() {
      return this.getActiveWeaponType() === 'katana' && this.deflectWindowTimer > 0;
    },

    /**
     * Отражение вражеской пули обратно в сторону прицела игрока!
     */
    triggerDeflect(fromPos, dmg, timeMode, camSys, bots) {
      window.PulseGame.AudioSys.playDeflect(timeMode.timeScale);
      camSys.addShake(0.18);
      this.spawnSparks(fromPos, 0x00ffff, 12);
      timeMode.addFocus(16);
      window.PulseGame.Player.triggerTrick('ОТРАЖЕНИЕ!', 18, 0.28);
      window.PulseGame.HUD.showHitMarker(false, true);

      // Тратим 1 ед. прочности катаны при отражении (но не ниже 1)
      if (this.secondary && this.secondary.type === 'katana' && this.secondary.durability > 1) {
        this.secondary.durability--;
      }

      // Запускаем отраженный луч прямо по направлению прицела
      camSys.getForwardRay(this._rayOrigin, this._rayDir);
      const maxRange = 100;
      const wallHit = this._raycastArena(this._rayOrigin, this._rayDir, maxRange);
      const wallDist = wallHit ? wallHit.dist : maxRange;
      const botHit = bots.raycastHit(this._rayOrigin, this._rayDir, wallDist);

      if (botHit) {
        this.spawnTracer(fromPos, botHit.point, 0x00ffff, 145, 2.1);
        const killed = bots.damageBot(botHit.bot, Math.max(dmg * 1.9, 60), botHit.isHeadshot, 'deflect');
        this.spawnSparks(botHit.point, 0x00ffff, killed ? 12 : 6);
        window.PulseGame.HUD.showHitMarker(killed, true);
      } else {
        const endPt = this._rayOrigin.clone().addScaledVector(this._rayDir, wallDist);
        this.spawnTracer(fromPos, endPt, 0x00ffff, 145, 2.0);
      }
    },

    startReload() {
      if (this.activeSlot !== 'primary' || this.reloading || this.ammo >= this.magSize) return;
      this.reloading = true;
      this.reloadTimer = this.reloadTime;
      window.PulseGame.AudioSys.playReload();
    },

    spawnTracer(start, end, colorHex, speed = 135, widthMult = 1.0) {
      if (!this.scene) return;
      const dir = new THREE.Vector3().subVectors(end, start);
      const dist = dir.length();
      if (dist < 0.2) return;
      dir.normalize();

      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const mesh = new THREE.Mesh(this._tracerGeo, mat);
      mesh.scale.set(widthMult, widthMult, 1.0);
      mesh.position.copy(start).addScaledVector(dir, 1.6);
      mesh.lookAt(end);
      this.scene.add(mesh);

      this.tracers.push({
        mesh,
        pos: start.clone(),
        dir,
        remaining: dist,
        speed
      });
    },

    spawnSlashTrail(player, camYaw, colorHex, isHeavy) {
      if (!this.scene) return;
      const radius = isHeavy ? 3.1 : 2.8;
      const arc = isHeavy ? Math.PI * 0.95 : Math.PI * 1.05;
      const geo = new THREE.RingGeometry(radius - (isHeavy ? 0.85 : 0.62), radius, 18, 1, -arc / 2, arc);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(player.pos.x, player.pos.y + (player.sliding ? 0.85 : 1.32), player.pos.z);
      mesh.rotation.x = -Math.PI / 2 + (isHeavy ? 0.14 : (Math.random() - 0.5) * 0.35);
      mesh.rotation.z = -camYaw - Math.PI / 2;
      this.scene.add(mesh);

      this.slashTrails.push({ mesh, life: isHeavy ? 0.24 : 0.18, maxLife: isHeavy ? 0.24 : 0.18 });
    },

    spawnSparks(point, colorHex, count = 5) {
      if (!this.scene) return;
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: colorHex });
        const mesh = new THREE.Mesh(this._sparkGeo, mat);
        mesh.position.copy(point);
        this.scene.add(mesh);
        this.sparks.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 14,
            2 + Math.random() * 10,
            (Math.random() - 0.5) * 14
          ),
          life: 0.22 + Math.random() * 0.16
        });
      }
    },

    update(scaledDt, rawDt, input, player, camSys, bots, timeMode) {
      // Переключение оружия (Слот 1 <-> Слот 2)
      if (input.consumeSwap()) {
        this.swapWeapon();
      }

      if (this.reloading) {
        this.reloadTimer -= Math.max(scaledDt, rawDt * 0.55);
        if (this.reloadTimer <= 0) {
          this.reloading = false;
          this.ammo = this.magSize;
        }
      }

      if (input.consumeReload()) {
        this.startReload();
      }

      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= scaledDt;
        if (this.muzzleFlashTimer <= 0) this.muzzleFlash.visible = false;
      }

      this.deflectWindowTimer = Math.max(0, this.deflectWindowTimer - rawDt);
      this.meleeCooldown = Math.max(0, this.meleeCooldown - rawDt);
      this.fireCooldown = Math.max(0, this.fireCooldown - scaledDt);

      const weaponType = this.getActiveWeaponType();
      if (player.alive && input.firing) {
        if (weaponType === 'smg') {
          if (!this.reloading && this.fireCooldown <= 0) {
            if (this.ammo <= 0) this.startReload();
            else this._fireShot(player, camSys, bots, timeMode, input.ads);
          }
        } else if (this.meleeCooldown <= 0) {
          this._performMeleeAttack(weaponType, player, camSys, bots, timeMode);
        }
      }

      // Трассеры пуль
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const tr = this.tracers[i];
        const step = tr.speed * scaledDt;
        tr.remaining -= step;
        tr.pos.addScaledVector(tr.dir, step);
        tr.mesh.position.copy(tr.pos);
        if (tr.remaining <= 0) {
          this.scene.remove(tr.mesh);
          tr.mesh.material.dispose();
          this.tracers.splice(i, 1);
        }
      }

      // Следы взмахов (Slash Trail)
      for (let i = this.slashTrails.length - 1; i >= 0; i--) {
        const st = this.slashTrails[i];
        st.life -= rawDt;
        const k = Math.max(0, st.life / st.maxLife);
        st.mesh.material.opacity = k * 0.9;
        st.mesh.scale.setScalar(1.0 + (1 - k) * 0.25);
        if (st.life <= 0) {
          this.scene.remove(st.mesh);
          st.mesh.geometry.dispose();
          st.mesh.material.dispose();
          this.slashTrails.splice(i, 1);
        }
      }

      // Искры
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.life -= scaledDt;
        sp.vel.y -= 24 * scaledDt;
        sp.mesh.position.addScaledVector(sp.vel, scaledDt);
        sp.mesh.scale.setScalar(Math.max(0.01, sp.life * 3.0));
        if (sp.life <= 0) {
          this.scene.remove(sp.mesh);
          sp.mesh.material.dispose();
          this.sparks.splice(i, 1);
        }
      }

      // Вылетающие вращающиеся гильзы
      for (let i = this.shells.length - 1; i >= 0; i--) {
        const sh = this.shells[i];
        sh.life -= scaledDt;
        sh.vel.y -= 18 * scaledDt;
        sh.mesh.position.addScaledVector(sh.vel, scaledDt);
        sh.mesh.rotation.x += 16 * scaledDt;
        sh.mesh.rotation.z += 12 * scaledDt;
        if (sh.life <= 0) {
          this.scene.remove(sh.mesh);
          this.shells.splice(i, 1);
        }
      }
    },

    _ejectShell(player, camYaw) {
      if (!this.scene || this.shells.length > 18) return;
      const pos = player.getEjectionWorld();
      const mesh = new THREE.Mesh(
        window.PulseGame.Models.geos.shell,
        window.PulseGame.Models.mats.shellBrass
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      const rx = Math.cos(camYaw);
      const rz = -Math.sin(camYaw);
      this.shells.push({
        mesh,
        vel: new THREE.Vector3(rx * (2.6 + Math.random() * 1.4), 2.4 + Math.random() * 1.2, rz * (2.6 + Math.random() * 1.4)),
        life: 0.75
      });
    },

    _performMeleeAttack(type, player, camSys, bots, timeMode) {
      const spec = window.PulseGame.Loot.SPECS[type];
      const AudioSys = window.PulseGame.AudioSys;
      const isKatana = type === 'katana';
      const ts = timeMode.timeScale;

      this.meleeCooldown = spec.cooldown;
      player.startSwing(type, spec.cooldown * 0.9);
      this.spawnSlashTrail(player, camSys.yaw, spec.colorHex, !isKatana);

      if (isKatana) {
        AudioSys.playKatanaSlash(ts);
        // Широкое окно отражения пуль (в Bullet Time еще щедрее!)
        this.deflectWindowTimer = timeMode.isBulletTimeActive ? 0.55 : 0.34;
      } else {
        AudioSys.playBatSwing(ts);
      }

      const fwd = new THREE.Vector3(-Math.sin(camSys.yaw), 0, -Math.cos(camSys.yaw)).normalize();

      // Поиск ближайшего врага впереди для рывка (Lunge / Dash Attack до ~6м)
      const lungeTarget = bots.findMeleeTarget(player.pos, fwd, spec.lungeDist);
      if (lungeTarget) {
        const toBot = new THREE.Vector3().subVectors(lungeTarget.group.position, player.pos);
        const dist = toBot.length();
        if (dist > 2.1) {
          toBot.y = Math.min(toBot.y * 0.4, 2.5);
          toBot.normalize();
          const inAirOrWall = !player.grounded || player.wallRunning;
          player.startLunge(toBot, 27, Math.min(0.18, (dist - 1.3) / 27), inAirOrWall);
          if (inAirOrWall) {
            player.triggerTrick('РЫВОК-УДАР!', 12, 0.25);
          }
        }
      }

      // Модификаторы урона из паркура: Подкат / Падение сверху (Slam)
      const isSlideSlash = player.sliding;
      const isAerialSlam = !player.grounded && player.vel.y < -3.2;
      let dmg = spec.damage;
      if (timeMode.mode === timeMode.MODES.HARDCORE) dmg *= 1.45;
      if (isSlideSlash) dmg *= 1.38;
      if (isAerialSlam) {
        dmg *= 1.55;
        AudioSys.playSlam(ts);
        camSys.addShake(0.32);
      }

      // Попадание по всем ботам в конусе перед игроком (широкий взмах!)
      const hitRange = spec.range + (lungeTarget ? 1.8 : 0);
      const hits = bots.meleeConeHit(player.pos, fwd, hitRange, isKatana ? 0.25 : 0.15);
      let connected = false;
      let anyKill = false;

      hits.forEach((b) => {
        connected = true;
        const knockDir = new THREE.Vector3().subVectors(b.group.position, player.pos);
        knockDir.y = 0;
        if (knockDir.lengthSq() < 0.001) knockDir.copy(fwd);
        knockDir.normalize();

        const killed = bots.damageBot(
          b,
          dmg,
          isAerialSlam,
          isKatana ? 'katana' : 'bat',
          knockDir,
          isSlideSlash || isAerialSlam
        );

        const impactPos = new THREE.Vector3(b.group.position.x, b.group.position.y + 1.25, b.group.position.z);
        this.spawnSparks(impactPos, isKatana ? 0x00e5ff : 0xff6d00, killed ? 12 : 7);

        if (killed) {
          anyKill = true;
          if (isKatana) {
            // Пассив катаны: мгновенный реген Dash и энергии Bullet Time при килле!
            player.dashCharges = player.maxDashCharges;
            player.dashCooldownTimer = 0;
            timeMode.addFocus(45);
          } else {
            player.triggerTrick('ХОУМ-РАН!', 16, 0.28);
          }
        }
      });

      if (connected) {
        if (isKatana) AudioSys.playKatanaHit(anyKill, ts);
        else AudioSys.playBatHit(anyKill, ts);

        camSys.addShake(isKatana ? 0.15 : (anyKill ? 0.36 : 0.24));
        window.PulseGame.HUD.showHitMarker(anyKill, isAerialSlam);

        if (isSlideSlash) player.triggerTrick('СЛАЙД-УДАР!', 12, 0.22);
        else if (isAerialSlam) player.triggerTrick('УДАР СВЕРХУ!', 15, 0.26);

        // Расход прочности подобранного оружия
        if (this.secondary) {
          this.secondary.durability--;
          if (this.secondary.durability <= 0) {
            this.secondary = null;
            this.activeSlot = 'primary';
            player.setEquippedVisual('smg');
            player.triggerTrick('ОРУЖИЕ СЛОМАНО', 0, 0);
          }
        }
      }
    },

    _fireShot(player, camSys, bots, timeMode, isAds) {
      const cfg = timeMode.getConfig();
      this.ammo--;
      this.fireCooldown = timeMode.isBulletTimeActive ? this.fireRate * 0.65 : this.fireRate;

      window.PulseGame.AudioSys.playShoot(timeMode.timeScale, timeMode.mode === timeMode.MODES.HARDCORE);
      camSys.addShake(isAds ? 0.05 : 0.085);

      camSys.getForwardRay(this._rayOrigin, this._rayDir);
      const spread = isAds ? 0.008 : (player.isInParkourAction() ? 0.015 : 0.019);
      this._rayDir.x += (Math.random() - 0.5) * spread;
      this._rayDir.y += (Math.random() - 0.5) * spread;
      this._rayDir.z += (Math.random() - 0.5) * spread;
      this._rayDir.normalize();

      if (cfg.aimAssistEnabled) {
        const assisted = bots.findAimAssistTarget(this._rayOrigin, this._rayDir, 0.095);
        if (assisted) {
          const toBot = new THREE.Vector3().subVectors(assisted, this._rayOrigin).normalize();
          this._rayDir.lerp(toBot, 0.62).normalize();
        }
      }

      const maxRange = 115;
      const wallHit = this._raycastArena(this._rayOrigin, this._rayDir, maxRange);
      const wallDist = wallHit ? wallHit.dist : maxRange;
      const botHit = bots.raycastHit(this._rayOrigin, this._rayDir, wallDist);

      const muzzlePos = player.getAimPointWorld();
      this.muzzleFlash.position.copy(muzzlePos);
      this.muzzleFlash.rotation.set(0, camSys.yaw, Math.random() * Math.PI * 2);
      const fScale = 0.78 + Math.random() * 0.45;
      this.muzzleFlash.scale.setScalar(fScale);
      this.muzzleFlash.visible = true;
      this.muzzleFlashTimer = 0.048;

      // Отдача затвора + выброс латунной гильзы
      player.kickBolt();
      this._ejectShell(player, camSys.yaw);

      const tracerColor = timeMode.isBulletTimeActive ? 0xffe066 : 0x00f0ff;
      const tracerSpeed = timeMode.isBulletTimeActive ? 78 : 145;
      const tracerWidth = timeMode.isBulletTimeActive ? 1.55 : 1.0;

      if (botHit) {
        this._aimTarget.copy(botHit.point);
        this.spawnTracer(muzzlePos, this._aimTarget, tracerColor, tracerSpeed, tracerWidth);
        const killed = bots.damageBot(botHit.bot, cfg.playerDamage, botHit.isHeadshot, 'smg');
        this.spawnSparks(botHit.point, killed ? 0xff6d00 : 0x00e5ff, killed ? 10 : 5);
        window.PulseGame.HUD.showHitMarker(killed, botHit.isHeadshot);
        window.PulseGame.AudioSys.playHitMarker(killed, timeMode.timeScale);
      } else {
        this._aimTarget.copy(this._rayOrigin).addScaledVector(this._rayDir, wallDist);
        this.spawnTracer(muzzlePos, this._aimTarget, tracerColor, tracerSpeed, tracerWidth);
        if (wallHit) {
          this.spawnSparks(this._aimTarget, 0xffd180, 4);
        }
      }

      if (this.ammo <= 0) this.startReload();
    },

    _raycastArena(origin, dir, maxDist) {
      const colliders = window.PulseGame.Arena.colliders;
      let closest = maxDist;
      let hit = false;

      if (dir.y < -0.0001) {
        const tFloor = -origin.y / dir.y;
        if (tFloor > 0 && tFloor < closest) {
          closest = tFloor;
          hit = true;
        }
      }

      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        const t = this._rayAABB(origin, dir, b);
        if (t !== null && t > 0 && t < closest) {
          closest = t;
          hit = true;
        }
      }

      return hit ? { dist: closest } : null;
    },

    _rayAABB(origin, dir, b) {
      let tmin = -Infinity;
      let tmax = Infinity;

      if (Math.abs(dir.x) > 1e-6) {
        const tx1 = (b.minX - origin.x) / dir.x;
        const tx2 = (b.maxX - origin.x) / dir.x;
        tmin = Math.max(tmin, Math.min(tx1, tx2));
        tmax = Math.min(tmax, Math.max(tx1, tx2));
      } else if (origin.x < b.minX || origin.x > b.maxX) return null;

      if (Math.abs(dir.y) > 1e-6) {
        const ty1 = (b.minY - origin.y) / dir.y;
        const ty2 = (b.maxY - origin.y) / dir.y;
        tmin = Math.max(tmin, Math.min(ty1, ty2));
        tmax = Math.min(tmax, Math.max(ty1, ty2));
      } else if (origin.y < b.minY || origin.y > b.maxY) return null;

      if (Math.abs(dir.z) > 1e-6) {
        const tz1 = (b.minZ - origin.z) / dir.z;
        const tz2 = (b.maxZ - origin.z) / dir.z;
        tmin = Math.max(tmin, Math.min(tz1, tz2));
        tmax = Math.min(tmax, Math.max(tz1, tz2));
      } else if (origin.z < b.minZ || origin.z > b.maxZ) return null;

      if (tmax < Math.max(tmin, 0)) return null;
      return tmin > 0 ? tmin : tmax;
    }
  };

  window.PulseGame.Weapon = Weapon;
})();
