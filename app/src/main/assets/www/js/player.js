/**
 * Модуль игрока с детализированной иерархической PBR-моделью и процедурной системой анимаций + IK:
 * - Плавное смешивание поз (Animation Blending через lerp углов всех суставов с привязкой к deltaTime)
 * - Upper-Body Layer: ноги бегут по стику, пока торс, голова и руки с оружием смотрят в прицел камеры
 * - Динамическая IK-коррекция высоты стоп на уклонах (ramps)
 * - Отображение неактивного оружия на креплениях спины (ПП / Катана / Бита)
 * - Полный набор паркур-анимаций: бег, спринт, wall-run (28° наклон), подкат с опорой рукой и пылью,
 *   прыжок с группировкой, амортизация коленей при приземлении, скручивание корпуса в ближнем бою
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const GRAVITY = 28.0;
  const PLAYER_RADIUS = 0.48;
  const STAND_HEIGHT = 1.85;
  const SLIDE_HEIGHT = 0.90;

  function damp(cur, target, lambda, dt) {
    return cur + (target - cur) * Math.min(1, lambda * dt);
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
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

    pos: new THREE.Vector3(0, 0.1, 32),
    vel: new THREE.Vector3(0, 0, 0),
    facingYaw: 0,
    moveYaw: 0,

    hp: 100,
    maxHp: 100,
    alive: true,
    hitFlash: 0,
    regenDelay: 0,

    // Состояния паркура
    grounded: false,
    onSlope: false,
    slopeDirDot: 0,
    wasGrounded: false,
    coyoteTimer: 0,
    jumpsLeft: 2,
    height: STAND_HEIGHT,
    landSquash: 0, // Плавная амортизация коленей при приземлении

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
      return this.wallRunning || this.sliding || this.dashing || !this.grounded;
    },

    isEvasive() {
      return this.wallRunning || this.sliding || this.dashing || this.lungeTimer > 0 || !this.grounded || this.speed > 13.5;
    },

    build(scene) {
      const Models = window.PulseGame.Models;
      this.rig = Models.buildCharacterRig('hero');
      this.mesh = this.rig.root;

      // Оружие в правой кисти: rotation.x = -Math.PI/2!
      // При shoulder.x + elbow.x = +90° ствол ВСЕГДА направлен строго вперед (-Z), а прицел вверх (+Y)!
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

      // Мягкая контактная тень под ногами (общая геометрия и материал)
      const shadowDisc = new THREE.Mesh(Models.geos.shadowDisc, Models.mats.shadowDiscMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      scene.add(shadowDisc);
      this.shadowDisc = shadowDisc;

      this.scene = scene;
      scene.add(this.mesh);
      this.reset();
    },

    /**
     * Обновляет отображение активного оружия в руках И неактивного оружия на креплениях спины!
     */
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

      // Показываем неактивное оружие на спине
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

    _spawnDust(pos) {
      if (!this.scene || this.dustPool.length > 26) return;
      const mat = window.PulseGame.Models.mats.dustMat.clone();
      const mesh = new THREE.Mesh(window.PulseGame.Models.geos.dust, mat);
      mesh.position.set(pos.x + (Math.random() - 0.5) * 0.4, pos.y + 0.14, pos.z + (Math.random() - 0.5) * 0.4);
      mesh.scale.setScalar(0.55 + Math.random() * 0.45);
      this.scene.add(mesh);
      this.dustPool.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.8, 1.4 + Math.random() * 1.5, (Math.random() - 0.5) * 1.8),
        life: 0.42
      });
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
      this.landSquash = Math.max(0, this.landSquash - rawDt * 5.2);
      this.boltKick = Math.max(0, this.boltKick - rawDt * 18.0);

      // Отдача затвора ПП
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

      const katanaPassive = this.equippedSlot === 'katana' ? 1.20 : 1.0;
      const sprinting = moveMag > 0.72 && !input.ads;
      const momentumBoost = (1.0 + this.momentum * 0.58) * katanaPassive;
      const baseSpeed = sprinting ? 12.6 : 8.6;
      const targetSpeed = baseSpeed * moveMag * (this.wallRunning ? Math.max(1.22 * katanaPassive, momentumBoost) : momentumBoost);

      // Подкат / Воздушный рывок
      if (input.consumeSlideDash()) {
        if (this.grounded && !this.sliding && this.slideCooldown <= 0) {
          this.sliding = true;
          this.slideTimer = 0.72;
          this.slideCooldown = 0.25;
          if (moveMag > 0.1) this.slideDir.copy(moveVec);
          else this.slideDir.copy(fwd);
          const landingBonus = !this.wasGrounded ? 4.5 : 0;
          const slopeBonus = this.onSlope ? 5.5 : 0;
          const boostSpeed = Math.max(16.5, this.speed + 4.8) + landingBonus + slopeBonus;
          this.vel.x = this.slideDir.x * Math.min(25, boostSpeed);
          this.vel.z = this.slideDir.z * Math.min(25, boostSpeed);
          this.height = SLIDE_HEIGHT;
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
        const drag = this.onSlope ? 0.3 : 1.9;
        this.vel.x -= this.vel.x * drag * scaledDt;
        this.vel.z -= this.vel.z * drag * scaledDt;
        this.vel.x += right.x * input.moveX * 9.0 * scaledDt;
        this.vel.z += right.z * input.moveX * 9.0 * scaledDt;
        this.dustTimer -= scaledDt;
        if (this.dustTimer <= 0) {
          this.dustTimer = 0.04;
          this._spawnDust(this.pos);
        }
        if (this.slideTimer <= 0 || Math.hypot(this.vel.x, this.vel.z) < 5.2) {
          this.sliding = false;
          this.height = STAND_HEIGHT;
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
        this.vel.y = this.wallRunTimer < 0.7 ? 1.0 : Math.max(-2.6, this.vel.y - 4.5 * scaledDt);
        this.pos.x -= this.wallNormal.x * 1.4 * scaledDt;
        this.pos.z -= this.wallNormal.z * 1.4 * scaledDt;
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

      // Прыжок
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
          this.grounded = false;
          this.coyoteTimer = 0;
          if (this.sliding) {
            this.sliding = false;
            this.height = STAND_HEIGHT;
            this.vel.x *= 1.12;
            this.vel.z *= 1.12;
            this.vel.y = 12.2;
            this.triggerTrick('СЛАЙД-ПРЫЖОК', 12, 0.22);
          } else {
            this.vel.y = 11.8;
          }
          this.jumpsLeft = 1;
          AudioSys.playJump('normal', ts);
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

      const prevY = this.pos.y;
      const preLandVy = this.vel.y;
      this.pos.x += this.vel.x * scaledDt;
      this.pos.z += this.vel.z * scaledDt;
      this._resolveHorizontal(Arena, sprinting, AudioSys, ts);

      this.pos.y += this.vel.y * scaledDt;
      this._resolveVertical(Arena, prevY);

      // Мягкая амортизация коленями при приземлении
      if (!this.wasGrounded && this.grounded && preLandVy < -7) {
        this.landSquash = Math.min(1.0, Math.abs(preLandVy) / 20);
        this._spawnDust(this.pos);
      }

      this._checkWallRun(Arena, input, AudioSys, ts);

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
      if (this.pos.x < -lim) this.pos.x = -lim;
      if (this.pos.x > lim) this.pos.x = lim;
      if (this.pos.z < -lim) this.pos.z = -lim;
      if (this.pos.z > lim) this.pos.z = lim;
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

      // Направление ног (по вектору движения) и корпуса (плавно к прицелу камеры!)
      if (moveMag > 0.14) {
        this.moveYaw = Math.atan2(-moveVec.x, -moveVec.z);
      }
      const lowerTarget = (input.firing || input.ads || this.swingTimer > 0)
        ? camYaw
        : (moveMag > 0.14 ? this.moveYaw : this.facingYaw);
      this.facingYaw += wrapAngle(lowerTarget - this.facingYaw) * Math.min(1, rawDt * 13);

      // Обновление частиц пыли
      for (let i = this.dustPool.length - 1; i >= 0; i--) {
        const dp = this.dustPool[i];
        dp.life -= rawDt;
        dp.mesh.position.addScaledVector(dp.vel, rawDt);
        dp.mesh.material.opacity = Math.max(0, dp.life * 1.15);
        dp.mesh.scale.setScalar(dp.mesh.scale.x + rawDt * 1.4);
        if (dp.life <= 0) {
          this.scene.remove(dp.mesh);
          dp.mesh.material.dispose();
          this.dustPool.splice(i, 1);
        }
      }

      this._updatePose(moveMag, camYaw, scaledDt, rawDt, input);
    },

    _resolveHorizontal(Arena, sprinting, AudioSys, ts) {
      const r = PLAYER_RADIUS;
      for (let i = 0; i < Arena.colliders.length; i++) {
        const b = Arena.colliders[i];
        if (this.pos.y + this.height <= b.minY + 0.05 || this.pos.y >= b.maxY - 0.05) continue;

        const nearestX = Math.max(b.minX, Math.min(this.pos.x, b.maxX));
        const nearestZ = Math.max(b.minZ, Math.min(this.pos.z, b.maxZ));
        const dx = this.pos.x - nearestX;
        const dz = this.pos.z - nearestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < r * r) {
          const topAboveFeet = b.maxY - this.pos.y;
          if (b.vaultable && topAboveFeet > 0.15 && topAboveFeet <= 1.55 && (sprinting || !this.grounded)) {
            this.pos.y = b.maxY + 0.06;
            this.vel.y = Math.max(this.vel.y, 6.2);
            this.grounded = false;
            this.jumpsLeft = 1;
            AudioSys.playJump('normal', ts);
            this.triggerTrick('АВТО-ВОЛТ', 10, 0.18);
            continue;
          }
          if (b.ledge && topAboveFeet > 0.25 && topAboveFeet <= 2.15 && !this.grounded && this.vel.y > -12) {
            this.pos.y = b.maxY + 0.08;
            this.vel.y = Math.max(this.vel.y, 5.2);
            this.grounded = false;
            this.jumpsLeft = 1;
            AudioSys.playJump('wall', ts);
            this.triggerTrick('ПЕРЕЛАЗ', 10, 0.16);
            continue;
          }

          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = r - dist;
            this.pos.x += (dx / dist) * push;
            this.pos.z += (dz / dist) * push;
          } else {
            const ox = Math.min(Math.abs(this.pos.x - b.minX), Math.abs(b.maxX - this.pos.x));
            const oz = Math.min(Math.abs(this.pos.z - b.minZ), Math.abs(b.maxZ - this.pos.z));
            if (ox < oz) this.pos.x = Math.abs(this.pos.x - b.minX) < Math.abs(b.maxX - this.pos.x) ? b.minX - r : b.maxX + r;
            else this.pos.z = Math.abs(this.pos.z - b.minZ) < Math.abs(b.maxZ - this.pos.z) ? b.minZ - r : b.maxZ + r;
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

    _checkWallRun(Arena, input, AudioSys, ts) {
      if (this.grounded || this.dashing || this.wallJumpCooldown > 0 || input.moveY < 0.2) {
        this.wallRunning = false;
        return;
      }
      const probe = PLAYER_RADIUS + 0.48;
      let found = null;
      let foundNormal = null;

      for (let i = 0; i < Arena.colliders.length; i++) {
        const b = Arena.colliders[i];
        if (!b.wallRun) continue;
        if (this.pos.y + 0.3 > b.maxY || this.pos.y + this.height < b.minY + 0.8) continue;
        if (this.pos.z >= b.minZ + 0.2 && this.pos.z <= b.maxZ - 0.2) {
          if (Math.abs(this.pos.x - b.maxX) < probe) { found = b; foundNormal = new THREE.Vector3(1, 0, 0); break; }
          if (Math.abs(this.pos.x - b.minX) < probe) { found = b; foundNormal = new THREE.Vector3(-1, 0, 0); break; }
        }
        if (this.pos.x >= b.minX + 0.2 && this.pos.x <= b.maxX - 0.2) {
          if (Math.abs(this.pos.z - b.maxZ) < probe) { found = b; foundNormal = new THREE.Vector3(0, 0, 1); break; }
          if (Math.abs(this.pos.z - b.minZ) < probe) { found = b; foundNormal = new THREE.Vector3(0, 0, -1); break; }
        }
      }

      if (found && foundNormal) {
        if (!this.wallRunning && found === this.lastWallRef && this.wallRunTimer > 0.2) return;
        const wasWR = this.wallRunning;
        this.wallRunning = true;
        this.wallNormal.copy(foundNormal);
        const right = new THREE.Vector3(Math.cos(this.facingYaw), 0, -Math.sin(this.facingYaw));
        this.wallSide = right.dot(foundNormal) > 0 ? -1 : 1;
        this.lastWallRef = found;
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
     * Плавное процедурное смешивание анимаций всех суставов + IK-коррекция стоп + Upper-Body Aim Layer.
     */
    _updatePose(moveMag, camYaw, scaledDt, rawDt, input) {
      if (!this.rig) return;
      const r = this.rig;
      const b = 14.0; // Базовая скорость сглаживания (Animation Blending)

      this.mesh.position.copy(this.pos);
      this.mesh.rotation.y = this.facingYaw;

      const camPitch = window.PulseGame.CamSys ? window.PulseGame.CamSys.pitch : 0;
      const upperAimYaw = Math.max(-0.9, Math.min(0.9, wrapAngle(camYaw - this.facingYaw)));

      // Целевые углы для всех суставов (анатомически верная система знаков Three.js):
      // hip.x > 0 => нога вперед (-Z),   knee.x < 0 => голень назад (+Z)
      // shoulder.x > 0 => рука вперед,   elbow.x > 0 => предплечье вперед/вверх
      const hasSMG = this.equippedSlot === 'smg';
      let pelY = 0.96 - this.landSquash * 0.22;
      let pelTiltX = 0, pelTiltZ = 0;
      let spX = 0, spY = upperAimYaw * 0.72, spZ = 0;
      let headX = -camPitch * 0.50;

      let hipLX = 0, hipRX = 0, kneeLX = 0, kneeRX = 0, footLX = 0, footRX = 0;
      let shLX = 0.25, shLY = 0, shLZ = -0.10, elLX = 0.45;
      let shRX = Math.PI / 2 + camPitch * 0.70, shRY = 0, shRZ = 0.0, elRX = 0.0;

      if (this.sliding) {
        // ПОДКАТ: низкая посадка на одном колене с вытянутой вперед ногой
        pelY = 0.42;
        pelTiltX = 0.48;
        spX = 0.28;
        hipLX = 1.18; kneeLX = -0.12; footLX = -0.35; // Передняя нога вытянута
        hipRX = 0.35; kneeRX = -1.65; footRX = 0.25; // Задняя нога согнута
        shLX = 0.45; shLZ = -0.45; elLX = 0.15;      // Опора свободной рукой
        shRX = Math.PI / 2 - 0.18 + camPitch * 0.5; elRX = 0.18;
      } else if (this.wallRunning) {
        // WALL-RUN: выраженный наклон тела на 30° от стены и широкий шаг
        this.animPhase += scaledDt * 18;
        const s = Math.sin(this.animPhase);
        const c = Math.cos(this.animPhase);
        pelY = 0.98 + Math.abs(c) * 0.07;
        pelTiltZ = this.wallSide * 0.52; // ~30°
        spX = -0.16;
        spZ = this.wallSide * -0.10;
        hipLX = s * 0.92; kneeLX = Math.min(-0.08, -Math.max(0, -s) * 1.15 - 0.12);
        hipRX = -s * 0.92; kneeRX = Math.min(-0.08, -Math.max(0, s) * 1.15 - 0.12);
        // Свободная рука балансирует, правая уверенно держит оружие
        shLX = -s * 0.85; shLZ = -0.30; elLX = 0.72;
        shRX = Math.PI / 2 + camPitch * 0.65; elRX = 0.0;
      } else if (!this.grounded) {
        // ПРЫЖОК И ПАДЕНИЕ: группировка коленей назад и балансировка
        const ascending = this.vel.y > 0;
        pelY = ascending ? 1.00 : 0.97;
        spX = ascending ? -0.10 : 0.08;
        hipLX = ascending ? 0.68 : 0.35; kneeLX = ascending ? -1.15 : -0.68;
        hipRX = ascending ? 0.28 : -0.18; kneeRX = ascending ? -0.62 : -0.45;
        shLX = hasSMG ? 1.05 : -0.35;
        shLY = hasSMG ? -0.38 : 0;
        shLZ = hasSMG ? 0.22 : -0.42;
        elLX = hasSMG ? 0.42 : 0.65;
        shRX = Math.PI / 2 + camPitch * 0.65; elRX = 0.0;
      } else if (moveMag > 0.08) {
        // БЕГ / СПРИНТ: противоход рук, сгибание коленей НАЗАД, наклон корпуса + IK стоп на уклонах
        const cycleRate = 7.4 + this.speed * 0.72;
        this.animPhase += scaledDt * cycleRate;
        const s = Math.sin(this.animPhase);
        const c = Math.cos(this.animPhase);
        const amp = Math.min(1.0, this.speed / 12.0);
        const slopeIk = this.onSlope ? this.slopeDirDot * 0.36 : 0;

        pelY = 0.96 - this.landSquash * 0.20 + Math.abs(c) * 0.06 * amp;
        spX = -0.10 - this.momentum * 0.16 - slopeIk * 0.28;
        headX += 0.06 + Math.sin(this.animPhase * 2) * 0.02;

        // Ноги (hip.x > 0 вперед, knee.x < 0 назад!)
        hipLX = s * 0.82 * amp + slopeIk;
        hipRX = -s * 0.82 * amp + slopeIk;
        kneeLX = -Math.max(0.06, (-c * 0.72 + 0.55) * amp);
        kneeRX = -Math.max(0.06, (c * 0.72 + 0.55) * amp);
        footLX = -hipLX * 0.28 - slopeIk;
        footRX = -hipRX * 0.28 - slopeIk;

        if (hasSMG) {
          // ДВУРУЧНЫЙ ХВАТ ВИНТОВКИ (Two-Handed Grip):
          // Правая рука на рукояти/курке, левая поддерживает цевье спереди!
          shRX = Math.PI / 2 - 0.08 + camPitch * 0.72;
          shRY = -0.06;
          elRX = 0.08;
          shLX = 1.08 + camPitch * 0.65;
          shLY = -0.44;
          shLZ = 0.28;
          elLX = 0.48;
        } else {
          // С катаной/битой: активный противоход свободной рукой
          shLX = -s * 0.80 * amp;
          shLZ = -0.14;
          elLX = 0.68;
          shRX = 1.22 + camPitch * 0.45 + c * 0.08;
          elRX = 0.35;
        }
      } else {
        // БОЕВАЯ СТОЙКА С ДЫХАНИЕМ И ДВУРУЧНЫМ ХВАТОМ
        this.animPhase += rawDt * 2.2;
        const br = Math.sin(this.animPhase);
        pelY = 0.96 - this.landSquash * 0.22 + br * 0.015;
        kneeLX = -(this.landSquash * 0.90 + 0.08);
        kneeRX = -(this.landSquash * 0.90 + 0.08);
        hipLX = this.landSquash * 0.48;
        hipRX = this.landSquash * 0.48;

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

      // Ближний бой: замах из-за плеча и скручивание корпуса (Torso Twist)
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

      // Плавная интерполяция (Animation Blending) ко всем суставам
      r.pelvis.position.y = damp(r.pelvis.position.y, pelY, b, rawDt);
      r.pelvis.rotation.x = damp(r.pelvis.rotation.x, pelTiltX, b, rawDt);
      r.pelvis.rotation.z = damp(r.pelvis.rotation.z, pelTiltZ, b, rawDt);

      r.spine.rotation.x = damp(r.spine.rotation.x, spX, b, rawDt);
      r.spine.rotation.y = damp(r.spine.rotation.y, spY, b * 1.25, rawDt);
      r.spine.rotation.z = damp(r.spine.rotation.z, spZ, b, rawDt);

      r.head.rotation.x = damp(r.head.rotation.x, headX, b, rawDt);
      r.head.rotation.y = damp(r.head.rotation.y, upperAimYaw * 0.25, b * 1.25, rawDt);

      r.leftLeg.hip.rotation.x = damp(r.leftLeg.hip.rotation.x, hipLX, b, rawDt);
      r.rightLeg.hip.rotation.x = damp(r.rightLeg.hip.rotation.x, hipRX, b, rawDt);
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

      if (this.shadowDisc) {
        this.shadowDisc.position.set(this.pos.x, this.pos.y + 0.04, this.pos.z);
        const s = this.grounded ? 1.0 : 0.65;
        this.shadowDisc.scale.set(s, s, 1);
      }
    }
  };

  window.PulseGame.Player = Player;
})();
