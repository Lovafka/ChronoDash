/**
 * Модуль игрока ChronoDash с честной 3D-физикой коллизий (динамический AABB/Capsule + Multi-Raycast),
 * плавным скольжением вдоль стен, проверкой низких потолков в подкате и полной суставной анимацией:
 * - Стоя: height = 1.80 м, radius = 0.40 м; в подкате: height = 0.85 м (авто-удержание под балкой!)
 * - 4 типа лучей: голень (auto-step до 0.45 м), пояс (Vault 0.5–1.25 м), голова (Mantle), боковые (Wall-run)
 * - Реалистичный подкат (низкий таз, вытянутая правая нога, согнутая левая, противовес рукой — БЕЗ наклона на 45°!)
 * - Анимации Vault (перемах с опорой рукой), Mantle (подтягивание двумя руками), прыжок и амортизация коленей
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const GRAVITY = 28.0;
  const PLAYER_RADIUS = 0.40;
  const STAND_HEIGHT = 1.80;
  const SLIDE_HEIGHT = 0.85;
  const MAX_STEP_HEIGHT = 0.45;

  function damp(cur, target, lambda, dt) {
    return cur + (target - cur) * Math.min(1, lambda * dt);
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /**
   * Аналитический луч против AABB для Multi-Raycast без аллокаций и лагов WebView.
   */
  function raycastColliders(colliders, ox, oy, oz, dx, dy, dz, maxDist, filterFn) {
    let bestT = maxDist;
    let bestBox = null;
    let bestNx = 0, bestNy = 0, bestNz = 0;

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (filterFn && !filterFn(b)) continue;

      let tMin = 0;
      let tMax = bestT;
      let nx = 0, ny = 0, nz = 0;

      // X slab
      if (Math.abs(dx) < 1e-6) {
        if (ox < b.minX || ox > b.maxX) continue;
      } else {
        const inv = 1 / dx;
        let t1 = (b.minX - ox) * inv;
        let t2 = (b.maxX - ox) * inv;
        let nSign = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nSign = 1; }
        if (t1 > tMin) { tMin = t1; nx = nSign; ny = 0; nz = 0; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }
      // Y slab
      if (Math.abs(dy) < 1e-6) {
        if (oy < b.minY || oy > b.maxY) continue;
      } else {
        const inv = 1 / dy;
        let t1 = (b.minY - oy) * inv;
        let t2 = (b.maxY - oy) * inv;
        let nSign = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nSign = 1; }
        if (t1 > tMin) { tMin = t1; nx = 0; ny = nSign; nz = 0; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }
      // Z slab
      if (Math.abs(dz) < 1e-6) {
        if (oz < b.minZ || oz > b.maxZ) continue;
      } else {
        const inv = 1 / dz;
        let t1 = (b.minZ - oz) * inv;
        let t2 = (b.maxZ - oz) * inv;
        let nSign = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nSign = 1; }
        if (t1 > tMin) { tMin = t1; nx = 0; ny = 0; nz = nSign; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (tMin >= 0 && tMin < bestT) {
        bestT = tMin;
        bestBox = b;
        bestNx = nx; bestNy = ny; bestNz = nz;
      }
    }

    return bestBox ? { dist: bestT, box: bestBox, nx: bestNx, ny: bestNy, nz: bestNz } : null;
  }

  const Player = {
    rig: null,
    mesh: null,
    smgObj: null,
    katanaObj: null,
    batObj: null,
    gunMuzzle: null,
    shadowDisc: null,
    dustPool: [],
    dustTimer: 0,

    pos: new THREE.Vector3(0, 0.2, 32),
    vel: new THREE.Vector3(0, 0, 0),
    facingYaw: 0,
    moveYaw: 0,

    hp: 100,
    maxHp: 100,
    alive: true,
    hitFlash: 0,
    regenDelay: 0,

    // Состояния паркура и динамический коллайдер
    grounded: false,
    onSlope: false,
    slopeDirDot: 0,
    wasGrounded: false,
    coyoteTimer: 0,
    jumpsLeft: 2,
    height: STAND_HEIGHT,
    targetHeight: STAND_HEIGHT,
    landSquash: 0,
    pinnedUnderCeiling: false,

    // Wall-Run
    wallRunning: false,
    wallNormal: new THREE.Vector3(),
    wallSide: 0,
    wallRunTimer: 0,
    wallJumpCooldown: 0,
    lastWallRef: null,

    // Slide
    sliding: false,
    slideTimer: 0,
    slideCooldown: 0,
    slideDir: new THREE.Vector3(0, 0, -1),

    // Vaulting (перемах с опорой рукой)
    vaultTimer: 0,
    vaultDuration: 0.36,
    vaultStart: new THREE.Vector3(),
    vaultEnd: new THREE.Vector3(),
    vaultPeakY: 0,

    // Mantling (зацеп двумя руками за край крыши и подтягивание)
    mantleTimer: 0,
    mantleDuration: 0.40,
    mantleStart: new THREE.Vector3(),
    mantleEnd: new THREE.Vector3(),

    // Air Dash
    dashCharges: 2,
    maxDashCharges: 2,
    dashCooldownTimer: 0,
    dashRechargeTime: 2.1,
    dashing: false,
    dashTimer: 0,
    dashDir: new THREE.Vector3(0, 0, -1),

    // Импульс (Momentum 0..1)
    momentum: 0,
    speed: 0,
    trickLabel: '',
    trickTimer: 0,
    animPhase: 0,
    invulnDashTimer: 0,

    // Ближний бой и отдача
    swingTimer: 0,
    swingDuration: 0.22,
    swingWeapon: 'katana',
    swingDir: 1,
    lungeTimer: 0,
    lungeVel: new THREE.Vector3(),
    meleeBtTimer: 0,
    boltKick: 0,
    equippedSlot: 'smg',
    stowedSecondaryType: null,

    isInParkourAction() {
      return this.wallRunning || this.sliding || this.dashing || this.vaultTimer > 0 || this.mantleTimer > 0 || !this.grounded;
    },

    isEvasive() {
      return this.wallRunning || this.sliding || this.dashing || this.vaultTimer > 0 || this.mantleTimer > 0 || this.lungeTimer > 0 || !this.grounded || this.speed > 13.5;
    },

    build(scene) {
      const Models = window.PulseGame.Models;
      this.rig = Models.buildCharacterRig('hero');
      this.mesh = this.rig.root;

      const smgObj = Models.buildSMG(false, false);
      smgObj.group.position.set(0.0, -0.02, 0.04);
      smgObj.group.rotation.set(-Math.PI / 2, 0, 0);
      this.rig.rightArm.hand.add(smgObj.group);
      this.smgObj = smgObj;
      this.gunMuzzle = smgObj.muzzle;

      const katanaObj = Models.buildKatana(0.95);
      katanaObj.position.set(0, -0.02, 0.0);
      katanaObj.rotation.set(-Math.PI / 2 + 0.14, 0, 0);
      katanaObj.visible = false;
      this.rig.rightArm.hand.add(katanaObj);
      this.katanaObj = katanaObj;

      const batObj = Models.buildBat(0.96, false);
      batObj.position.set(0, -0.02, 0.0);
      batObj.rotation.set(-Math.PI / 2 + 0.18, 0, 0);
      batObj.visible = false;
      this.rig.rightArm.hand.add(batObj);
      this.batObj = batObj;

      const shadowDisc = new THREE.Mesh(Models.geos.shadowDisc, Models.mats.shadowDiscMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      scene.add(shadowDisc);
      this.shadowDisc = shadowDisc;

      this.scene = scene;
      scene.add(this.mesh);
      this.applyCurrentSkins();
      this.reset();
    },

    applyCurrentSkins() {
      const G = window.PulseGame;
      const eco = G.Economy;
      const Models = G.Models;
      if (!eco || !Models) return;
      if (this.rig) Models.applyHeroSkin(this.rig, eco.equippedHero);
      if (this.smgObj) Models.applyWeaponSkin(this.smgObj, eco.equippedWeapon);
      if (this.katanaObj) Models.applyWeaponSkin(this.katanaObj, eco.equippedWeapon);
      if (this.batObj) Models.applyWeaponSkin(this.batObj, eco.equippedWeapon);
      if (this.rig) {
        if (this.rig.backSMG) Models.applyWeaponSkin(this.rig.backSMG, eco.equippedWeapon);
        if (this.rig.backKatana) Models.applyWeaponSkin(this.rig.backKatana, eco.equippedWeapon);
        if (this.rig.backBat) Models.applyWeaponSkin(this.rig.backBat, eco.equippedWeapon);
      }
    },

    setEquippedVisual(slot, secondaryType = null) {
      this.equippedSlot = slot || 'smg';
      if (secondaryType !== undefined && secondaryType !== null) {
        this.stowedSecondaryType = secondaryType;
      } else if (window.PulseGame.Weapon && window.PulseGame.Weapon.secondary) {
        this.stowedSecondaryType = window.PulseGame.Weapon.secondary.type;
      } else {
        this.stowedSecondaryType = null;
      }

      if (this.smgObj) this.smgObj.group.visible = this.equippedSlot === 'smg';
      if (this.katanaObj) this.katanaObj.visible = this.equippedSlot === 'katana';
      if (this.batObj) this.batObj.visible = this.equippedSlot === 'bat';

      if (this.rig) {
        if (this.rig.backSMG) this.rig.backSMG.visible = this.equippedSlot !== 'smg';
        if (this.rig.backKatana) {
          this.rig.backKatana.visible = this.equippedSlot === 'smg' && this.stowedSecondaryType === 'katana';
        }
        if (this.rig.backBat) {
          this.rig.backBat.visible = this.equippedSlot === 'smg' && this.stowedSecondaryType === 'bat';
        }
      }
    },

    kickBolt() {
      this.boltKick = 1.0;
    },

    getEjectionWorld() {
      const p = new THREE.Vector3();
      if (this.smgObj && this.smgObj.ejectionPort) {
        this.smgObj.ejectionPort.getWorldPosition(p);
      } else {
        p.copy(this.pos).add(new THREE.Vector3(0, 1.35, 0));
      }
      return p;
    },

    startSwing(weaponType, duration) {
      this.swingWeapon = weaponType;
      this.swingDuration = duration;
      this.swingTimer = duration;
      this.swingDir *= -1;
    },

    startLunge(dirVec, speed, duration, enableMeleeBt) {
      this.lungeVel.copy(dirVec).multiplyScalar(speed);
      this.lungeTimer = duration;
      this.invulnDashTimer = Math.max(this.invulnDashTimer, duration + 0.08);
      this.wallRunning = false;
      this.dashing = false;
      if (enableMeleeBt && window.PulseGame.TimeMode.mode === window.PulseGame.TimeMode.MODES.STANDARD) {
        this.meleeBtTimer = 0.55;
      }
    },

    reset() {
      const spawn = window.PulseGame.Arena.playerSpawns[0] || { x: 0, y: 0.2, z: 32 };
      this.pos.set(spawn.x, spawn.y, spawn.z);
      this.vel.set(0, 0, 0);
      this.facingYaw = spawn.yaw || 0;
      this.moveYaw = this.facingYaw;
      this.hp = this.maxHp;
      this.alive = true;
      this.grounded = false;
      this.wallRunning = false;
      this.sliding = false;
      this.dashing = false;
      this.pinnedUnderCeiling = false;
      this.vaultTimer = 0;
      this.mantleTimer = 0;
      this.jumpsLeft = 2;
      this.dashCharges = this.maxDashCharges;
      this.dashCooldownTimer = 0;
      this.momentum = 0;
      this.trickLabel = '';
      this.trickTimer = 0;
      this.hitFlash = 0;
      this.regenDelay = 0;
      this.lastWallRef = null;
      this.wallJumpCooldown = 0;
      this.slideTimer = 0;
      this.dashTimer = 0;
      this.swingTimer = 0;
      this.lungeTimer = 0;
      this.meleeBtTimer = 0;
      this.landSquash = 0;
      this.boltKick = 0;
      this.height = STAND_HEIGHT;
      this.targetHeight = STAND_HEIGHT;
      this.setEquippedVisual('smg', null);

      this.dustPool.forEach((d) => this.scene.remove(d.mesh));
      this.dustPool = [];
      this._updatePose(0, 0, 0.016, 0.016, { moveX: 0, moveY: 0, firing: false, ads: false });
    },

    triggerTrick(label, focusGain, momentumGain) {
      this.trickLabel = label;
      this.trickTimer = 1.25;
      if (focusGain > 0) window.PulseGame.TimeMode.addFocus(focusGain);
      if (momentumGain > 0) this.momentum = Math.min(1, this.momentum + momentumGain);
      if (window.PulseGame.Economy && window.PulseGame.getGameState && window.PulseGame.getGameState() === 'play') {
        window.PulseGame.Economy.rewardParkourTrick();
      }
    },

    takeDamage(dmg) {
      if (!this.alive || this.invulnDashTimer > 0) return;
      this.hp = Math.max(0, this.hp - dmg);
      this.hitFlash = 1.0;
      this.regenDelay = 3.2;
      window.PulseGame.AudioSys.playPlayerDamage();
      window.PulseGame.CamSys.addShake(0.28);
      if (this.hp <= 0) this.alive = false;
    },

    getAimPointWorld() {
      const p = new THREE.Vector3();
      if (this.gunMuzzle) this.gunMuzzle.getWorldPosition(p);
      else p.copy(this.pos).add(new THREE.Vector3(0, 1.35, 0));
      return p;
    },

    _spawnDust(pos, isSpark = false) {
      if (!this.scene || this.dustPool.length > 32) return;
      const baseMat = isSpark ? window.PulseGame.Models.mats.muzzleOuter : window.PulseGame.Models.mats.dustMat;
      const mat = baseMat.clone();
      const mesh = new THREE.Mesh(window.PulseGame.Models.geos.dust, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.35,
        pos.y + (isSpark ? 0.08 : 0.14),
        pos.z + (Math.random() - 0.5) * 0.35
      );
      mesh.scale.setScalar(isSpark ? 0.24 + Math.random() * 0.22 : 0.52 + Math.random() * 0.42);
      this.scene.add(mesh);
      this.dustPool.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * (isSpark ? 4.2 : 1.8),
          (isSpark ? 2.2 : 1.3) + Math.random() * 1.4,
          (Math.random() - 0.5) * (isSpark ? 4.2 : 1.8)
        ),
        life: isSpark ? 0.22 : 0.40,
        maxLife: isSpark ? 0.22 : 0.40
      });
    },

    _hasLowCeiling(Arena) {
      const r = PLAYER_RADIUS * 0.90;
      const minY = this.pos.y + SLIDE_HEIGHT + 0.05;
      const maxY = this.pos.y + STAND_HEIGHT + 0.05;
      for (let i = 0; i < Arena.colliders.length; i++) {
        const b = Arena.colliders[i];
        if (this.pos.x + r > b.minX && this.pos.x - r < b.maxX &&
            this.pos.z + r > b.minZ && this.pos.z - r < b.maxZ) {
          if (b.minY < maxY && b.maxY > minY) {
            return true;
          }
        }
      }
      return false;
    },

    update(scaledDt, rawDt, input, camYaw) {
      if (!this.alive) return;

      const Arena = window.PulseGame.Arena;
      const AudioSys = window.PulseGame.AudioSys;
      const TimeMode = window.PulseGame.TimeMode;
      const ts = TimeMode.timeScale;

      this.hitFlash = Math.max(0, this.hitFlash - rawDt * 4.5);
      this.trickTimer = Math.max(0, this.trickTimer - rawDt);
      this.wallJumpCooldown = Math.max(0, this.wallJumpCooldown - scaledDt);
      this.slideCooldown = Math.max(0, this.slideCooldown - scaledDt);
      this.invulnDashTimer = Math.max(0, this.invulnDashTimer - scaledDt);
      this.swingTimer = Math.max(0, this.swingTimer - rawDt);
      this.meleeBtTimer = Math.max(0, this.meleeBtTimer - rawDt);
      this.landSquash = Math.max(0, this.landSquash - rawDt * 4.8);
      this.boltKick = Math.max(0, this.boltKick - rawDt * 18.0);

      if (this.smgObj && this.smgObj.bolt) {
        this.smgObj.bolt.position.z = -0.14 + this.boltKick * 0.085;
      }

      if (this.regenDelay > 0) {
        this.regenDelay -= rawDt;
      } else if (this.hp < this.maxHp) {
        const regenRate = TimeMode.mode === TimeMode.MODES.HARDCORE ? 3.5 : 14;
        this.hp = Math.min(this.maxHp, this.hp + regenRate * rawDt);
      }

      if (this.dashCharges < this.maxDashCharges) {
        this.dashCooldownTimer += scaledDt;
        if (this.dashCooldownTimer >= this.dashRechargeTime) {
          this.dashCooldownTimer = 0;
          this.dashCharges++;
        }
      }

      const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
      const moveVec = new THREE.Vector3();
      moveVec.addScaledVector(fwd, input.moveY);
      moveVec.addScaledVector(right, input.moveX);
      const moveMag = Math.min(1, moveVec.length());
      if (moveMag > 0.001) moveVec.normalize();

      // ===== 1. Активный Vault (перемах через барьер) =====
      if (this.vaultTimer > 0) {
        this.vaultTimer = Math.max(0, this.vaultTimer - rawDt);
        const t = 1 - this.vaultTimer / this.vaultDuration;
        this.pos.lerpVectors(this.vaultStart, this.vaultEnd, t);
        this.pos.y = (1 - t) * this.vaultStart.y + t * this.vaultEnd.y + Math.sin(t * Math.PI) * 0.65;
        this.vel.set(
          (this.vaultEnd.x - this.vaultStart.x) / this.vaultDuration,
          0,
          (this.vaultEnd.z - this.vaultStart.z) / this.vaultDuration
        );
        this.height = damp(this.height, STAND_HEIGHT, 12, rawDt);
        this._updateDustPool(rawDt);
        this._updatePose(1.0, camYaw, scaledDt, rawDt, input);
        return;
      }

      // ===== 2. Активный Mantle (подтягивание двумя руками за край крыши) =====
      if (this.mantleTimer > 0) {
        this.mantleTimer = Math.max(0, this.mantleTimer - rawDt);
        const t = 1 - this.mantleTimer / this.mantleDuration;
        const easeY = 1 - (1 - t) * (1 - t);
        const easeXZ = t * t;
        this.pos.x = this.mantleStart.x + (this.mantleEnd.x - this.mantleStart.x) * easeXZ;
        this.pos.z = this.mantleStart.z + (this.mantleEnd.z - this.mantleStart.z) * easeXZ;
        this.pos.y = this.mantleStart.y + (this.mantleEnd.y - this.mantleStart.y) * easeY;
        this.vel.set(0, 0, 0);
        this.height = damp(this.height, STAND_HEIGHT, 12, rawDt);
        this._updateDustPool(rawDt);
        this._updatePose(0.5, camYaw, scaledDt, rawDt, input);
        return;
      }

      const katanaPassive = this.equippedSlot === 'katana' ? 1.20 : 1.0;
      const sprinting = moveMag > 0.72 && !input.ads;
      const momentumBoost = (1.0 + this.momentum * 0.58) * katanaPassive;
      const baseSpeed = sprinting ? 12.6 : 8.6;
      const targetSpeed = baseSpeed * moveMag * (this.wallRunning ? Math.max(1.22 * katanaPassive, momentumBoost) : momentumBoost);

      // ===== 3. Подкат / Воздушный рывок =====
      if (input.consumeSlideDash()) {
        if (this.grounded && !this.sliding && this.slideCooldown <= 0) {
          this.sliding = true;
          this.slideTimer = 0.78;
          this.slideCooldown = 0.24;
          if (moveMag > 0.1) this.slideDir.copy(moveVec);
          else this.slideDir.copy(fwd);
          const landingBonus = !this.wasGrounded ? 4.5 : 0;
          const slopeBonus = this.onSlope ? 5.5 : 0;
          const boostSpeed = Math.max(16.8, this.speed + 5.0) + landingBonus + slopeBonus;
          this.vel.x = this.slideDir.x * Math.min(25, boostSpeed);
          this.vel.z = this.slideDir.z * Math.min(25, boostSpeed);
          this.targetHeight = SLIDE_HEIGHT;
          AudioSys.playSlide(ts);
          this.triggerTrick(slopeBonus > 0 ? 'ПОДКАТ С УКЛОНА' : 'ПОДКАТ-БУСТ', 12, 0.22);
        } else if (!this.grounded && !this.dashing && this.dashCharges > 0) {
          this.dashCharges--;
          this.dashing = true;
          this.dashTimer = 0.19;
          this.invulnDashTimer = 0.22;
          this.wallRunning = false;
          if (moveMag > 0.1) this.dashDir.copy(moveVec);
          else this.dashDir.copy(fwd);
          this.vel.x = this.dashDir.x * 26.5;
          this.vel.z = this.dashDir.z * 26.5;
          this.vel.y = Math.max(this.vel.y * 0.2, 2.5);
          AudioSys.playDash(ts);
          window.PulseGame.CamSys.addShake(0.14);
          this.triggerTrick('РЫВОК В ВОЗДУХЕ', 14, 0.26);
        }
      }

      if (this.lungeTimer > 0) {
        this.lungeTimer -= rawDt;
        this.vel.copy(this.lungeVel);
        if (this.lungeTimer <= 0) {
          this.vel.x *= 0.45;
          this.vel.z *= 0.45;
        }
      } else if (this.sliding) {
        this.slideTimer -= scaledDt;
        this.pinnedUnderCeiling = this._hasLowCeiling(Arena);
        const drag = this.onSlope ? 0.28 : (this.pinnedUnderCeiling ? 0.55 : 1.75);
        this.vel.x -= this.vel.x * drag * scaledDt;
        this.vel.z -= this.vel.z * drag * scaledDt;
        this.vel.x += right.x * input.moveX * 9.0 * scaledDt;
        this.vel.z += right.z * input.moveX * 9.0 * scaledDt;

        // Под низкой балкой поддерживаем плавное скольжение, чтобы игрок не застрял
        const flatSpd = Math.hypot(this.vel.x, this.vel.z);
        if (this.pinnedUnderCeiling && flatSpd < 7.0) {
          const dirX = flatSpd > 0.1 ? this.vel.x / flatSpd : this.slideDir.x;
          const dirZ = flatSpd > 0.1 ? this.vel.z / flatSpd : this.slideDir.z;
          this.vel.x = dirX * 7.2;
          this.vel.z = dirZ * 7.2;
        }

        this.dustTimer -= scaledDt;
        if (this.dustTimer <= 0) {
          this.dustTimer = 0.036;
          // Пыль и искры летят прямо из-под передней скользящей ноги
          const fx = this.pos.x + this.slideDir.x * 0.65;
          const fz = this.pos.z + this.slideDir.z * 0.65;
          this._spawnDust({ x: fx, y: this.pos.y, z: fz }, false);
          if (Math.random() < 0.45) this._spawnDust({ x: fx, y: this.pos.y, z: fz }, true);
        }

        if (!this.pinnedUnderCeiling && (this.slideTimer <= 0 || Math.hypot(this.vel.x, this.vel.z) < 5.2)) {
          this.sliding = false;
          this.targetHeight = STAND_HEIGHT;
        }
      } else if (this.dashing) {
        this.dashTimer -= scaledDt;
        if (this.dashTimer <= 0) {
          this.dashing = false;
          this.vel.x *= 0.68;
          this.vel.z *= 0.68;
        }
      } else if (this.wallRunning) {
        this.wallRunTimer += scaledDt;
        TimeMode.addFocus(18 * rawDt);
        this.momentum = Math.min(1, this.momentum + 0.32 * scaledDt);
        const wallDir = new THREE.Vector3(-this.wallNormal.z, 0, this.wallNormal.x);
        if (wallDir.dot(fwd) < 0) wallDir.negate();
        const runSpd = Math.max(15.2 * katanaPassive, targetSpeed);
        this.vel.x = wallDir.x * runSpd;
        this.vel.z = wallDir.z * runSpd;
        this.vel.y = this.wallRunTimer < 0.72 ? 1.0 : Math.max(-2.6, this.vel.y - 4.5 * scaledDt);
        this.pos.x -= this.wallNormal.x * 1.2 * scaledDt;
        this.pos.z -= this.wallNormal.z * 1.2 * scaledDt;
      } else {
        const accel = this.grounded ? (sprinting ? 14.0 : 12.0) : 5.2;
        if (moveMag > 0.05) {
          this.vel.x += (moveVec.x * targetSpeed - this.vel.x) * Math.min(1, accel * scaledDt);
          this.vel.z += (moveVec.z * targetSpeed - this.vel.z) * Math.min(1, accel * scaledDt);
        } else if (this.grounded) {
          const friction = Math.min(1, 11.5 * scaledDt);
          this.vel.x *= (1 - friction);
          this.vel.z *= (1 - friction);
        }
      }

      // Плавное изменение высоты динамического коллайдера (1.80 ↔ 0.85)
      this.height = damp(this.height, this.targetHeight, 16, rawDt);

      // ===== 4. Прыжок =====
      if (input.consumeJump()) {
        if (this.wallRunning) {
          this.wallRunning = false;
          this.wallJumpCooldown = 0.24;
          this.jumpsLeft = 1;
          this.vel.x = this.wallNormal.x * 12.5 + fwd.x * 14.5;
          this.vel.z = this.wallNormal.z * 12.5 + fwd.z * 14.5;
          this.vel.y = 12.8;
          AudioSys.playJump('wall', ts);
          this.triggerTrick('ПРЫЖОК СО СТЕНЫ', 16, 0.30);
        } else if (this.grounded || this.coyoteTimer > 0) {
          if (this.sliding && this._hasLowCeiling(Arena)) {
            // Нельзя встать и прыгнуть прямо под низкой балкой!
          } else {
            this.grounded = false;
            this.coyoteTimer = 0;
            if (this.sliding) {
              this.sliding = false;
              this.targetHeight = STAND_HEIGHT;
              this.vel.x *= 1.12;
              this.vel.z *= 1.12;
              this.vel.y = 12.2;
              this.triggerTrick('СЛАЙД-ПРЫЖОК', 12, 0.22);
            } else {
              this.vel.y = 11.8;
            }
            this.jumpsLeft = 1;
            AudioSys.playJump('normal', ts);
          }
        } else if (this.jumpsLeft > 0) {
          this.jumpsLeft--;
          this.vel.y = 11.6;
          if (moveMag > 0.1) {
            const djSpd = Math.max(Math.hypot(this.vel.x, this.vel.z), 12.5);
            this.vel.x = moveVec.x * djSpd;
            this.vel.z = moveVec.z * djSpd;
          }
          AudioSys.playJump('double', ts);
          this.triggerTrick('ДВОЙНОЙ ПРЫЖОК', 8, 0.14);
        }
      }

      if (!this.wallRunning && !this.dashing) {
        this.vel.y -= GRAVITY * scaledDt;
        if (this.vel.y < -38) this.vel.y = -38;
      }

      this.wasGrounded = this.grounded;
      if (this.grounded) this.coyoteTimer = 0.14;
      else this.coyoteTimer = Math.max(0, this.coyoteTimer - scaledDt);

      // ===== 5. Multi-Raycast проверки паркура (до горизонтального шага) =====
      const probeDir = moveMag > 0.15 ? moveVec : fwd;
      this._checkMultiRaycastParkour(Arena, probeDir, moveMag, sprinting, AudioSys, ts);

      // ===== 6. Горизонтальный шаг + скольжение вдоль стен (Wall Sliding Collision) =====
      const prevY = this.pos.y;
      const preLandVy = this.vel.y;
      this.pos.x += this.vel.x * scaledDt;
      this.pos.z += this.vel.z * scaledDt;
      this._resolveHorizontalSlide(Arena);

      // ===== 7. Вертикальное разрешение (пол, потолок, рампы) =====
      this.pos.y += this.vel.y * scaledDt;
      this._resolveVertical(Arena, prevY);

      if (!this.wasGrounded && this.grounded && preLandVy < -6.5) {
        this.landSquash = Math.min(1.0, Math.abs(preLandVy) / 18);
        this._spawnDust(this.pos, false);
      }

      // ===== 8. Боковые лучи для Wall-Run =====
      this._checkWallRunRaycasts(Arena, input, AudioSys, ts);

      // ===== 9. Трамплины (Jump Pads) =====
      for (let i = 0; i < Arena.jumpPads.length; i++) {
        const pad = Arena.jumpPads[i];
        const dx = this.pos.x - pad.x;
        const dz = this.pos.z - pad.z;
        const dy = Math.abs(this.pos.y - pad.y);
        if (dy < 1.5 && dx * dx + dz * dz < pad.radius * pad.radius) {
          this.vel.y = pad.boostY;
          this.vel.x += pad.boostX;
          this.vel.z += pad.boostZ;
          this.grounded = false;
          this.wallRunning = false;
          this.jumpsLeft = 2;
          AudioSys.playJump('pad', ts);
          this.triggerTrick('ТРАМПЛИН', 18, 0.34);
        }
      }

      const lim = window.PulseGame.ARENA_HALF - 1.6;
      if (this.pos.x < -lim) { this.pos.x = -lim; if (this.vel.x < 0) this.vel.x = 0; }
      if (this.pos.x > lim) { this.pos.x = lim; if (this.vel.x > 0) this.vel.x = 0; }
      if (this.pos.z < -lim) { this.pos.z = -lim; if (this.vel.z < 0) this.vel.z = 0; }
      if (this.pos.z > lim) { this.pos.z = lim; if (this.vel.z > 0) this.vel.z = 0; }

      const killY = Arena.killY !== undefined ? Arena.killY : -14;
      if (this.pos.y < killY) {
        if (Arena.hasAbyss) {
          this.takeDamage(this.maxHp);
        } else {
          const sp = (Arena.playerSpawns && Arena.playerSpawns[0]) || { x: 0, y: 6.2, z: 0 };
          this.pos.set(sp.x, sp.y + 1.0, sp.z);
          this.vel.set(0, 0, 0);
        }
      }

      this.speed = Math.hypot(this.vel.x, this.vel.z);
      if (this.grounded && !this.sliding && this.speed < 10.5) {
        this.momentum = Math.max(0, this.momentum - 0.35 * scaledDt);
      }

      if (moveMag > 0.14) {
        this.moveYaw = Math.atan2(-moveVec.x, -moveVec.z);
      }
      const lowerTarget = this.sliding
        ? Math.atan2(-this.slideDir.x, -this.slideDir.z)
        : ((input.firing || input.ads || this.swingTimer > 0)
            ? camYaw
            : (moveMag > 0.14 ? this.moveYaw : this.facingYaw));
      this.facingYaw += wrapAngle(lowerTarget - this.facingYaw) * Math.min(1, rawDt * 14);

      this._updateDustPool(rawDt);
      this._updatePose(moveMag, camYaw, scaledDt, rawDt, input);
    },

    _updateDustPool(rawDt) {
      for (let i = this.dustPool.length - 1; i >= 0; i--) {
        const dp = this.dustPool[i];
        dp.life -= rawDt;
        dp.mesh.position.addScaledVector(dp.vel, rawDt);
        dp.mesh.material.opacity = Math.max(0, (dp.life / dp.maxLife) * 0.65);
        dp.mesh.scale.setScalar(dp.mesh.scale.x + rawDt * 1.2);
        if (dp.life <= 0) {
          this.scene.remove(dp.mesh);
          dp.mesh.material.dispose();
          this.dustPool.splice(i, 1);
        }
      }
    },

    /**
     * Multi-Raycast:
     * 1) Нижний луч (голень y+0.25): auto-step до 0.45 м
     * 2) Средний луч (пояс y+0.85): Vault через барьеры 0.5–1.25 м
     * 3) Верхний луч (голова/руки y+1.55): Mantle зацеп за край крыши/платформы
     */
    _checkMultiRaycastParkour(Arena, dir, moveMag, sprinting, AudioSys, ts) {
      if (moveMag < 0.25 || this.sliding || this.vaultTimer > 0 || this.mantleTimer > 0) return;
      const cols = Arena.colliders;

      // 1. Нижний луч (Auto-Step ступеньки до 0.45 м)
      if (this.grounded) {
        const lowHit = raycastColliders(cols, this.pos.x, this.pos.y + 0.22, this.pos.z, dir.x, 0, dir.z, PLAYER_RADIUS + 0.45);
        if (lowHit) {
          const stepH = lowHit.box.maxY - this.pos.y;
          if (stepH > 0.04 && stepH <= MAX_STEP_HEIGHT) {
            this.pos.y = lowHit.box.maxY + 0.02;
            return;
          }
        }
      }

      // 2. Средний луч (Vaulting через столы/барьеры 0.50–1.25 м)
      const midHit = raycastColliders(cols, this.pos.x, this.pos.y + 0.72, this.pos.z, dir.x, 0, dir.z, PLAYER_RADIUS + 0.78);
      if (midHit && midHit.box.vaultable && (sprinting || !this.grounded)) {
        const topH = midHit.box.maxY - this.pos.y;
        if (topH >= 0.48 && topH <= 1.32) {
          // Убеждаемся, что над барьером свободно (не низкие лазерные ворота!)
          const clearAbove = !raycastColliders(cols, this.pos.x, midHit.box.maxY + 0.9, this.pos.z, dir.x, 0, dir.z, PLAYER_RADIUS + 1.0);
          if (clearAbove) {
            this.vaultStart.copy(this.pos);
            const crossDist = Math.min(2.6, Math.max(1.8, (midHit.box.maxX - midHit.box.minX < midHit.box.maxZ - midHit.box.minZ
              ? midHit.box.maxX - midHit.box.minX
              : midHit.box.maxZ - midHit.box.minZ) + 1.15));
            this.vaultEnd.set(
              this.pos.x + dir.x * crossDist,
              Math.max(this.pos.y, midHit.box.maxY - 0.1),
              this.pos.z + dir.z * crossDist
            );
            this.vaultPeakY = midHit.box.maxY + 0.45;
            this.vaultTimer = this.vaultDuration;
            this.grounded = false;
            this.jumpsLeft = 1;
            AudioSys.playJump('normal', ts);
            this.triggerTrick('ПЕРЕМАХ · VAULT', 14, 0.24);
            return;
          }
        }
      }

      // 3. Верхний луч (Mantling — зацеп двумя руками за край крыши/платформы в воздухе)
      if (!this.grounded && this.vel.y > -14) {
        const chestHit = raycastColliders(cols, this.pos.x, this.pos.y + 1.15, this.pos.z, dir.x, 0, dir.z, PLAYER_RADIUS + 0.72);
        if (chestHit && chestHit.box.ledge !== false) {
          const topAboveFeet = chestHit.box.maxY - this.pos.y;
          if (topAboveFeet > 0.55 && topAboveFeet <= 2.35) {
            // Проверяем пустоту над краем крыши
            const headClear = !raycastColliders(
              cols,
              this.pos.x + dir.x * 0.4,
              chestHit.box.maxY + 0.9,
              this.pos.z + dir.z * 0.4,
              dir.x, 0, dir.z,
              0.8
            );
            if (headClear) {
              this.mantleStart.copy(this.pos);
              this.mantleEnd.set(
                this.pos.x + dir.x * (PLAYER_RADIUS + 0.78),
                chestHit.box.maxY + 0.04,
                this.pos.z + dir.z * (PLAYER_RADIUS + 0.78)
              );
              this.mantleTimer = this.mantleDuration;
              this.wallRunning = false;
              this.jumpsLeft = 1;
              AudioSys.playJump('wall', ts);
              this.triggerTrick('ЗАЦЕП · MANTLE', 16, 0.22);
            }
          }
        }
      }
    },

    /**
     * Честное AABB/Capsule горизонтальное разрешение со скольжением вдоль стен (Wall Sliding Collision).
     */
    _resolveHorizontalSlide(Arena) {
      const r = PLAYER_RADIUS;
      for (let i = 0; i < Arena.colliders.length; i++) {
        const b = Arena.colliders[i];
        // Учитываем текущую динамическую высоту коллайдера (1.80 стоя / 0.85 в подкате!)
        if (this.pos.y + this.height <= b.minY + 0.04 || this.pos.y >= b.maxY - 0.04) continue;

        const nearestX = Math.max(b.minX, Math.min(this.pos.x, b.maxX));
        const nearestZ = Math.max(b.minZ, Math.min(this.pos.z, b.maxZ));
        const dx = this.pos.x - nearestX;
        const dz = this.pos.z - nearestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < r * r) {
          // Низкие ступеньки до 0.45 м
          const topAboveFeet = b.maxY - this.pos.y;
          if (topAboveFeet > 0 && topAboveFeet <= MAX_STEP_HEIGHT) {
            this.pos.y = b.maxY + 0.01;
            continue;
          }

          let nx = 0, nz = 0, push = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            nz = dz / dist;
            push = r - dist;
          } else {
            const oxMin = Math.abs(this.pos.x - b.minX);
            const oxMax = Math.abs(b.maxX - this.pos.x);
            const ozMin = Math.abs(this.pos.z - b.minZ);
            const ozMax = Math.abs(b.maxZ - this.pos.z);
            const m = Math.min(oxMin, oxMax, ozMin, ozMax);
            if (m === oxMin) { nx = -1; push = oxMin + r; }
            else if (m === oxMax) { nx = 1; push = oxMax + r; }
            else if (m === ozMin) { nz = -1; push = ozMin + r; }
            else { nz = 1; push = ozMax + r; }
          }

          this.pos.x += nx * push;
          this.pos.z += nz * push;

          // Удаляем ТОЛЬКО компоненту скорости внутрь стены => плавное скольжение вдоль препятствия!
          const vDotN = this.vel.x * nx + this.vel.z * nz;
          if (vDotN < 0) {
            this.vel.x -= vDotN * nx;
            this.vel.z -= vDotN * nz;
          }
        }
      }
    },

    _resolveVertical(Arena, prevY) {
      let bestFloorY = Arena.hasAbyss ? (Arena.floorBaseY !== undefined ? Arena.floorBaseY : -999) : 0;
      let onSlopeNow = false;
      let slopeDot = 0;
      const r = PLAYER_RADIUS * 0.85;

      for (let i = 0; i < Arena.colliders.length; i++) {
        const b = Arena.colliders[i];
        if (this.pos.x + r > b.minX && this.pos.x - r < b.maxX &&
            this.pos.z + r > b.minZ && this.pos.z - r < b.maxZ) {
          if (prevY >= b.maxY - 0.35 && b.maxY > bestFloorY) {
            bestFloorY = b.maxY;
          } else if (this.pos.y + this.height > b.minY && prevY + this.height <= b.minY + 0.35 && this.vel.y > 0) {
            this.pos.y = b.minY - this.height;
            this.vel.y = 0;
          }
        }
      }

      for (let i = 0; i < Arena.ramps.length; i++) {
        const rm = Arena.ramps[i];
        if (this.pos.x >= rm.minX - 0.2 && this.pos.x <= rm.maxX + 0.2 &&
            this.pos.z >= rm.minZ - 0.2 && this.pos.z <= rm.maxZ + 0.2) {
          let t;
          if (rm.axis === 'z') {
            t = rm.dir > 0 ? (this.pos.z - rm.minZ) / (rm.maxZ - rm.minZ) : (rm.maxZ - this.pos.z) / (rm.maxZ - rm.minZ);
          } else {
            t = rm.dir > 0 ? (this.pos.x - rm.minX) / (rm.maxX - rm.minX) : (rm.maxX - this.pos.x) / (rm.maxX - rm.minX);
          }
          t = Math.max(0, Math.min(1, t));
          const rampY = rm.yLow + (rm.yHigh - rm.yLow) * t;
          if (rampY > bestFloorY && this.pos.y <= rampY + 0.8 && prevY >= rampY - 1.1) {
            bestFloorY = rampY;
            onSlopeNow = true;
            slopeDot = rm.dir * 0.42;
          }
        }
      }

      this.onSlope = onSlopeNow;
      this.slopeDirDot = slopeDot;
      if (this.pos.y <= bestFloorY + (onSlopeNow && this.vel.y <= 0 ? 0.3 : 0.02)) {
        this.pos.y = bestFloorY;
        this.vel.y = 0;
        this.grounded = true;
        this.wallRunning = false;
        this.lastWallRef = null;
        this.jumpsLeft = 2;
      } else {
        this.grounded = false;
      }
    },

    /**
     * Боковые лучи слева и справа для точного определения дистанции и нормали стены Wall-Run.
     */
    _checkWallRunRaycasts(Arena, input, AudioSys, ts) {
      if (this.grounded || this.dashing || this.wallJumpCooldown > 0 || input.moveY < 0.2) {
        this.wallRunning = false;
        return;
      }
      const rx = Math.cos(this.facingYaw);
      const rz = -Math.sin(this.facingYaw);
      const probeDist = PLAYER_RADIUS + 0.62;
      const py = this.pos.y + 1.05;
      const isWR = (b) => !!b.wallRun;

      const hitL = raycastColliders(Arena.colliders, this.pos.x, py, this.pos.z, -rx, 0, -rz, probeDist, isWR);
      const hitR = raycastColliders(Arena.colliders, this.pos.x, py, this.pos.z, rx, 0, rz, probeDist, isWR);

      let chosen = null;
      let side = 0;
      if (hitL && (!hitR || hitL.dist <= hitR.dist)) { chosen = hitL; side = -1; }
      else if (hitR) { chosen = hitR; side = 1; }

      if (chosen) {
        if (!this.wallRunning && chosen.box === this.lastWallRef && this.wallRunTimer > 0.2) return;
        const wasWR = this.wallRunning;
        this.wallRunning = true;
        this.wallNormal.set(chosen.nx, 0, chosen.nz);
        this.wallSide = side;
        this.lastWallRef = chosen.box;
        this.jumpsLeft = 2;
        if (!wasWR) {
          this.wallRunTimer = 0;
          AudioSys.playJump('wall', ts);
          this.triggerTrick('БЕГ ПО СТЕНЕ', 10, 0.20);
        }
      } else {
        this.wallRunning = false;
      }
    },

    /**
     * Полноценная суставная анимация (pelvis -> spine -> head, shoulder -> elbow, hip -> knee -> foot).
     * НИКАКОГО жесткого наклона всей модели на 45° — каждый сустав гнется анатомически верно!
     */
    _updatePose(moveMag, camYaw, scaledDt, rawDt, input) {
      if (!this.rig) return;
      const r = this.rig;
      const b = 15.0;

      this.mesh.position.copy(this.pos);
      this.mesh.rotation.y = this.facingYaw;

      const camPitch = window.PulseGame.CamSys ? window.PulseGame.CamSys.pitch : 0;
      const upperAimYaw = Math.max(-0.9, Math.min(0.9, wrapAngle(camYaw - this.facingYaw)));
      const hasSMG = this.equippedSlot === 'smg';

      // Знаки Three.js (персонаж лицом в -Z):
      // hip.x > 0 => нога ВПЕРЕД (-Z),     knee.x < 0 => голень НАЗАД (+Z)
      // spX > 0   => торс слегка НАЗАД,    spX < 0    => торс слегка ВПЕРЕД
      // hipLZ < 0 => левая нога вбок,      hipRZ > 0  => правая нога вбок
      let pelY = 0.96 - this.landSquash * 0.24;
      let pelTiltX = 0, pelTiltZ = 0;
      let spX = -this.landSquash * 0.30, spY = upperAimYaw * 0.72, spZ = 0;
      let headX = -camPitch * 0.50;

      let hipLX = 0, hipLZ = 0, hipRX = 0, hipRZ = 0;
      let kneeLX = -0.06, kneeRX = -0.06, footLX = 0, footRX = 0;
      let shLX = 0.25, shLY = 0, shLZ = -0.10, elLX = 0.45;
      let shRX = Math.PI / 2 + camPitch * 0.70, shRY = 0, shRZ = 0.0, elRX = 0.0;

      if (this.vaultTimer > 0) {
        // ===== VAULT: опора левой рукой, перемах ногами вбок =====
        const t = 1 - this.vaultTimer / Math.max(0.01, this.vaultDuration);
        const arc = Math.sin(t * Math.PI);
        pelY = 1.08 + arc * 0.14;
        pelTiltZ = 0.28 * arc;
        spX = -0.42;
        spY = -0.28 * arc;
        hipLX = 1.18; hipLZ = -0.35; kneeLX = -1.78;
        hipRX = 1.02; hipRZ = -0.20; kneeRX = -1.62;
        shLX = 0.65; shLZ = -0.22; elLX = 0.18; // Опорная рука на барьере!
        shRX = Math.PI / 2 - 0.18; elRX = 0.20;
      } else if (this.mantleTimer > 0) {
        // ===== MANTLE: обе руки цепляются за край крыши и подтягивают тело =====
        const t = 1 - this.mantleTimer / Math.max(0.01, this.mantleDuration);
        const pull = Math.min(1, t * 1.6);
        pelY = 0.90 + pull * 0.08;
        spX = -0.32 + pull * 0.24;
        shLX = 2.05 - pull * 1.35; shLZ = -0.18; elLX = 0.25 + pull * 0.65;
        shRX = 2.05 - pull * 1.35; shRZ = 0.18; elRX = 0.25 + pull * 0.65;
        hipLX = 0.92; kneeLX = -1.42;
        hipRX = 0.48; kneeRX = -1.12;
      } else if (this.sliding) {
        // ===== РЕАЛИСТИЧНЫЙ ПОДКАТ (НИКАКОГО наклона всей модели на 45°!) =====
        // Таз низко у самой земли, правая (ведущая) нога вытянута вперед, левая согнута «под себя»,
        // торс чуть откинут назад, левая рука балансирует сбоку, правая ровно держит оружие по прицелу!
        pelY = 0.34;
        pelTiltX = 0.08; // Минимальный естественный угол таза
        spX = 0.24;      // Легкий баланс корпуса назад
        spY = upperAimYaw * 0.78;
        headX = -camPitch * 0.48 - 0.18;

        // Правая ведущая нога вытянута вперед и чуть согнута в колене
        hipRX = 1.42;
        hipRZ = 0.08;
        kneeRX = -0.20;
        footRX = -0.34;

        // Левая опорная нога согнута назад/вбок «под себя»
        hipLX = 0.88;
        hipLZ = -0.52;
        kneeLX = -2.02;
        footLX = 0.45;

        // Левая рука отведена назад/в сторону для равновесия
        shLX = -0.45;
        shLZ = -0.62;
        elLX = 0.38;

        // Правая рука уверенно направляет оружие строго вперед по прицелу
        shRX = Math.PI / 2 - 0.24 + camPitch * 0.68;
        elRX = 0.16;
      } else if (this.wallRunning) {
        this.animPhase += scaledDt * 18;
        const s = Math.sin(this.animPhase);
        const c = Math.cos(this.animPhase);
        pelY = 0.98 + Math.abs(c) * 0.07;
        pelTiltZ = this.wallSide * 0.50;
        spX = -0.16;
        spZ = this.wallSide * -0.12;
        hipLX = s * 0.92; kneeLX = Math.min(-0.08, -Math.max(0, -s) * 1.15 - 0.12);
        hipRX = -s * 0.92; kneeRX = Math.min(-0.08, -Math.max(0, s) * 1.15 - 0.12);
        shLX = -s * 0.85; shLZ = -0.30; elLX = 0.72;
        shRX = Math.PI / 2 + camPitch * 0.65; elRX = 0.0;
      } else if (!this.grounded) {
        // ===== ПРЫЖОК, ГРУППИРОВКА В ВЕРХНЕЙ ТОЧКЕ И ПАДЕНИЕ =====
        const ascending = this.vel.y > 4.0;
        const apex = Math.abs(this.vel.y) <= 4.0;
        pelY = ascending ? 1.00 : 0.97;
        spX = ascending ? -0.12 : (apex ? -0.20 : 0.06);
        if (apex) {
          hipLX = 0.98; kneeLX = -1.48;
          hipRX = 0.82; kneeRX = -1.32;
        } else if (ascending) {
          hipLX = 0.92; kneeLX = -1.28; // Передняя нога вверх
          hipRX = -0.32; kneeRX = -0.22; // Толчковая нога выпрямлена назад
        } else {
          hipLX = 0.42; kneeLX = -0.68;
          hipRX = -0.12; kneeRX = -0.45;
        }
        shLX = hasSMG ? 1.05 : -0.38;
        shLY = hasSMG ? -0.38 : 0;
        shLZ = hasSMG ? 0.22 : -0.42;
        elLX = hasSMG ? 0.42 : 0.65;
        shRX = Math.PI / 2 + camPitch * 0.65; elRX = 0.0;
      } else if (moveMag > 0.08) {
        // ===== БЕГ / СПРИНТ с правильными коленями, локтями и двуручным хватом =====
        const cycleRate = 7.6 + this.speed * 0.72;
        this.animPhase += scaledDt * cycleRate;
        const s = Math.sin(this.animPhase);
        const c = Math.cos(this.animPhase);
        const amp = Math.min(1.0, this.speed / 12.0);
        const slopeIk = this.onSlope ? this.slopeDirDot * 0.36 : 0;

        pelY = 0.96 - this.landSquash * 0.22 + Math.abs(c) * 0.065 * amp;
        pelTiltZ = s * 0.055 * amp;
        spX = -0.10 - this.momentum * 0.16 - slopeIk * 0.28 - this.landSquash * 0.22;
        spY = upperAimYaw * 0.72 - s * 0.14 * amp;
        headX += 0.06 + Math.sin(this.animPhase * 2) * 0.02;

        hipLX = s * 0.86 * amp + slopeIk;
        hipRX = -s * 0.86 * amp + slopeIk;
        kneeLX = -Math.max(0.06, (-c * 0.74 + 0.56) * amp);
        kneeRX = -Math.max(0.06, (c * 0.74 + 0.56) * amp);
        footLX = -hipLX * 0.28 - slopeIk;
        footRX = -hipRX * 0.28 - slopeIk;

        if (hasSMG) {
          shRX = Math.PI / 2 - 0.08 + camPitch * 0.72;
          shRY = -0.06;
          elRX = 0.08;
          shLX = 1.08 + camPitch * 0.65;
          shLY = -0.44;
          shLZ = 0.28;
          elLX = 0.48;
        } else {
          shLX = -s * 0.82 * amp;
          shLZ = -0.14;
          elLX = 0.68;
          shRX = 1.22 + camPitch * 0.45 + c * 0.08;
          elRX = 0.35;
        }
      } else {
        // ===== БОЕВАЯ СТОЙКА С ДЫХАНИЕМ И АМОРТИЗАЦИЕЙ ПРИ ПРИЗЕМЛЕНИИ =====
        this.animPhase += rawDt * 2.2;
        const br = Math.sin(this.animPhase);
        pelY = 0.96 - this.landSquash * 0.26 + br * 0.015;
        kneeLX = -(this.landSquash * 1.02 + 0.08);
        kneeRX = -(this.landSquash * 1.02 + 0.08);
        hipLX = this.landSquash * 0.54;
        hipRX = this.landSquash * 0.54;

        if (hasSMG) {
          shRX = Math.PI / 2 - 0.06 + camPitch * 0.75;
          shRY = -0.06;
          elRX = 0.06;
          shLX = 1.06 + camPitch * 0.65;
          shLY = -0.44;
          shLZ = 0.28;
          elLX = 0.48;
        } else {
          shLX = 0.42; shLZ = -0.14; elLX = 0.55;
          shRX = 1.18 + camPitch * 0.45;
          elRX = 0.35;
        }
      }

      // Ближний бой: замах из-за плеча и скручивание корпуса
      if (this.swingTimer > 0) {
        const p = 1 - this.swingTimer / Math.max(0.01, this.swingDuration);
        const sweep = Math.sin(p * Math.PI);
        if (this.swingWeapon === 'katana') {
          spY += this.swingDir * (-0.58 + p * 1.22);
          shRY = this.swingDir * (-1.18 + p * 2.40);
          shRX = Math.PI / 2 + 0.12 - sweep * 0.32;
          shRZ = this.swingDir * -0.42;
          elRX = 0.05;
        } else {
          spY += -0.72 + p * 1.52;
          shRY = -1.35 + p * 2.75;
          shRX = Math.PI / 2 + 0.05;
          shRZ = -0.62;
          elRX = 0.08;
        }
      }

      // Плавное смешивание поз (lerp / damp ко ВСЕМ суставам!)
      r.pelvis.position.y = damp(r.pelvis.position.y, pelY, b, rawDt);
      r.pelvis.rotation.x = damp(r.pelvis.rotation.x, pelTiltX, b, rawDt);
      r.pelvis.rotation.z = damp(r.pelvis.rotation.z, pelTiltZ, b, rawDt);

      r.spine.rotation.x = damp(r.spine.rotation.x, spX, b, rawDt);
      r.spine.rotation.y = damp(r.spine.rotation.y, spY, b * 1.25, rawDt);
      r.spine.rotation.z = damp(r.spine.rotation.z, spZ, b, rawDt);

      r.head.rotation.x = damp(r.head.rotation.x, headX, b, rawDt);
      r.head.rotation.y = damp(r.head.rotation.y, upperAimYaw * 0.25, b * 1.25, rawDt);

      r.leftLeg.hip.rotation.x = damp(r.leftLeg.hip.rotation.x, hipLX, b, rawDt);
      r.leftLeg.hip.rotation.z = damp(r.leftLeg.hip.rotation.z, hipLZ, b, rawDt);
      r.rightLeg.hip.rotation.x = damp(r.rightLeg.hip.rotation.x, hipRX, b, rawDt);
      r.rightLeg.hip.rotation.z = damp(r.rightLeg.hip.rotation.z, hipRZ, b, rawDt);
      r.leftLeg.knee.rotation.x = damp(r.leftLeg.knee.rotation.x, kneeLX, b, rawDt);
      r.rightLeg.knee.rotation.x = damp(r.rightLeg.knee.rotation.x, kneeRX, b, rawDt);
      r.leftLeg.foot.rotation.x = damp(r.leftLeg.foot.rotation.x, footLX, b, rawDt);
      r.rightLeg.foot.rotation.x = damp(r.rightLeg.foot.rotation.x, footRX, b, rawDt);

      r.leftArm.shoulder.rotation.x = damp(r.leftArm.shoulder.rotation.x, shLX, b, rawDt);
      r.leftArm.shoulder.rotation.y = damp(r.leftArm.shoulder.rotation.y, shLY, b, rawDt);
      r.leftArm.shoulder.rotation.z = damp(r.leftArm.shoulder.rotation.z, shLZ, b, rawDt);
      r.leftArm.elbow.rotation.x = damp(r.leftArm.elbow.rotation.x, elLX, b, rawDt);

      const swingSpeed = this.swingTimer > 0 ? 32 : b;
      r.rightArm.shoulder.rotation.x = damp(r.rightArm.shoulder.rotation.x, shRX, swingSpeed, rawDt);
      r.rightArm.shoulder.rotation.y = damp(r.rightArm.shoulder.rotation.y, shRY, swingSpeed, rawDt);
      r.rightArm.shoulder.rotation.z = damp(r.rightArm.shoulder.rotation.z, shRZ, swingSpeed, rawDt);
      r.rightArm.elbow.rotation.x = damp(r.rightArm.elbow.rotation.x, elRX, swingSpeed, rawDt);

      // Живая физика развевающегося шарфа «Кровавого Ронина»
      if (r.scarfSegments && r.scarfSegments.length && r.activeSkinId === 'blood_ronin') {
        const t = performance.now() * 0.001;
        const speedNorm = Math.min(1.0, this.speed / 12.0);
        const airBoost = !this.grounded ? 0.35 : 0;
        const slideBoost = this.sliding ? 0.55 : 0;
        for (let i = 0; i < r.scarfSegments.length; i++) {
          const seg = r.scarfSegments[i];
          const wave = Math.sin(t * (6.0 + speedNorm * 9.0) - i * 0.95);
          const flutter = Math.cos(t * 4.5 - i * 0.8) * (0.06 + speedNorm * 0.10);
          const baseLift = i === 0
            ? (0.28 + speedNorm * 0.85 + airBoost + slideBoost)
            : (0.06 + speedNorm * 0.20 + wave * (0.14 + speedNorm * 0.22));
          seg.rotation.x = damp(seg.rotation.x, baseLift, 12, rawDt);
          seg.rotation.z = damp(seg.rotation.z, flutter, 10, rawDt);
        }
      }

      if (this.shadowDisc) {
        this.shadowDisc.position.set(this.pos.x, this.pos.y + 0.04, this.pos.z);
        const s = this.sliding ? 1.25 : (this.grounded ? 1.0 : 0.65);
        this.shadowDisc.scale.set(s, s, 1);
      }
    }
  };

  window.PulseGame.Player = Player;
})();
