/**
 * Модуль ИИ ботов с детализированными PBR-моделями (общие геометрии/материалы),
 * классами (Штурмовики, Снайперы, Melee Катана/Бита), процедурной анимацией шагов,
 * подсветкой зоны попадания и процедурной рэгдолл-анимацией смерти с импульсом!
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  function damp(cur, target, lambda, dt) {
    return cur + (target - cur) * Math.min(1, lambda * dt);
  }

  const Bots = {
    scene: null,
    list: [],
    ragdolls: [],
    kills: 0,
    score: 0,
    headshots: 0,
    _respawnQueue: [],

    init(scene) {
      this.scene = scene;
      this.list = [];
      this.ragdolls = [];
      this._respawnQueue = [];
      this.kills = 0;
      this.score = 0;
      this.headshots = 0;
    },

    reset() {
      this.list.forEach((b) => {
        this.scene.remove(b.group);
        if (b.laserLine) this.scene.remove(b.laserLine);
      });
      this.ragdolls.forEach((rg) => this.scene.remove(rg.group));
      this.list = [];
      this.ragdolls = [];
      this._respawnQueue = [];
      this.kills = 0;
      this.score = 0;
      this.headshots = 0;

      const spawns = window.PulseGame.Arena.botSpawns;
      for (let i = 0; i < Math.min(6, spawns.assault.length); i++) {
        let meleeType = null;
        if (i === 1) meleeType = 'katana';
        else if (i === 2) meleeType = 'bat';
        else if (i === 5) meleeType = Math.random() < 0.5 ? 'katana' : 'bat';
        this._spawnBot('assault', spawns.assault[i], meleeType);
      }
      for (let i = 0; i < Math.min(3, spawns.sniper.length); i++) {
        this._spawnBot('sniper', spawns.sniper[i], null);
      }
    },

    _spawnBot(type, spawn, forceMelee = null) {
      const Models = window.PulseGame.Models;
      const isSniper = type === 'sniper';
      let weaponDrop = forceMelee;
      if (!isSniper && weaponDrop === null && Math.random() < 0.38) {
        weaponDrop = Math.random() < 0.5 ? 'katana' : 'bat';
      }
      const isMelee = !isSniper && !!weaponDrop;

      const rigRole = isSniper
        ? 'sniper'
        : (isMelee ? (weaponDrop === 'katana' ? 'melee_katana' : 'melee_bat') : 'assault');

      const rig = Models.buildCharacterRig(rigRole);
      const group = rig.root;

      // Мягкая контактная тень под ногами (без тяжелых Shadow Maps)
      const shadowDisc = new THREE.Mesh(Models.geos.shadowDisc, Models.mats.shadowDiscMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.y = 0.03;
      group.add(shadowDisc);

      // Оружие в правой руке бота (rotation.x = -Math.PI/2 => ствол строго вперед -Z при shoulder.x + elbow.x = +90°)
      let heldWeapon = null;
      let muzzleObj = null;
      if (weaponDrop === 'katana') {
        heldWeapon = Models.buildKatana(0.95);
        heldWeapon.position.set(0, -0.02, 0.0);
        heldWeapon.rotation.set(-Math.PI / 2 + 0.14, 0, 0);
        rig.rightArm.hand.add(heldWeapon);
      } else if (weaponDrop === 'bat') {
        heldWeapon = Models.buildBat(0.96, true);
        heldWeapon.position.set(0, -0.02, 0.0);
        heldWeapon.rotation.set(-Math.PI / 2 + 0.16, 0, 0);
        rig.rightArm.hand.add(heldWeapon);
      } else {
        const gunObj = Models.buildSMG(isSniper, true);
        gunObj.group.position.set(0, -0.02, 0.04);
        gunObj.group.rotation.set(-Math.PI / 2, 0, 0);
        rig.rightArm.hand.add(gunObj.group);
        heldWeapon = gunObj.group;
        muzzleObj = gunObj.muzzle;
      }

      // Начальная боевая стойка рук (анатомически верные знаки суставов)
      if (isMelee) {
        rig.spine.rotation.x = -0.18;
        rig.leftArm.shoulder.rotation.x = 0.82;
        rig.leftArm.elbow.rotation.x = 0.88;
        rig.rightArm.shoulder.rotation.x = 1.24;
        rig.rightArm.elbow.rotation.x = 0.35;
      } else {
        rig.rightArm.shoulder.rotation.x = Math.PI / 2 - 0.06;
        rig.rightArm.shoulder.rotation.y = -0.06;
        rig.rightArm.elbow.rotation.x = 0.06;
        rig.leftArm.shoulder.rotation.x = 1.06;
        rig.leftArm.shoulder.rotation.y = -0.44;
        rig.leftArm.shoulder.rotation.z = 0.28;
        rig.leftArm.elbow.rotation.x = 0.48;
      }

      // Компактная полупрозрачная полоска HP над головой (скрыта до первого урона)
      if (!this._hpBgGeo) {
        this._hpBgGeo = new THREE.PlaneGeometry(0.84, 0.062);
        this._hpBgMat = new THREE.MeshBasicMaterial({
          color: 0x0a101d,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide
        });
        this._hpFillGeo = new THREE.PlaneGeometry(0.78, 0.044);
        this._hpFillGeo.translate(0.39, 0, 0);
      }

      const accentHex = isSniper ? 0xff1744 : (weaponDrop === 'katana' ? 0x00e5ff : (weaponDrop === 'bat' ? 0xff6d00 : 0xff5252));
      const hpGroup = new THREE.Group();
      hpGroup.position.set(0, 2.22, 0);
      hpGroup.visible = false;

      const hpBg = new THREE.Mesh(this._hpBgGeo, this._hpBgMat);
      hpGroup.add(hpBg);

      const hpFill = new THREE.Mesh(
        this._hpFillGeo,
        new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide
        })
      );
      hpFill.position.set(-0.39, 0, 0.008);
      hpGroup.add(hpFill);
      group.add(hpGroup);

      group.position.set(spawn.x, spawn.y, spawn.z);
      this.scene.add(group);

      let laserLine = null;
      if (isSniper) {
        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, -10)
        ]);
        const mat = new THREE.LineBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.75 });
        laserLine = new THREE.Line(geo, mat);
        laserLine.visible = false;
        this.scene.add(laserLine);
      }

      const maxHp = isSniper ? 75 : (isMelee ? 92 : 100);
      this.list.push({
        type,
        isSniper,
        isMelee,
        weaponDrop,
        rig,
        group,
        heldWeapon,
        muzzleObj,
        shadowDisc,
        hpGroup,
        hpBg,
        hpFill,
        hpDisplayRatio: 1.0,
        laserLine,
        spawn,
        hp: maxHp,
        maxHp,
        alive: true,
        hitFlashTimer: 0,
        flashed: false,
        patrolTarget: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
        patrolTimer: Math.random() * 2,
        shootCooldown: isSniper ? (1.8 + Math.random() * 1.4) : (0.65 + Math.random() * 0.9),
        burstLeft: 0,
        warned: false,
        hopVelY: 0,
        baseY: spawn.y,
        stunTimer: 0,
        animPhase: Math.random() * 6.28,
        movingSpeed: 0,
        swingAnim: 0,
        hitReactTimer: 0,
        hitReactZone: 'body',
        hitReactSide: 1,
        hasLOS: false
      });
    },

    findAimAssistTarget(origin, dir, maxConeSin) {
      let bestPoint = null;
      let bestScore = Infinity;

      for (let i = 0; i < this.list.length; i++) {
        const b = this.list[i];
        if (!b.alive) continue;
        const chest = new THREE.Vector3(b.group.position.x, b.group.position.y + 1.32, b.group.position.z);
        const to = chest.clone().sub(origin);
        const dist = to.length();
        if (dist > 85) continue;
        to.normalize();
        const dot = to.dot(dir);
        if (dot <= 0.9) continue;
        const angleDist = Math.sqrt(Math.max(0, 1 - dot * dot));
        if (angleDist < maxConeSin && angleDist < bestScore) {
          if (!this._isBlocked(origin, chest)) {
            bestScore = angleDist;
            bestPoint = chest;
          }
        }
      }
      return bestPoint;
    },

    findMeleeTarget(playerPos, camFwd, maxDist) {
      let best = null;
      let bestDist = maxDist;
      for (let i = 0; i < this.list.length; i++) {
        const b = this.list[i];
        if (!b.alive) continue;
        const to = new THREE.Vector3().subVectors(b.group.position, playerPos);
        const dist = to.length();
        if (dist > maxDist || Math.abs(to.y) > 4.2) continue;
        const flat = new THREE.Vector3(to.x, 0, to.z).normalize();
        if (flat.dot(camFwd) > 0.58 && dist < bestDist) {
          bestDist = dist;
          best = b;
        }
      }
      return best;
    },

    meleeConeHit(playerPos, camFwd, range, minDot) {
      const hits = [];
      for (let i = 0; i < this.list.length; i++) {
        const b = this.list[i];
        if (!b.alive) continue;
        const dx = b.group.position.x - playerPos.x;
        const dy = b.group.position.y - playerPos.y;
        const dz = b.group.position.z - playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > range || Math.abs(dy) > 3.2) continue;
        if (dist < 1.8) {
          hits.push(b);
          continue;
        }
        const dot = (dx * camFwd.x + dz * camFwd.z) / dist;
        if (dot >= minDot) hits.push(b);
      }
      return hits;
    },

    raycastHit(origin, dir, maxDist) {
      let best = null;
      let bestDist = maxDist;

      for (let i = 0; i < this.list.length; i++) {
        const b = this.list[i];
        if (!b.alive) continue;
        const p = b.group.position;

        const headCenter = new THREE.Vector3(p.x, p.y + 1.82, p.z);
        const th = this._raySphere(origin, dir, headCenter, 0.38);
        if (th !== null && th < bestDist) {
          bestDist = th;
          best = { bot: b, dist: th, point: origin.clone().addScaledVector(dir, th), isHeadshot: true };
          continue;
        }

        const bodyCenter = new THREE.Vector3(p.x, p.y + 1.08, p.z);
        const tb = this._raySphere(origin, dir, bodyCenter, 0.68);
        if (tb !== null && tb < bestDist) {
          bestDist = tb;
          best = { bot: b, dist: tb, point: origin.clone().addScaledVector(dir, tb), isHeadshot: false };
        }
      }
      return best;
    },

    _setBotFlash(bot, on) {
      if (bot.flashed === on) return;
      bot.flashed = on;
      const flashMat = window.PulseGame.Models.mats.botHitFlash;
      const list = bot.rig.flashableMeshes;
      for (let i = 0; i < list.length; i++) {
        list[i].mesh.material = on ? flashMat : list[i].origMat;
      }
    },

    damageBot(bot, dmg, isHeadshot, source = 'smg', knockDir = null, heavyKnock = false) {
      if (!bot.alive) return false;
      const finalDmg = isHeadshot ? dmg * 1.9 : dmg;
      bot.hp -= finalDmg;
      bot.hitFlashTimer = 0.095;
      bot.hitReactTimer = isHeadshot ? 0.24 : 0.18;
      bot.hitReactZone = isHeadshot ? 'head' : (Math.random() < 0.22 ? 'legs' : 'body');
      bot.hitReactSide = Math.random() < 0.5 ? -1 : 1;
      this._setBotFlash(bot, true);
      bot.hpGroup.visible = true;

      if (heavyKnock && bot.hp > 0) {
        bot.stunTimer = 0.85;
        if (knockDir) {
          bot.group.position.x += knockDir.x * 1.6;
          bot.group.position.z += knockDir.z * 1.6;
        }
      }

      if (bot.hp <= 0) {
        bot.alive = false;
        this._setBotFlash(bot, false);
        bot.hpGroup.visible = false;
        if (bot.shadowDisc) bot.shadowDisc.visible = false;
        if (bot.laserLine) this.scene.remove(bot.laserLine);

        // Дроп оружия с убитого melee-бота
        if (bot.weaponDrop) {
          window.PulseGame.Loot.spawnDrop(bot.weaponDrop, bot.group.position);
        }

        // Процедурный рэгдолл-импульс для КАЖДОГО убитого бота (от пули, катаны или Home Run битой!)
        const isHomeRun = source === 'bat' || heavyKnock;
        const player = window.PulseGame.Player;
        const impDir = knockDir
          ? knockDir.clone().setY(0).normalize()
          : new THREE.Vector3().subVectors(bot.group.position, player.pos).setY(0).normalize();

        const power = isHomeRun ? 28 : (isHeadshot ? 12 : (source === 'katana' ? 10 : 6.5));
        const upPower = isHomeRun ? 10.5 : (isHeadshot ? 4.8 : 2.8);

        this.ragdolls.push({
          rig: bot.rig,
          group: bot.group,
          vel: new THREE.Vector3(impDir.x * power, upPower, impDir.z * power),
          angVel: new THREE.Vector3(
            (isHomeRun ? 7 : 3.6) * (Math.random() < 0.5 ? 1 : -1),
            isHomeRun ? 11 : (Math.random() - 0.5) * 4,
            (Math.random() - 0.5) * (isHomeRun ? 8 : 3)
          ),
          floorY: bot.baseY,
          life: isHomeRun ? 2.4 : 1.7,
          canBowl: isHomeRun,
          grounded: false,
          hitIds: new Set()
        });

        const TimeMode = window.PulseGame.TimeMode;
        const cfg = TimeMode.getConfig();
        this.kills++;
        if (isHeadshot) this.headshots++;

        const basePoints = bot.isSniper ? 150 : (source === 'deflect' ? 200 : (source === 'bat' || source === 'katana' ? 140 : 100));
        const hsBonus = isHeadshot ? 50 : 0;
        this.score += (basePoints + hsBonus) * cfg.scoreMultiplier;

        if (window.PulseGame.Economy) {
          window.PulseGame.Economy.rewardKill(isHeadshot, source === 'bat' || source === 'katana');
        }

        if (cfg.focusOnKill > 0) TimeMode.addFocus(cfg.focusOnKill);

        this._respawnQueue.push({
          type: bot.type,
          spawn: bot.spawn,
          timer: 4.0
        });

        return true;
      }
      return false;
    },

    update(scaledDt, player, timeMode) {
      const cfg = timeMode.getConfig();
      const playerChest = new THREE.Vector3(
        player.pos.x,
        player.pos.y + (player.sliding ? 0.65 : 1.25),
        player.pos.z
      );

      // ===== Процедурные рэгдоллы (падение / отлет / Home Run боулинг!) =====
      for (let i = this.ragdolls.length - 1; i >= 0; i--) {
        const rg = this.ragdolls[i];
        rg.life -= scaledDt;

        if (!rg.grounded) {
          rg.vel.y -= 23 * scaledDt;
          rg.group.position.addScaledVector(rg.vel, scaledDt);
          rg.group.rotation.x += rg.angVel.x * scaledDt;
          rg.group.rotation.y += rg.angVel.y * scaledDt;
          rg.group.rotation.z += rg.angVel.z * scaledDt;

          // Свободная болтанка суставов в полете (живой рэгдолл-эффект!)
          const w = Math.sin(rg.life * 16) * 0.9;
          rg.rig.leftLeg.hip.rotation.x = w;
          rg.rig.rightLeg.hip.rotation.x = -w;
          rg.rig.leftLeg.knee.rotation.x = -0.65;
          rg.rig.rightLeg.knee.rotation.x = -0.45;
          rg.rig.leftArm.shoulder.rotation.x = -1.2 + w * 0.5;
          rg.rig.rightArm.shoulder.rotation.x = -0.8 - w * 0.5;

          // Столкновение Home Run с другими ботами
          if (rg.canBowl) {
            for (let j = 0; j < this.list.length; j++) {
              const other = this.list[j];
              if (!other.alive || rg.hitIds.has(other)) continue;
              if (rg.group.position.distanceTo(other.group.position) < 2.2) {
                rg.hitIds.add(other);
                const dir = rg.vel.clone().normalize();
                const killed = this.damageBot(other, 88, false, 'bat', dir, true);
                window.PulseGame.Weapon.spawnSparks(other.group.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xff6d00, 9);
                window.PulseGame.AudioSys.playBatHit(killed, timeMode.timeScale);
                window.PulseGame.HUD.showHitMarker(killed, false);
              }
            }
          }

          // Контакт с поверхностью
          if (!rg.canBowl && rg.group.position.y <= rg.floorY + 0.18 && rg.vel.y < 0) {
            rg.group.position.y = rg.floorY + 0.18;
            rg.vel.set(0, 0, 0);
            rg.grounded = true;
            rg.group.rotation.x = Math.PI / 2;
          }
        }

        if (rg.life <= 0 || rg.group.position.y < -18) {
          this.scene.remove(rg.group);
          this.ragdolls.splice(i, 1);
        }
      }

      // Очередь респауна
      for (let i = this._respawnQueue.length - 1; i >= 0; i--) {
        this._respawnQueue[i].timer -= scaledDt;
        if (this._respawnQueue[i].timer <= 0) {
          const item = this._respawnQueue.splice(i, 1)[0];
          this._spawnBot(item.type, item.spawn, null);
        }
      }

      const camPos = window.PulseGame.CamSys.camera
        ? window.PulseGame.CamSys.camera.position
        : playerChest;

      for (let i = this.list.length - 1; i >= 0; i--) {
        const b = this.list[i];
        if (!b.alive) {
          this.list.splice(i, 1);
          continue;
        }

        // Подсветка при попадании
        if (b.hitFlashTimer > 0) {
          b.hitFlashTimer -= scaledDt;
          if (b.hitFlashTimer <= 0) this._setBotFlash(b, false);
        }

        // Плавное уменьшение полоски здоровья, повернутой к камере
        if (b.hpGroup.visible) {
          b.hpGroup.lookAt(camPos);
          const targetRatio = Math.max(0.001, b.hp / b.maxHp);
          b.hpDisplayRatio = damp(b.hpDisplayRatio, targetRatio, 10, scaledDt);
          b.hpFill.scale.x = b.hpDisplayRatio;
        }

        if (b.stunTimer > 0) {
          b.stunTimer -= scaledDt;
          b.rig.spine.rotation.x = damp(b.rig.spine.rotation.x, 0.55, 14, scaledDt);
          continue;
        }

        const botEye = new THREE.Vector3(b.group.position.x, b.group.position.y + 1.55, b.group.position.z);
        const toPlayer = new THREE.Vector3().subVectors(playerChest, botEye);
        const dist = toPlayer.length();

        // Модель лицом в -Z => разворачиваем toward player
        const yaw = Math.atan2(-toPlayer.x, -toPlayer.z);
        b.group.rotation.y = yaw;

        const hasLOS = player.alive && dist < 95 && !this._isBlocked(botEye, playerChest);
        b.hasLOS = hasLOS;

        if (b.isSniper) {
          this._updateSniper(b, scaledDt, botEye, playerChest, hasLOS, player, cfg, timeMode);
        } else if (b.isMelee) {
          this._updateMeleeRusher(b, scaledDt, player, playerChest, dist, cfg, timeMode);
        } else {
          this._updateAssault(b, scaledDt, botEye, playerChest, hasLOS, dist, player, cfg, timeMode);
        }

        // Процедурная анимация бега, прицеливания и отшатывания (Hit Reaction) для ботов
        this._animateBotRig(b, scaledDt);
      }
    },

    _animateBotRig(b, dt) {
      const r = b.rig;
      const spd = b.movingSpeed;
      let spX = 0, spY = 0, headX = 0, kneeExtra = 0;

      if (spd > 0.2) {
        b.animPhase += dt * (5.2 + spd * 1.15);
        const s = Math.sin(b.animPhase);
        const c = Math.cos(b.animPhase);
        const amp = Math.min(1.0, spd / 8.0);
        // Работа бедер, коленей (назад < 0) и плеч/локтей в противоходе
        r.leftLeg.hip.rotation.x = damp(r.leftLeg.hip.rotation.x, s * 0.84 * amp, 12, dt);
        r.rightLeg.hip.rotation.x = damp(r.rightLeg.hip.rotation.x, -s * 0.84 * amp, 12, dt);
        r.leftLeg.knee.rotation.x = damp(r.leftLeg.knee.rotation.x, -Math.max(0.08, (-c * 0.74 + 0.48) * amp), 12, dt);
        r.rightLeg.knee.rotation.x = damp(r.rightLeg.knee.rotation.x, -Math.max(0.08, (c * 0.74 + 0.48) * amp), 12, dt);
        r.pelvis.position.y = damp(r.pelvis.position.y, 0.96 + Math.abs(c) * 0.045 * amp, 12, dt);
        spX = b.isMelee ? -0.22 : -0.07;

        if (b.isMelee) {
          r.leftArm.shoulder.rotation.x = damp(r.leftArm.shoulder.rotation.x, -s * 0.82 * amp, 12, dt);
          r.leftArm.elbow.rotation.x = damp(r.leftArm.elbow.rotation.x, 0.72, 12, dt);
        }
      } else {
        b.animPhase += dt * 2.0;
        r.leftLeg.hip.rotation.x = damp(r.leftLeg.hip.rotation.x, 0, 10, dt);
        r.rightLeg.hip.rotation.x = damp(r.rightLeg.hip.rotation.x, 0, 10, dt);
        r.leftLeg.knee.rotation.x = damp(r.leftLeg.knee.rotation.x, -0.08, 10, dt);
        r.rightLeg.knee.rotation.x = damp(r.rightLeg.knee.rotation.x, -0.08, 10, dt);
        r.pelvis.position.y = damp(r.pelvis.position.y, 0.96 + Math.sin(b.animPhase) * 0.015, 8, dt);
        spX = Math.sin(b.animPhase) * 0.03;
      }

      // Прицеливание (Ranged) или замах (Melee)
      if (b.isMelee) {
        if (b.swingAnim > 0) {
          b.swingAnim -= dt * 4.2;
          const p = 1 - Math.max(0, b.swingAnim);
          spY += -0.45 + p * 0.95;
          r.rightArm.shoulder.rotation.y = -1.2 + p * 2.4;
          r.rightArm.shoulder.rotation.x = Math.PI / 2;
          r.rightArm.elbow.rotation.x = 0.08;
        } else {
          r.rightArm.shoulder.rotation.y = damp(r.rightArm.shoulder.rotation.y, 0.12, 10, dt);
          r.rightArm.shoulder.rotation.x = damp(r.rightArm.shoulder.rotation.x, 1.24, 10, dt);
          r.rightArm.elbow.rotation.x = damp(r.rightArm.elbow.rotation.x, 0.35, 10, dt);
        }
      } else {
        const aimPitch = b.hasLOS ? Math.PI / 2 - 0.06 : Math.PI / 2 - 0.28;
        r.rightArm.shoulder.rotation.x = damp(r.rightArm.shoulder.rotation.x, aimPitch, 10, dt);
        r.rightArm.elbow.rotation.x = damp(r.rightArm.elbow.rotation.x, 0.06, 10, dt);
        r.leftArm.shoulder.rotation.x = damp(r.leftArm.shoulder.rotation.x, aimPitch - 0.44, 10, dt);
        r.leftArm.elbow.rotation.x = damp(r.leftArm.elbow.rotation.x, 0.48, 10, dt);
      }

      // Отшатывание при попадании пули (Hit Reaction по зоне тела!)
      if (b.hitReactTimer > 0) {
        b.hitReactTimer = Math.max(0, b.hitReactTimer - dt);
        const k = Math.min(1, b.hitReactTimer / 0.18);
        if (b.hitReactZone === 'head') {
          headX += 0.58 * k;
          spX += 0.18 * k;
        } else if (b.hitReactZone === 'legs') {
          kneeExtra = -0.52 * k;
          spX -= 0.22 * k;
        } else {
          spX += 0.36 * k;
          spY += b.hitReactSide * 0.42 * k;
        }
      }

      r.spine.rotation.x = damp(r.spine.rotation.x, spX, 14, dt);
      r.spine.rotation.y = damp(r.spine.rotation.y, spY, 14, dt);
      r.head.rotation.x = damp(r.head.rotation.x, headX, 16, dt);
      if (kneeExtra < 0) {
        r.leftLeg.knee.rotation.x += kneeExtra * 0.4;
        r.rightLeg.knee.rotation.x += kneeExtra * 0.4;
      }
    },

    _updateMeleeRusher(b, scaledDt, player, playerChest, dist, cfg, timeMode) {
      if (!player.alive) { b.movingSpeed = 0; return; }

      const dx = player.pos.x - b.group.position.x;
      const dz = player.pos.z - b.group.position.z;
      const flatDist = Math.hypot(dx, dz);

      if (flatDist > 1.9) {
        const speedVal = b.weaponDrop === 'katana' ? 8.6 : 7.2;
        b.movingSpeed = speedVal;
        const rushSpd = speedVal * scaledDt;
        const lim = window.PulseGame.ARENA_HALF - 2.2;
        const Arena = window.PulseGame.Arena;
        const nx = Math.max(-lim, Math.min(lim, b.group.position.x + (dx / flatDist) * rushSpd));
        const nz = Math.max(-lim, Math.min(lim, b.group.position.z + (dz / flatDist) * rushSpd));
        if (!Arena.hasAbyss || Arena.isOverSolid(nx, nz)) {
          b.group.position.x = nx;
          b.group.position.z = nz;
        } else {
          b.movingSpeed = 0;
        }

        if (b.group.position.y <= b.baseY + 0.05 && Math.random() < scaledDt * 0.9) {
          b.hopVelY = 7.4;
        }
      } else {
        b.movingSpeed = 0;
      }

      if (b.hopVelY !== 0 || b.group.position.y > b.baseY) {
        b.hopVelY -= 22 * scaledDt;
        b.group.position.y += b.hopVelY * scaledDt;
        if (b.group.position.y <= b.baseY) {
          b.group.position.y = b.baseY;
          b.hopVelY = 0;
        }
      }

      b.shootCooldown -= scaledDt;
      if (dist < 2.8 && Math.abs(player.pos.y - b.group.position.y) < 2.4 && b.shootCooldown <= 0) {
        b.shootCooldown = b.weaponDrop === 'katana' ? 0.78 : 1.05;
        b.swingAnim = 1.0;
        if (window.PulseGame.Weapon.isDeflectActive()) {
          window.PulseGame.AudioSys.playDeflect(timeMode.timeScale);
          window.PulseGame.Weapon.spawnSparks(playerChest, 0x00e5ff, 10);
          b.stunTimer = 0.9;
          player.triggerTrick('ПАРИРОВАНИЕ!', 18, 0.25);
        } else {
          const dmg = b.weaponDrop === 'katana' ? cfg.botAssaultDamage * 1.4 : cfg.botAssaultDamage * 1.85;
          player.takeDamage(dmg);
        }
      }
    },

    _updateAssault(b, scaledDt, botEye, playerChest, hasLOS, dist, player, cfg, timeMode) {
      b.patrolTimer -= scaledDt;
      if (b.patrolTimer <= 0) {
        b.patrolTimer = 1.6 + Math.random() * 1.8;
        const s = b.spawn;
        b.patrolTarget.set(
          s.minX + Math.random() * (s.maxX - s.minX),
          s.y,
          s.minZ + Math.random() * (s.maxZ - s.minZ)
        );
      }
      const dx = b.patrolTarget.x - b.group.position.x;
      const dz = b.patrolTarget.z - b.group.position.z;
      const pDist = Math.hypot(dx, dz);
      if (pDist > 0.3) {
        b.movingSpeed = 3.2;
        const spd = 3.2 * scaledDt;
        b.group.position.x += (dx / pDist) * Math.min(spd, pDist);
        b.group.position.z += (dz / pDist) * Math.min(spd, pDist);
      } else {
        b.movingSpeed = 0;
      }

      if (!hasLOS || dist > 62) return;

      b.shootCooldown -= scaledDt;
      if (b.shootCooldown <= 0) {
        const muzzle = new THREE.Vector3();
        if (b.muzzleObj) b.muzzleObj.getWorldPosition(muzzle);
        else muzzle.copy(botEye).add(new THREE.Vector3(0, -0.15, 0));

        const evasiveMult = player.isEvasive() ? 2.55 : 1.0;
        const spread = 0.085 * cfg.enemySpreadMult * evasiveMult;
        const aimDir = new THREE.Vector3().subVectors(playerChest, muzzle).normalize();
        aimDir.x += (Math.random() - 0.5) * spread;
        aimDir.y += (Math.random() - 0.5) * spread;
        aimDir.z += (Math.random() - 0.5) * spread;
        aimDir.normalize();

        const endPt = muzzle.clone().addScaledVector(aimDir, dist + 6);
        const Weapon = window.PulseGame.Weapon;
        Weapon.spawnTracer(muzzle, endPt, 0xff7043, 88, 1.15);
        window.PulseGame.AudioSys.playBotShoot(timeMode.timeScale, false);

        const playerRadius = player.sliding ? 0.52 : 0.72;
        if (this._closestPointDist(muzzle, endPt, playerChest) < playerRadius) {
          if (Weapon.isDeflectActive()) {
            Weapon.triggerDeflect(playerChest, cfg.botAssaultDamage * 2.5, timeMode, window.PulseGame.CamSys, this);
          } else {
            player.takeDamage(cfg.botAssaultDamage);
          }
        }

        if (b.burstLeft > 0) {
          b.burstLeft--;
          b.shootCooldown = 0.16;
        } else {
          b.burstLeft = 2;
          b.shootCooldown = 1.35 + Math.random() * 0.9;
        }
      }
    },

    _updateSniper(b, scaledDt, botEye, playerChest, hasLOS, player, cfg, timeMode) {
      b.movingSpeed = 0;
      if (!hasLOS) {
        b.laserLine.visible = false;
        b.warned = false;
        return;
      }

      b.shootCooldown -= scaledDt;
      b.laserLine.visible = true;

      const muzzle = new THREE.Vector3();
      if (b.muzzleObj) b.muzzleObj.getWorldPosition(muzzle);
      else muzzle.copy(botEye).add(new THREE.Vector3(0, -0.1, 0));

      const positions = b.laserLine.geometry.attributes.position.array;
      positions[0] = muzzle.x;
      positions[1] = muzzle.y;
      positions[2] = muzzle.z;
      positions[3] = playerChest.x;
      positions[4] = playerChest.y;
      positions[5] = playerChest.z;
      b.laserLine.geometry.attributes.position.needsUpdate = true;

      if (b.shootCooldown < 1.1) {
        if (!b.warned) {
          b.warned = true;
          window.PulseGame.AudioSys.playSniperWarning();
        }
        b.laserLine.material.opacity = 0.55 + Math.sin(b.shootCooldown * 28) * 0.4;
      } else {
        b.laserLine.material.opacity = 0.4;
      }

      if (b.shootCooldown <= 0) {
        b.shootCooldown = 2.6 + Math.random() * 1.1;
        b.warned = false;

        const evasiveMult = player.isEvasive() ? 3.2 : 1.0;
        const spread = 0.032 * cfg.enemySpreadMult * evasiveMult;
        const aimDir = new THREE.Vector3().subVectors(playerChest, muzzle).normalize();
        aimDir.x += (Math.random() - 0.5) * spread;
        aimDir.y += (Math.random() - 0.5) * spread;
        aimDir.z += (Math.random() - 0.5) * spread;
        aimDir.normalize();

        const endPt = muzzle.clone().addScaledVector(aimDir, 100);
        const Weapon = window.PulseGame.Weapon;
        Weapon.spawnTracer(muzzle, endPt, 0xff1744, 150, 2.2);
        window.PulseGame.AudioSys.playBotShoot(timeMode.timeScale, true);

        const hitRadius = player.sliding ? 0.55 : 0.78;
        if (this._closestPointDist(muzzle, endPt, playerChest) < hitRadius) {
          if (Weapon.isDeflectActive()) {
            Weapon.triggerDeflect(playerChest, 120, timeMode, window.PulseGame.CamSys, this);
          } else {
            player.takeDamage(cfg.botSniperDamage);
          }
        }
      }
    },

    _isBlocked(a, b) {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.01) return false;
      dir.normalize();
      const hit = window.PulseGame.Weapon._raycastArena(a, dir, len - 0.4);
      return hit !== null && hit.dist < len - 0.45;
    },

    _raySphere(origin, dir, center, radius) {
      const oc = new THREE.Vector3().subVectors(origin, center);
      const b = oc.dot(dir);
      const c = oc.dot(oc) - radius * radius;
      const disc = b * b - c;
      if (disc < 0) return null;
      const t = -b - Math.sqrt(disc);
      return t >= 0 ? t : null;
    },

    _closestPointDist(a, b, p) {
      const ab = new THREE.Vector3().subVectors(b, a);
      const ap = new THREE.Vector3().subVectors(p, a);
      const t = Math.max(0, Math.min(1, ap.dot(ab) / Math.max(0.0001, ab.lengthSq())));
      const closest = a.clone().addScaledVector(ab, t);
      return closest.distanceTo(p);
    }
  };

  window.PulseGame.Bots = Bots;
})();
