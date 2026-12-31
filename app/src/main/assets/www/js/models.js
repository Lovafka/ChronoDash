/**
 * Централизованный модуль PBR-материалов, общих геометрий (BufferGeometry),
 * детализированного оружия и иерархических 3D-персонажей (Hero & Enemy Classes).
 *
 * Оптимизация под Android (60–120 FPS):
 * - Все общие MeshStandardMaterial и BufferGeometry создаются один раз и переиспользуются.
 * - Процедурные canvas-текстуры для потертого металла, дерева/карбона биты и обмотки рукояти.
 * - Четкая иерархия суставов: pelvis -> spine -> torso -> neck -> head,
 *   shoulder -> elbow -> hand, hip -> knee -> foot для плавных процедурных анимаций и IK.
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  function createWoodCarbonTexture(isCarbon) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (isCarbon) {
      ctx.fillStyle = '#202630';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 8) {
        for (let x = 0; x < 128; x += 8) {
          ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#2f3745' : '#181e26';
          ctx.fillRect(x, y, 8, 8);
        }
      }
    } else {
      ctx.fillStyle = '#b97b42';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 52, 22, 0.24)' : 'rgba(235, 185, 130, 0.16)';
        ctx.fillRect(0, Math.random() * 128, 128, 1.5 + Math.random() * 3.5);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function createBrushedMetalTexture(baseHex, scratchColor) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = scratchColor;
    ctx.lineWidth = 1;
    for (let i = 0; i < 55; i++) {
      const y = Math.random() * 128;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y + (Math.random() - 0.5) * 4);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  const Models = {
    mats: null,
    geos: null,

    init() {
      if (this.mats) return;

      const armorTexLight = createBrushedMetalTexture('#e2e8f0', 'rgba(110,130,155,0.28)');
      const armorTexDark = createBrushedMetalTexture('#2b3340', 'rgba(160,180,205,0.18)');
      const woodTex = createWoodCarbonTexture(false);
      const carbonTex = createWoodCarbonTexture(true);

      // ===== Пул переиспользуемых PBR-материалов =====
      this.mats = {
        // Главный герой
        heroSuit: new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.88, metalness: 0.08 }),
        heroArmor: new THREE.MeshStandardMaterial({ map: armorTexLight, color: 0xf1f5f9, roughness: 0.40, metalness: 0.52 }),
        heroArmorTrim: new THREE.MeshStandardMaterial({ color: 0x182334, roughness: 0.50, metalness: 0.62 }),
        heroVisor: new THREE.MeshStandardMaterial({ color: 0x061626, roughness: 0.08, metalness: 0.92, emissive: 0x00a8c8, emissiveIntensity: 0.65 }),
        neonCyan: new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.1 }),
        neonOrange: new THREE.MeshStandardMaterial({ color: 0xff6d00, emissive: 0xff6d00, emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1 }),
        neonRed: new THREE.MeshStandardMaterial({ color: 0xff1744, emissive: 0xff1744, emissiveIntensity: 1.8, roughness: 0.2, metalness: 0.1 }),

        // Боты
        botSuit: new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.92, metalness: 0.12 }),
        botArmorAssault: new THREE.MeshStandardMaterial({ map: armorTexDark, color: 0x3b4554, roughness: 0.48, metalness: 0.58 }),
        botArmorSniper: new THREE.MeshStandardMaterial({ map: armorTexDark, color: 0x222933, roughness: 0.62, metalness: 0.42 }),
        botCloak: new THREE.MeshStandardMaterial({ color: 0x1b212b, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide }),
        botArmorKatana: new THREE.MeshStandardMaterial({ map: armorTexDark, color: 0x1d3547, roughness: 0.36, metalness: 0.68 }),
        botArmorBat: new THREE.MeshStandardMaterial({ map: armorTexDark, color: 0x452d22, roughness: 0.45, metalness: 0.58 }),
        botHitFlash: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd080, emissiveIntensity: 2.2, roughness: 0.2 }),

        // Оружие
        gunMetal: new THREE.MeshStandardMaterial({ map: armorTexDark, color: 0x202733, roughness: 0.35, metalness: 0.78 }),
        gunBody: new THREE.MeshStandardMaterial({ color: 0x323d4e, roughness: 0.55, metalness: 0.42 }),
        gunAccent: new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00c8ff, emissiveIntensity: 1.1, roughness: 0.25 }),
        holoGlass: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide }),
        katanaSteel: new THREE.MeshStandardMaterial({ color: 0xe6f4ff, roughness: 0.12, metalness: 0.96 }),
        katanaWrap: new THREE.MeshStandardMaterial({ color: 0x141b26, roughness: 0.92, metalness: 0.08 }),
        tsubaGold: new THREE.MeshStandardMaterial({ color: 0xd4a445, roughness: 0.28, metalness: 0.85 }),
        batWood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.52, metalness: 0.08 }),
        batCarbon: new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.34, metalness: 0.42 }),
        batMetal: new THREE.MeshStandardMaterial({ color: 0xc8d2df, roughness: 0.28, metalness: 0.85 }),
        shellBrass: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.28, metalness: 0.92 }),
        muzzleCore: new THREE.MeshBasicMaterial({ color: 0xfff5c0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
        muzzleOuter: new THREE.MeshBasicMaterial({ color: 0xff8c00, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }),
        shieldEnergy: new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 1.4, transparent: true, opacity: 0.42, roughness: 0.1, side: THREE.DoubleSide }),
        shieldOrange: new THREE.MeshStandardMaterial({ color: 0xff6d00, emissive: 0xff6d00, emissiveIntensity: 1.4, transparent: true, opacity: 0.42, roughness: 0.1, side: THREE.DoubleSide }),
        dustMat: new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.55, depthWrite: false })
      };

      // ===== Общие BufferGeometry для снижения draw/memory overhead =====
      // Изогнутый клинок катаны (ExtrudeGeometry)
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, -0.042);
      bladeShape.quadraticCurveTo(0.75, -0.025, 1.42, 0.048);
      bladeShape.lineTo(1.56, 0.095);
      bladeShape.lineTo(1.40, 0.105);
      bladeShape.quadraticCurveTo(0.72, 0.055, 0, 0.045);
      bladeShape.closePath();
      const katanaBladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 1
      });
      katanaBladeGeo.rotateY(Math.PI / 2);
      katanaBladeGeo.translate(-0.011, 0, -0.04);

      // Профилированная бейсбольная бита (LatheGeometry)
      const batPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.058, 0.02),
        new THREE.Vector2(0.056, 0.06),
        new THREE.Vector2(0.032, 0.09),
        new THREE.Vector2(0.034, 0.44),
        new THREE.Vector2(0.045, 0.72),
        new THREE.Vector2(0.074, 1.04),
        new THREE.Vector2(0.080, 1.38),
        new THREE.Vector2(0.068, 1.50),
        new THREE.Vector2(0.0, 1.53)
      ];
      const batLatheGeo = new THREE.LatheGeometry(batPts, 12);
      batLatheGeo.rotateX(-Math.PI / 2);
      batLatheGeo.translate(0, 0, 0.28);

      this.geos = {
        katanaBlade: katanaBladeGeo,
        batBody: batLatheGeo,
        shell: new THREE.CylinderGeometry(0.018, 0.018, 0.07, 6),
        dust: new THREE.DodecahedronGeometry(0.22, 0)
      };
    },

    // ========== ОРУЖИЕ ==========

    /**
     * Детализированный пистолет-пулемет / штурмовая винтовка.
     * Возвращает { group, muzzle, bolt, ejectionPort }
     */
    buildSMG(isSniper = false, isEnemy = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();
      const scaleLen = isSniper ? 1.55 : 1.0;

      // Ствольная коробка
      const receiver = new THREE.Mesh(
        new THREE.BoxGeometry(0.095, 0.13, 0.42 * scaleLen),
        m.gunBody
      );
      receiver.position.set(0, 0.04, -0.18 * scaleLen);
      g.add(receiver);

      // Подвижный затвор (анимируется при выстреле!)
      const bolt = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.045, 0.14),
        m.batMetal
      );
      bolt.position.set(0.025, 0.06, -0.14);
      g.add(bolt);

      // Ствол и пламегаситель
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.026, 0.36 * scaleLen, 8),
        m.gunMetal
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.055, -0.52 * scaleLen);
      g.add(barrel);

      // Цевье
      const handguard = new THREE.Mesh(
        new THREE.BoxGeometry(0.088, 0.095, 0.24 * scaleLen),
        m.gunMetal
      );
      handguard.position.set(0, 0.035, -0.44 * scaleLen);
      g.add(handguard);

      // Приклад
      const stock = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.11, 0.24),
        m.gunMetal
      );
      stock.position.set(0, 0.015, 0.14);
      stock.rotation.x = 0.08;
      g.add(stock);

      // Пистолетная рукоять
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.075), m.katanaWrap);
      grip.position.set(0, -0.07, -0.02);
      grip.rotation.x = 0.28;
      g.add(grip);

      // Изогнутый магазин
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.20, 0.085), m.gunMetal);
      mag.position.set(0, -0.11, -0.22);
      mag.rotation.x = -0.18;
      g.add(mag);

      // Голографический прицел (или оптика у снайпера)
      if (isSniper) {
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.34, 10), m.gunMetal);
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.145, -0.22);
        g.add(scope);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), m.neonRed);
        lens.position.set(0, 0.145, -0.395);
        lens.rotation.y = Math.PI;
        g.add(lens);
      } else {
        const sightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.09), m.gunMetal);
        sightFrame.position.set(0, 0.125, -0.16);
        g.add(sightFrame);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.042), m.holoGlass);
        glass.position.set(0, 0.132, -0.16);
        g.add(glass);
        const holoDot = new THREE.Mesh(
          new THREE.SphereGeometry(0.008, 6, 6),
          isEnemy ? m.neonRed : m.neonCyan
        );
        holoDot.position.set(0, 0.132, -0.158);
        g.add(holoDot);

        // Тактический фонарь / ЛЦУ
        const tacLight = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 8), m.gunMetal);
        tacLight.rotation.x = Math.PI / 2;
        tacLight.position.set(-0.055, 0.02, -0.45);
        g.add(tacLight);
        const lightLens = new THREE.Mesh(new THREE.CircleGeometry(0.014, 8), isEnemy ? m.neonOrange : m.neonCyan);
        lightLens.position.set(-0.055, 0.02, -0.506);
        lightLens.rotation.y = Math.PI;
        g.add(lightLens);
      }

      // Неоновая планка вдоль корпуса
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.042, 0.018, 0.30 * scaleLen),
        isEnemy ? m.neonOrange : m.gunAccent
      );
      rail.position.set(0, 0.106, -0.26 * scaleLen);
      g.add(rail);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.055, -0.72 * scaleLen);
      g.add(muzzle);

      const ejectionPort = new THREE.Object3D();
      ejectionPort.position.set(0.06, 0.06, -0.14);
      g.add(ejectionPort);

      g.traverse((o) => {
        if (o.isMesh && !o.material.transparent) o.castShadow = true;
      });

      return { group: g, muzzle, bolt, ejectionPort };
    },

    /**
     * Изогнутая детализированная Катана с полированным клинком, цубой и светящейся кромкой.
     */
    buildKatana(scale = 1.0) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();

      // Изогнутый металлический клинок
      const blade = new THREE.Mesh(this.geos.katanaBlade, m.katanaSteel);
      blade.castShadow = true;
      g.add(blade);

      // Светящаяся неоновая режущая кромка вдоль изгиба
      const edgePts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        edgePts.push(new THREE.Vector3(0, -0.042 + t * t * 0.135, -0.04 - t * 1.48));
      }
      const edgeCurve = new THREE.CatmullRomCurve3(edgePts);
      const edgeGeo = new THREE.TubeGeometry(edgeCurve, 12, 0.012, 6, false);
      const edge = new THREE.Mesh(edgeGeo, m.neonCyan);
      g.add(edge);

      // Цуба (гарда)
      const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.024, 12), m.tsubaGold);
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.set(0, 0, -0.04);
      g.add(tsuba);

      // Рукоять (цука) с рельефными перехватами обмотки
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.36), m.katanaWrap);
      handle.position.set(0, 0, 0.16);
      g.add(handle);
      for (let i = 0; i < 5; i++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.066, 0.022), m.neonCyan);
        band.position.set(0, 0, 0.03 + i * 0.062);
        g.add(band);
      }

      // Касира (навершие)
      const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.072, 0.055), m.tsubaGold);
      pommel.position.set(0, 0, 0.35);
      g.add(pommel);

      g.scale.setScalar(scale);
      return g;
    },

    /**
     * Профилированная бейсбольная бита (LatheGeometry) с текстурой дерева/карбона,
     * металлическими кольцами и обмоткой на рукояти.
     */
    buildBat(scale = 1.0, useCarbon = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();

      const body = new THREE.Mesh(this.geos.batBody, useCarbon ? m.batCarbon : m.batWood);
      body.castShadow = true;
      g.add(body);

      // Обмотка на рукояти
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.34, 10), m.katanaWrap);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 0, 0.02);
      g.add(grip);

      // Металлические усиливающие кольца + оранжевый неон
      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.079, 0.09, 12), m.batMetal);
      band1.rotation.x = Math.PI / 2;
      band1.position.set(0, 0, -0.95);
      g.add(band1);

      const glowRing = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.083, 0.11, 12), m.neonOrange);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.set(0, 0, -1.07);
      g.add(glowRing);

      const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.081, 0.06, 12), m.batMetal);
      band2.rotation.x = Math.PI / 2;
      band2.position.set(0, 0, -1.17);
      g.add(band2);

      g.scale.setScalar(scale);
      return g;
    },

    // ========== ИЕРАРХИЧЕСКАЯ МОДЕЛЬ ПЕРСОНАЖА ==========

    /**
     * Создает полную составную модель с суставами:
     * root -> pelvis -> (spine -> chest -> neck -> head,
     *                    shoulderL -> elbowL -> handL,
     *                    shoulderR -> elbowR -> handR),
     *                   (hipL -> kneeL -> footL,
     *                    hipR -> kneeR -> footR)
     *
     * role: 'hero' | 'assault' | 'sniper' | 'melee_katana' | 'melee_bat'
     */
    buildCharacterRig(role = 'hero') {
      this.init();
      const m = this.mats;
      const isHero = role === 'hero';
      const isSniper = role === 'sniper';
      const isKatana = role === 'melee_katana';
      const isBat = role === 'melee_bat';
      const isMelee = isKatana || isBat;

      const matSuit = isHero ? m.heroSuit : m.botSuit;
      const matArmor = isHero
        ? m.heroArmor
        : (isSniper ? m.botArmorSniper : (isKatana ? m.botArmorKatana : (isBat ? m.botArmorBat : m.botArmorAssault)));
      const matTrim = isHero ? m.heroArmorTrim : m.botSuit;
      const matAccent = isHero
        ? m.neonCyan
        : (isSniper ? m.neonRed : (isKatana ? m.neonCyan : m.neonOrange));
      const matKneeAccent = isHero ? m.neonOrange : matAccent;

      const root = new THREE.Group();

      // ТАЗ (pelvis) — центр массы
      const pelvis = new THREE.Group();
      pelvis.position.y = 0.96;
      root.add(pelvis);

      const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.18, 0.26), matSuit);
      pelvis.add(pelvisMesh);

      // Тактический пояс и кобура
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.085, 0.29), matTrim);
      belt.position.y = 0.06;
      pelvis.add(belt);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.065, 0.04), matAccent);
      buckle.position.set(0, 0.06, -0.15);
      pelvis.add(buckle);
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.19, 0.14), matTrim);
      holster.position.set(0.24, -0.06, 0.02);
      pelvis.add(holster);

      // ВЕРХНЯЯ ЧАСТЬ ТЕЛА (spine — отдельно крутится к прицелу!)
      const spine = new THREE.Group();
      spine.position.y = 0.12;
      pelvis.add(spine);

      // Торс (талия + грудная броня + разгрузка)
      const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.26, 0.24), matSuit);
      abdomen.position.y = 0.13;
      spine.add(abdomen);

      const chest = new THREE.Mesh(
        new THREE.BoxGeometry(isSniper ? 0.44 : (isMelee ? 0.50 : 0.46), 0.36, 0.30),
        matArmor
      );
      chest.position.y = 0.38;
      spine.add(chest);

      // Разгрузочный жилет / бронеплита + индикатор
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.34), matTrim);
      plate.position.y = 0.40;
      spine.add(plate);

      const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.04), matAccent);
      chestCore.position.set(0, 0.44, -0.175);
      spine.add(chestCore);

      // Спинной джетпак/крепеж (у героя — с отображением НЕАКТИВНОГО оружия!)
      const backPack = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.32, 0.15), matTrim);
      backPack.position.set(0, 0.39, 0.20);
      spine.add(backPack);

      const packLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.04), matAccent);
      packLight.position.set(0, 0.44, 0.285);
      spine.add(packLight);

      // Снайперский плащ / капюшон
      if (isSniper) {
        const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.72, 0.04), m.botCloak);
        cloak.position.set(0, 0.08, 0.25);
        cloak.rotation.x = 0.16;
        spine.add(cloak);
      }

      // Крепления неактивного оружия на спине героя
      let backSMG = null;
      let backKatana = null;
      let backBat = null;
      if (isHero) {
        backSMG = this.buildSMG(false, false).group;
        backSMG.scale.setScalar(0.84);
        backSMG.position.set(-0.08, 0.38, 0.30);
        backSMG.rotation.set(0.45, Math.PI / 2, 0.92);
        backSMG.visible = false;
        spine.add(backSMG);

        backKatana = this.buildKatana(0.76);
        backKatana.position.set(0.14, 0.18, 0.28);
        backKatana.rotation.set(-0.78, Math.PI, 0.55);
        backKatana.visible = false;
        spine.add(backKatana);

        backBat = this.buildBat(0.76, false);
        backBat.position.set(-0.14, 0.16, 0.28);
        backBat.rotation.set(-0.75, Math.PI, -0.55);
        backBat.visible = false;
        spine.add(backBat);
      }

      // ШЕЯ и ГОЛОВА
      const neck = new THREE.Group();
      neck.position.set(0, 0.57, 0);
      spine.add(neck);

      const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.12, 8), matSuit);
      neckMesh.position.y = 0.05;
      neck.add(neckMesh);

      const head = new THREE.Group();
      head.position.set(0, 0.11, 0);
      neck.add(head);

      const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.29, 0.30), isHero ? matArmor : matArmor);
      helmet.position.y = 0.13;
      head.add(helmet);

      if (isHero) {
        // Футуристический глянцевый визор + неоновая полоса
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.11, 0.10), m.heroVisor);
        visor.position.set(0, 0.14, -0.12);
        head.add(visor);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.04), m.neonCyan);
        strip.position.set(0, 0.15, -0.162);
        head.add(strip);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.26), m.neonOrange);
        crest.position.set(0, 0.29, 0.02);
        head.add(crest);
      } else if (isSniper) {
        // Капюшон + светящийся оптический монокуляр
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.33, 0.34), m.botCloak);
        hood.position.set(0, 0.15, 0.03);
        head.add(hood);
        const mono = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 10), m.neonRed);
        mono.rotation.x = Math.PI / 2;
        mono.position.set(-0.06, 0.14, -0.17);
        head.add(mono);
      } else if (isMelee) {
        // Агрессивный щелевой визор
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), matAccent);
        slit.position.set(0, 0.14, -0.145);
        head.add(slit);
      } else {
        // Штурмовик: два светящихся окуляра
        [-0.065, 0.065].forEach((ox) => {
          const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.05), m.neonOrange);
          eye.position.set(ox, 0.145, -0.145);
          head.add(eye);
        });
      }

      // ===== РУКИ (плечо -> локоть -> кисть) =====
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.30, 0.49, 0);
        spine.add(shoulder);

        // Наплечник (увеличен у Melee-бойцов!)
        const padSize = isMelee ? [0.22, 0.17, 0.24] : [0.17, 0.13, 0.20];
        const pad = new THREE.Mesh(new THREE.BoxGeometry(...padSize), matArmor);
        pad.position.set(side * 0.02, 0.03, 0);
        pad.rotation.z = side * -0.22;
        shoulder.add(pad);
        const padTrim = new THREE.Mesh(new THREE.BoxGeometry(padSize[0] * 0.9, 0.028, padSize[2] * 0.95), matAccent);
        padTrim.position.set(side * 0.02, 0.08, 0);
        padTrim.rotation.z = side * -0.22;
        shoulder.add(padTrim);

        // Плечо (upper arm)
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.30, 0.115), matSuit);
        upper.position.y = -0.14;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.29;
        shoulder.add(elbow);

        // Предплечье + щиток
        const fore = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.27, 0.105), matArmor);
        fore.position.y = -0.13;
        elbow.add(fore);

        // Энерго-щиток на левом предплечье у Melee-ботов
        if (isMelee && side === -1) {
          const eShield = new THREE.Mesh(
            new THREE.BoxGeometry(0.035, 0.34, 0.22),
            isKatana ? m.shieldEnergy : m.shieldOrange
          );
          eShield.position.set(-0.085, -0.14, -0.02);
          elbow.add(eShield);
        }

        const hand = new THREE.Group();
        hand.position.y = -0.27;
        elbow.add(hand);

        const glove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.095, 0.10), matTrim);
        hand.add(glove);

        return { shoulder, elbow, hand };
      };

      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      // ===== НОГИ (бедро -> колено -> ступня) =====
      const makeLeg = (side) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.145, -0.06, 0);
        pelvis.add(hip);

        // Бедро
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.17), matSuit);
        thigh.position.y = -0.21;
        hip.add(thigh);

        // Бронированный щиток бедра
        const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.045), matArmor);
        thighPlate.position.set(side * 0.02, -0.20, -0.09);
        hip.add(thighPlate);

        const knee = new THREE.Group();
        knee.position.y = -0.43;
        hip.add(knee);

        // Наколенник
        const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.11, 0.07), matKneeAccent);
        kneePad.position.set(0, 0.0, -0.09);
        knee.add(kneePad);

        // Голень
        const shin = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.40, 0.145), matArmor);
        shin.position.y = -0.20;
        knee.add(shin);

        const foot = new THREE.Group();
        foot.position.set(0, -0.42, 0);
        knee.add(foot);

        // Тактический ботинок
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.26), matTrim);
        boot.position.set(0, -0.02, -0.055);
        foot.add(boot);

        return { hip, knee, foot };
      };

      const leftLeg = makeLeg(-1);
      const rightLeg = makeLeg(1);

      // Включаем отбрасывание теней на всех непрозрачных деталях персонажа
      const flashableMeshes = [];
      root.traverse((obj) => {
        if (obj.isMesh && !obj.material.transparent) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (!isHero && obj.material !== matAccent) {
            flashableMeshes.push({ mesh: obj, origMat: obj.material });
          }
        }
      });

      return {
        root,
        pelvis,
        spine,
        neck,
        head,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        backSMG,
        backKatana,
        backBat,
        chestCore,
        flashableMeshes
      };
    }
  };

  window.PulseGame.Models = Models;
})();
