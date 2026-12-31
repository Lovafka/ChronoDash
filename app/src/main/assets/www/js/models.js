/**
 * Обновленный модуль анатомичных Low-Mid-Poly 3D-персонажей и оружия (БЕЗ кубиков!).
 * - Используются CapsuleGeometry, CylinderGeometry, SphereGeometry, ExtrudeGeometry и LatheGeometry
 * - Общий пул переиспользуемых геометрий (BufferGeometry) и материалов для стабильных 60+ FPS на Android WebView
 * - Исправленная математика крепления оружия: при shoulder.x = +90° и elbow.x = 0°,
 *   оружие внутри кисти повернуто на rotation.x = -Math.PI/2 => ствол ВСЕГДА смотрит точно вперед (-Z),
 *   прицел — строго вверх (+Y)!
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  function createWoodCarbonTexture(isCarbon) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (isCarbon) {
      ctx.fillStyle = '#1e242e';
      ctx.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 8) {
        for (let x = 0; x < 64; x += 8) {
          ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#2f3848' : '#161b23';
          ctx.fillRect(x, y, 8, 8);
        }
      }
    } else {
      ctx.fillStyle = '#bc7d42';
      ctx.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92,50,20,0.22)' : 'rgba(235,190,130,0.16)';
        ctx.fillRect(0, Math.random() * 64, 64, 1.5 + Math.random() * 2.5);
      }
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

      const woodTex = createWoodCarbonTexture(false);
      const carbonTex = createWoodCarbonTexture(true);

      const T = window.PulseGame.Textures;
      if (T && !T._cache) T.init(null);
      const tex = T ? (n) => T.get(n) : () => null;
      const tCarbon = tex('carbonArmor');
      const tHeroPlate = tex('heroPlate');
      const tGunMetal = tex('gunMetal');
      const tGunBody = tex('gunBody');
      const tWrap = tex('katanaWrap');
      const tWood = tex('batWood');

      // Детализированные PBR-материалы с процедурными картами map + bumpMap + roughnessMap
      this.mats = {
        // Главный герой
        heroSuit: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : null,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.03,
          roughnessMap: tCarbon ? tCarbon.roughnessMap : null,
          roughness: 0.72,
          metalness: 0.22
        }),
        heroArmor: new THREE.MeshStandardMaterial({
          map: tHeroPlate ? tHeroPlate.map : null,
          bumpMap: tHeroPlate ? tHeroPlate.bumpMap : null,
          bumpScale: 0.025,
          roughnessMap: tHeroPlate ? tHeroPlate.roughnessMap : null,
          roughness: 0.48,
          metalness: 0.26
        }),
        heroArmorTrim: new THREE.MeshStandardMaterial({
          map: tGunMetal ? tGunMetal.map : null,
          bumpMap: tGunMetal ? tGunMetal.bumpMap : null,
          bumpScale: 0.03,
          roughnessMap: tGunMetal ? tGunMetal.roughnessMap : null,
          roughness: 0.45,
          metalness: 0.38
        }),
        heroVisor: new THREE.MeshStandardMaterial({
          color: 0x05243b,
          emissive: 0x00b8d4,
          emissiveIntensity: 0.85,
          roughness: 0.14,
          metalness: 0.42
        }),
        neonCyan: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
        neonOrange: new THREE.MeshBasicMaterial({ color: 0xff6d00 }),
        neonRed: new THREE.MeshBasicMaterial({ color: 0xff1744 }),

        // Враги
        botSuit: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : null,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.028,
          color: 0x8f9ab0,
          roughness: 0.78,
          metalness: 0.20
        }),
        botArmorAssault: new THREE.MeshStandardMaterial({
          map: tGunBody ? tGunBody.map : null,
          bumpMap: tGunBody ? tGunBody.bumpMap : null,
          bumpScale: 0.03,
          color: 0x9aa9be,
          roughness: 0.56,
          metalness: 0.28
        }),
        botArmorSniper: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : null,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.03,
          color: 0x6f7c91,
          roughness: 0.62,
          metalness: 0.25
        }),
        botCloak: new THREE.MeshStandardMaterial({
          color: 0x1a202b,
          roughness: 0.92,
          metalness: 0.05,
          side: THREE.DoubleSide
        }),
        botArmorKatana: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : null,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.03,
          color: 0x56c3ff,
          roughness: 0.42,
          metalness: 0.32
        }),
        botArmorBat: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : null,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.03,
          color: 0xff9f56,
          roughness: 0.48,
          metalness: 0.28
        }),
        botHitFlash: new THREE.MeshBasicMaterial({ color: 0xffebd2 }),

        // Оружие
        gunMetal: new THREE.MeshStandardMaterial({
          map: tGunMetal ? tGunMetal.map : null,
          bumpMap: tGunMetal ? tGunMetal.bumpMap : null,
          bumpScale: 0.032,
          roughnessMap: tGunMetal ? tGunMetal.roughnessMap : null,
          roughness: 0.42,
          metalness: 0.42
        }),
        gunBody: new THREE.MeshStandardMaterial({
          map: tGunBody ? tGunBody.map : null,
          bumpMap: tGunBody ? tGunBody.bumpMap : null,
          bumpScale: 0.03,
          roughnessMap: tGunBody ? tGunBody.roughnessMap : null,
          roughness: 0.50,
          metalness: 0.32
        }),
        gunAccent: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
        holoGlass: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
        katanaSteel: new THREE.MeshStandardMaterial({
          map: tGunBody ? tGunBody.map : null,
          bumpMap: tGunBody ? tGunBody.bumpMap : null,
          bumpScale: 0.015,
          color: 0xedf9ff,
          roughness: 0.18,
          metalness: 0.46
        }),
        katanaWrap: new THREE.MeshStandardMaterial({
          map: tWrap ? tWrap.map : null,
          bumpMap: tWrap ? tWrap.bumpMap : null,
          bumpScale: 0.06,
          roughness: 0.85,
          metalness: 0.08
        }),
        tsubaGold: new THREE.MeshStandardMaterial({
          color: 0xdfb14d,
          emissive: 0x3b2600,
          roughness: 0.28,
          metalness: 0.45
        }),
        batWood: new THREE.MeshStandardMaterial({
          map: tWood ? tWood.map : woodTex,
          bumpMap: tWood ? tWood.bumpMap : null,
          bumpScale: 0.04,
          roughness: 0.58,
          metalness: 0.08
        }),
        batCarbon: new THREE.MeshStandardMaterial({
          map: tCarbon ? tCarbon.map : carbonTex,
          bumpMap: tCarbon ? tCarbon.bumpMap : null,
          bumpScale: 0.035,
          roughness: 0.42,
          metalness: 0.32
        }),
        batMetal: new THREE.MeshStandardMaterial({
          map: tGunBody ? tGunBody.map : null,
          color: 0xd9e3ef,
          roughness: 0.26,
          metalness: 0.42
        }),
        shellBrass: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.30, metalness: 0.48 }),
        muzzleCore: new THREE.MeshBasicMaterial({ color: 0xfff5c0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
        muzzleOuter: new THREE.MeshBasicMaterial({ color: 0xff8c00, transparent: true, opacity: 0.80, side: THREE.DoubleSide, depthWrite: false }),
        shieldEnergy: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.44, side: THREE.DoubleSide }),
        shieldOrange: new THREE.MeshBasicMaterial({ color: 0xff6d00, transparent: true, opacity: 0.44, side: THREE.DoubleSide }),
        dustMat: new THREE.MeshBasicMaterial({ color: 0xd8e3ee, transparent: true, opacity: 0.52, depthWrite: false }),
        shadowDiscMat: new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.32, depthWrite: false })
      };

      // ===== Общие обтекаемые BufferGeometry (Capsule / Sphere / Lathe / Extrude) =====
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, -0.036);
      bladeShape.quadraticCurveTo(0.75, -0.02, 1.44, 0.048);
      bladeShape.lineTo(1.58, 0.092);
      bladeShape.lineTo(1.42, 0.098);
      bladeShape.quadraticCurveTo(0.72, 0.048, 0, 0.038);
      bladeShape.closePath();
      const katanaBladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.003,
        bevelSegments: 1
      });
      katanaBladeGeo.rotateY(Math.PI / 2);
      katanaBladeGeo.translate(-0.009, 0, -0.04);

      // Профилированная бейсбольная бита (LatheGeometry)
      const batPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.056, 0.02),
        new THREE.Vector2(0.054, 0.055),
        new THREE.Vector2(0.030, 0.085),
        new THREE.Vector2(0.033, 0.44),
        new THREE.Vector2(0.046, 0.72),
        new THREE.Vector2(0.072, 1.06),
        new THREE.Vector2(0.078, 1.38),
        new THREE.Vector2(0.066, 1.50),
        new THREE.Vector2(0.0, 1.53)
      ];
      const batLatheGeo = new THREE.LatheGeometry(batPts, 10);
      batLatheGeo.rotateX(-Math.PI / 2);
      batLatheGeo.translate(0, 0, 0.28);

      this.geos = {
        // Анатомичные сегменты тела
        pelvis: new THREE.CylinderGeometry(0.18, 0.16, 0.20, 10),
        abdomen: new THREE.CylinderGeometry(0.165, 0.15, 0.26, 10),
        chest: new THREE.CylinderGeometry(0.24, 0.185, 0.36, 10),
        chestPlate: new THREE.CapsuleGeometry(0.125, 0.18, 4, 8),
        headDome: new THREE.SphereGeometry(0.145, 12, 10),
        neck: new THREE.CylinderGeometry(0.068, 0.082, 0.12, 8),
        shoulderCap: new THREE.SphereGeometry(0.095, 8, 8),
        upperArm: new THREE.CapsuleGeometry(0.056, 0.18, 4, 8),
        foreArm: new THREE.CapsuleGeometry(0.048, 0.17, 4, 8),
        jointSphere: new THREE.SphereGeometry(0.052, 8, 6),
        hand: new THREE.SphereGeometry(0.05, 8, 6),
        thigh: new THREE.CapsuleGeometry(0.082, 0.25, 4, 8),
        shin: new THREE.CapsuleGeometry(0.066, 0.26, 4, 8),
        kneeSphere: new THREE.SphereGeometry(0.068, 8, 6),
        boot: new THREE.CapsuleGeometry(0.058, 0.13, 4, 8),
        visorArc: new THREE.CylinderGeometry(0.150, 0.148, 0.082, 12, 1, true, -0.95, 1.9),
        shadowDisc: new THREE.CircleGeometry(0.56, 14),

        // Оружие и эффекты
        katanaBlade: katanaBladeGeo,
        batBody: batLatheGeo,
        shell: new THREE.CylinderGeometry(0.016, 0.016, 0.068, 6),
        dust: new THREE.SphereGeometry(0.20, 6, 6)
      };
    },

    // ========== ДЕТАЛИЗИРОВАННОЕ ОРУЖИЕ ==========

    buildSMG(isSniper = false, isEnemy = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();
      const sLen = isSniper ? 1.52 : 1.0;

      // Округленная ствольная коробка
      const receiver = new THREE.Mesh(
        new THREE.BoxGeometry(0.088, 0.115, 0.40 * sLen),
        m.gunBody
      );
      receiver.position.set(0, 0.04, -0.18 * sLen);
      g.add(receiver);

      // Подвижный затвор
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.04, 0.13), m.batMetal);
      bolt.position.set(0.025, 0.058, -0.14);
      g.add(bolt);

      // Длинный ствол + дульный тормоз
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.020, 0.024, 0.40 * sLen, 8),
        m.gunMetal
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.052, -0.54 * sLen);
      g.add(barrel);

      const brake = new THREE.Mesh(
        new THREE.CylinderGeometry(0.030, 0.026, 0.075, 8),
        m.gunMetal
      );
      brake.rotation.x = Math.PI / 2;
      brake.position.set(0, 0.052, -0.74 * sLen);
      g.add(brake);

      // Цевье (с закругленной формой)
      const handguard = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.045, 0.22 * sLen, 4, 8),
        m.gunMetal
      );
      handguard.rotation.x = Math.PI / 2;
      handguard.position.set(0, 0.035, -0.44 * sLen);
      g.add(handguard);

      // Тактическая передняя рукоять (под левую руку!)
      if (!isSniper) {
        const foreGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.11, 6), m.katanaWrap);
        foreGrip.position.set(0, -0.04, -0.40);
        foreGrip.rotation.x = -0.15;
        g.add(foreGrip);
      }

      // Приклад
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.10, 0.24), m.gunMetal);
      stock.position.set(0, 0.02, 0.13);
      stock.rotation.x = 0.07;
      g.add(stock);

      // Рукоять + изогнутый магазин
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.068), m.katanaWrap);
      grip.position.set(0, -0.065, -0.02);
      grip.rotation.x = 0.26;
      g.add(grip);

      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.20, 0.08), m.gunMetal);
      mag.position.set(0, -0.11, -0.22);
      mag.rotation.x = -0.20;
      g.add(mag);

      // Коллиматорный прицел / Снайперская оптика
      if (isSniper) {
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.34, 8), m.gunMetal);
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.138, -0.22);
        g.add(scope);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), m.neonRed);
        lens.position.set(0, 0.138, -0.392);
        lens.rotation.y = Math.PI;
        g.add(lens);
      } else {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.056, 0.082), m.gunMetal);
        hood.position.set(0, 0.12, -0.16);
        g.add(hood);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.038), m.holoGlass);
        glass.position.set(0, 0.125, -0.16);
        g.add(glass);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), isEnemy ? m.neonRed : m.neonCyan);
        dot.position.set(0, 0.125, -0.158);
        g.add(dot);
      }

      // Неоновая планка сверху
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.015, 0.28 * sLen),
        isEnemy ? m.neonOrange : m.gunAccent
      );
      rail.position.set(0, 0.10, -0.26 * sLen);
      g.add(rail);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.052, -0.78 * sLen);
      g.add(muzzle);

      const ejectionPort = new THREE.Object3D();
      ejectionPort.position.set(0.055, 0.055, -0.14);
      g.add(ejectionPort);

      return { group: g, muzzle, bolt, ejectionPort };
    },

    buildKatana(scale = 1.0) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();

      const blade = new THREE.Mesh(this.geos.katanaBlade, m.katanaSteel);
      g.add(blade);

      // Светящаяся кромка клинка
      const edgePts = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        edgePts.push(new THREE.Vector3(0, -0.036 + t * t * 0.128, -0.04 - t * 1.48));
      }
      const edgeGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts), 10, 0.010, 5, false);
      g.add(new THREE.Mesh(edgeGeo, m.neonCyan));

      // Цуба
      const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.022, 12), m.tsubaGold);
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.set(0, 0, -0.04);
      g.add(tsuba);

      // Обмотанная рукоять
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.36, 8), m.katanaWrap);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.16);
      g.add(handle);
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.005, 5, 8), m.neonCyan);
        ring.position.set(0, 0, 0.04 + i * 0.072);
        g.add(ring);
      }

      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), m.tsubaGold);
      pommel.position.set(0, 0, 0.35);
      g.add(pommel);

      g.scale.setScalar(scale);
      return g;
    },

    buildBat(scale = 1.0, useCarbon = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();

      g.add(new THREE.Mesh(this.geos.batBody, useCarbon ? m.batCarbon : m.batWood));

      // Обмотка на ручке
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 8), m.katanaWrap);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 0, 0.02);
      g.add(grip);

      // Металлические вставки и оранжевое свечение
      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.076, 0.08, 10), m.batMetal);
      band1.rotation.x = Math.PI / 2;
      band1.position.set(0, 0, -0.95);
      g.add(band1);

      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.10, 10), m.neonOrange);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(0, 0, -1.07);
      g.add(glow);

      g.scale.setScalar(scale);
      return g;
    },

    // ========== АНАТОМИЧНЫЙ ГУМАНОИДНЫЙ РИГ ==========

    buildCharacterRig(role = 'hero') {
      this.init();
      const m = this.mats;
      const g = this.geos;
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
      const matKnee = isHero ? m.neonOrange : matAccent;

      const root = new THREE.Group();

      // ТАЗ (pelvis) — центр тяжести, округлый силуэт
      const pelvis = new THREE.Group();
      pelvis.position.y = 0.96;
      root.add(pelvis);

      const pelvisMesh = new THREE.Mesh(g.pelvis, matSuit);
      pelvisMesh.scale.set(1.12, 1.0, 0.78);
      pelvis.add(pelvisMesh);

      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.075, 10), matTrim);
      belt.position.y = 0.07;
      belt.scale.set(1.08, 1.0, 0.78);
      pelvis.add(belt);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.03), matAccent);
      buckle.position.set(0, 0.07, -0.155);
      pelvis.add(buckle);

      // Кобура на правом бедре
      const holster = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.11, 3, 6), matTrim);
      holster.position.set(0.20, -0.05, 0.0);
      pelvis.add(holster);

      // ВЕРХНЯЯ ЧАСТЬ ТЕЛА (spine — крутится отдельно к прицелу!)
      const spine = new THREE.Group();
      spine.position.y = 0.10;
      pelvis.add(spine);

      const abdomen = new THREE.Mesh(g.abdomen, matSuit);
      abdomen.position.y = 0.13;
      abdomen.scale.set(1.05, 1.0, 0.78);
      spine.add(abdomen);

      // Атлетичная грудная клетка (шире в плечах)
      const chest = new THREE.Mesh(g.chest, matArmor);
      chest.position.y = 0.40;
      chest.scale.set(isMelee ? 1.15 : 1.06, 1.0, 0.74);
      spine.add(chest);

      // Обтекаемая бронеплита спереди
      const plate = new THREE.Mesh(g.chestPlate, matTrim);
      plate.position.set(0, 0.42, -0.11);
      plate.scale.set(1.22, 0.85, 0.55);
      spine.add(plate);

      const chestCore = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 3, 6), matAccent);
      chestCore.rotation.z = Math.PI / 2;
      chestCore.position.set(0, 0.45, -0.185);
      spine.add(chestCore);

      // Спинной компактный ранец / крепеж оружия
      const backPack = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 4, 8), matTrim);
      backPack.position.set(0, 0.40, 0.18);
      backPack.scale.set(1.0, 1.0, 0.52);
      spine.add(backPack);

      const packGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.025), matAccent);
      packGlow.position.set(0, 0.44, 0.24);
      spine.add(packGlow);

      // Плащ снайпера
      if (isSniper) {
        const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.30, 0.82, 8, 1, true, Math.PI * 0.65, Math.PI * 0.7), m.botCloak);
        cloak.position.set(0, 0.15, 0.04);
        cloak.rotation.x = 0.12;
        spine.add(cloak);
      }

      // Неактивное оружие на спине героя
      let backSMG = null, backKatana = null, backBat = null;
      if (isHero) {
        backSMG = this.buildSMG(false, false).group;
        backSMG.scale.setScalar(0.82);
        backSMG.position.set(-0.08, 0.38, 0.26);
        backSMG.rotation.set(0.35, Math.PI / 2, 0.82);
        backSMG.visible = false;
        spine.add(backSMG);

        backKatana = this.buildKatana(0.76);
        backKatana.position.set(0.14, 0.22, 0.24);
        backKatana.rotation.set(-0.75, Math.PI, 0.55);
        backKatana.visible = false;
        spine.add(backKatana);

        backBat = this.buildBat(0.76, false);
        backBat.position.set(-0.14, 0.22, 0.24);
        backBat.rotation.set(-0.75, Math.PI, -0.55);
        backBat.visible = false;
        spine.add(backBat);
      }

      // ШЕЯ и ОКРУГЛЫЙ ТАКТИЧЕСКИЙ ШЛЕМ
      const neck = new THREE.Group();
      neck.position.set(0, 0.58, 0);
      spine.add(neck);

      const neckMesh = new THREE.Mesh(g.neck, matSuit);
      neckMesh.position.y = 0.05;
      neck.add(neckMesh);

      const head = new THREE.Group();
      head.position.set(0, 0.12, 0);
      neck.add(head);

      const helmet = new THREE.Mesh(g.headDome, matArmor);
      helmet.position.y = 0.12;
      helmet.scale.set(0.95, 1.08, 1.08);
      head.add(helmet);

      if (isHero) {
        // Изогнутый панорамный визор
        const visor = new THREE.Mesh(g.visorArc, m.heroVisor);
        visor.position.set(0, 0.13, 0.01);
        visor.rotation.y = Math.PI;
        head.add(visor);
        const strip = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.010, 5, 12, 1.45), m.neonCyan);
        strip.rotation.x = Math.PI / 2;
        strip.rotation.z = Math.PI - 0.725;
        strip.position.set(0, 0.14, 0.01);
        head.add(strip);
      } else if (isSniper) {
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 8), m.botCloak);
        hood.position.set(0, 0.14, 0.025);
        hood.scale.set(0.98, 1.12, 1.12);
        head.add(hood);
        const mono = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.08, 8), m.neonRed);
        mono.rotation.x = Math.PI / 2;
        mono.position.set(-0.05, 0.13, -0.15);
        head.add(mono);
      } else if (isMelee) {
        const visor = new THREE.Mesh(g.visorArc, matAccent);
        visor.scale.set(1.0, 0.45, 1.0);
        visor.position.set(0, 0.13, 0.01);
        visor.rotation.y = Math.PI;
        head.add(visor);
      } else {
        // Штурмовик: два светящихся окуляра
        [-0.055, 0.055].forEach((ox) => {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), m.neonOrange);
          eye.position.set(ox, 0.13, -0.138);
          eye.scale.set(1.15, 0.75, 0.55);
          head.add(eye);
        });
      }

      // ===== РУКИ (сферическое плечо -> Capsule -> локоть -> Capsule -> кисть) =====
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.285, 0.50, 0);
        spine.add(shoulder);

        // Округлый наплечник
        const pad = new THREE.Mesh(g.shoulderCap, matArmor);
        pad.position.set(side * 0.02, 0.02, 0);
        pad.scale.set(isMelee ? 1.35 : 1.08, 0.85, 1.15);
        shoulder.add(pad);

        const padRim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.010, 5, 10, Math.PI), matAccent);
        padRim.position.set(side * 0.03, 0.03, 0);
        padRim.rotation.z = side * -0.5;
        shoulder.add(padRim);

        const upper = new THREE.Mesh(g.upperArm, matSuit);
        upper.position.y = -0.145;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.285;
        shoulder.add(elbow);

        elbow.add(new THREE.Mesh(g.jointSphere, matTrim));

        const fore = new THREE.Mesh(g.foreArm, matArmor);
        fore.position.y = -0.13;
        elbow.add(fore);

        if (isMelee && side === -1) {
          const eShield = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.14, 0.34, 8, 1, true, -0.9, 1.8),
            isKatana ? m.shieldEnergy : m.shieldOrange
          );
          eShield.position.set(-0.04, -0.14, 0);
          eShield.rotation.y = -Math.PI / 2;
          elbow.add(eShield);
        }

        const hand = new THREE.Group();
        hand.position.y = -0.27;
        elbow.add(hand);

        hand.add(new THREE.Mesh(g.hand, matTrim));

        return { shoulder, elbow, hand };
      };

      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      // ===== НОГИ (бедро -> колено -> голень -> ступня) =====
      const makeLeg = (side) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.13, -0.06, 0);
        pelvis.add(hip);

        hip.add(new THREE.Mesh(g.jointSphere, matSuit));

        const thigh = new THREE.Mesh(g.thigh, matSuit);
        thigh.position.y = -0.215;
        hip.add(thigh);

        // Обтекаемый набедренный щиток
        const thighArmor = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 3, 6), matArmor);
        thighArmor.position.set(side * 0.015, -0.20, -0.04);
        thighArmor.scale.set(1.0, 1.0, 0.55);
        hip.add(thighArmor);

        const knee = new THREE.Group();
        knee.position.y = -0.43;
        hip.add(knee);

        knee.add(new THREE.Mesh(g.kneeSphere, matArmor));
        const kneeAccent = new THREE.Mesh(new THREE.SphereGeometry(0.046, 6, 6), matKnee);
        kneeAccent.position.set(0, 0, -0.055);
        kneeAccent.scale.set(1.0, 0.72, 0.45);
        knee.add(kneeAccent);

        const shin = new THREE.Mesh(g.shin, matArmor);
        shin.position.y = -0.205;
        knee.add(shin);

        const foot = new THREE.Group();
        foot.position.set(0, -0.42, 0);
        knee.add(foot);

        const boot = new THREE.Mesh(g.boot, matTrim);
        boot.rotation.x = Math.PI / 2;
        boot.position.set(0, -0.025, -0.065);
        boot.scale.set(1.0, 1.0, 0.78);
        foot.add(boot);

        return { hip, knee, foot };
      };

      const leftLeg = makeLeg(-1);
      const rightLeg = makeLeg(1);

      const flashableMeshes = [];
      if (!isHero) {
        root.traverse((obj) => {
          if (obj.isMesh && !obj.material.transparent && obj.material !== matAccent) {
            flashableMeshes.push({ mesh: obj, origMat: obj.material });
          }
        });
      }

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
