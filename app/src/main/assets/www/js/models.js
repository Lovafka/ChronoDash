/**
 * Детализированные анатомичные 3D-модели персонажей и оружия (БЕЗ кубиков и однотонных заливок!).
 * - Полная система скинов персонажа (Спектр, Кобальтовый Фантом, Призрак Хрома, Токсичный Рейдер, Кровавый Ронин)
 * - Многосегментный развевающийся шарф и светящиеся иероглифы на наплечниках для «Кровавого Ронина»
 * - Полная система скинов оружия для ПП, Катаны и Биты (включая пульсирующую «Расплавленную Лаву»!)
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const Models = {
    mats: null,
    geos: null,
    heroSkinMats: null,
    weaponSkinMats: null,
    _lavaMats: [],

    init() {
      if (this.mats) return;

      const T = window.PulseGame.Textures;
      if (T && !T._cache) T.init(null);
      const tex = (n) => T.get(n);

      const tCarbon = tex('carbonArmor');
      const tHeroPlate = tex('heroPlate');
      const tGunMetal = tex('gunMetal');
      const tGunBody = tex('gunBody');
      const tWrap = tex('katanaWrap');
      const tWood = tex('batWood');

      const tCobalt = tex('skinCobaltRare');
      const tChrome = tex('skinChrome');
      const tToxic = tex('skinToxicCamo');
      const tRonin = tex('skinRoninArmor');
      const tKanji = tex('roninKanji');
      const tScarf = tex('roninScarf');

      const tAmethyst = tex('wpnAmethyst');
      const tCyber = tex('wpnCyber');
      const tGold = tex('wpnGold');
      const tLava = tex('wpnLava');

      // ===== Базовые PBR-материалы (с map / bumpMap / roughnessMap) =====
      this.mats = {
        heroSuit: new THREE.MeshStandardMaterial({
          map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.035,
          roughnessMap: tCarbon.roughnessMap, roughness: 0.68, metalness: 0.24
        }),
        heroArmor: new THREE.MeshStandardMaterial({
          map: tHeroPlate.map, bumpMap: tHeroPlate.bumpMap, bumpScale: 0.03,
          roughnessMap: tHeroPlate.roughnessMap, roughness: 0.44, metalness: 0.30
        }),
        heroArmorTrim: new THREE.MeshStandardMaterial({
          map: tGunMetal.map, bumpMap: tGunMetal.bumpMap, bumpScale: 0.035,
          roughnessMap: tGunMetal.roughnessMap, roughness: 0.42, metalness: 0.42
        }),
        heroVisor: new THREE.MeshStandardMaterial({
          color: 0x05243b, emissive: 0x00d9ff, emissiveIntensity: 0.95,
          roughness: 0.12, metalness: 0.55
        }),
        neonCyan: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
        neonOrange: new THREE.MeshBasicMaterial({ color: 0xff6d00 }),
        neonRed: new THREE.MeshBasicMaterial({ color: 0xff1744 }),
        kanjiMat: new THREE.MeshBasicMaterial({
          map: tKanji, transparent: true, side: THREE.DoubleSide, depthWrite: false
        }),
        scarfMat: new THREE.MeshStandardMaterial({
          map: tScarf, roughness: 0.88, metalness: 0.08, side: THREE.DoubleSide
        }),

        // Враги
        botSuit: new THREE.MeshStandardMaterial({
          map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.03,
          color: 0x8f9ab0, roughness: 0.78, metalness: 0.20
        }),
        botArmorAssault: new THREE.MeshStandardMaterial({
          map: tGunBody.map, bumpMap: tGunBody.bumpMap, bumpScale: 0.032,
          color: 0xa4b3c8, roughness: 0.54, metalness: 0.30
        }),
        botArmorSniper: new THREE.MeshStandardMaterial({
          map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.032,
          color: 0x76859b, roughness: 0.62, metalness: 0.26
        }),
        botCloak: new THREE.MeshStandardMaterial({
          map: tCarbon.map, color: 0x242b38, roughness: 0.90, metalness: 0.06, side: THREE.DoubleSide
        }),
        botArmorKatana: new THREE.MeshStandardMaterial({
          map: tCobalt.map, bumpMap: tCobalt.bumpMap, bumpScale: 0.03,
          color: 0x6dd1ff, roughness: 0.42, metalness: 0.34
        }),
        botArmorBat: new THREE.MeshStandardMaterial({
          map: tToxic.map, bumpMap: tToxic.bumpMap, bumpScale: 0.03,
          color: 0xffa764, roughness: 0.48, metalness: 0.28
        }),
        botHitFlash: new THREE.MeshBasicMaterial({ color: 0xffebd2 }),

        // Оружие
        gunMetal: new THREE.MeshStandardMaterial({
          map: tGunMetal.map, bumpMap: tGunMetal.bumpMap, bumpScale: 0.035,
          roughnessMap: tGunMetal.roughnessMap, roughness: 0.40, metalness: 0.44
        }),
        gunBody: new THREE.MeshStandardMaterial({
          map: tGunBody.map, bumpMap: tGunBody.bumpMap, bumpScale: 0.032,
          roughnessMap: tGunBody.roughnessMap, roughness: 0.48, metalness: 0.34
        }),
        gunAccent: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
        holoGlass: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
        katanaSteel: new THREE.MeshStandardMaterial({
          map: tGunBody.map, bumpMap: tGunBody.bumpMap, bumpScale: 0.015,
          color: 0xedf9ff, roughness: 0.16, metalness: 0.48
        }),
        katanaWrap: new THREE.MeshStandardMaterial({
          map: tWrap.map, bumpMap: tWrap.bumpMap, bumpScale: 0.06,
          roughness: 0.85, metalness: 0.08
        }),
        tsubaGold: new THREE.MeshStandardMaterial({
          map: tGold.map, bumpMap: tGold.bumpMap, bumpScale: 0.03,
          roughness: 0.26, metalness: 0.50
        }),
        batWood: new THREE.MeshStandardMaterial({
          map: tWood.map, bumpMap: tWood.bumpMap, bumpScale: 0.04,
          roughnessMap: tWood.roughnessMap, roughness: 0.58, metalness: 0.08
        }),
        batCarbon: new THREE.MeshStandardMaterial({
          map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.035,
          roughness: 0.42, metalness: 0.34
        }),
        batMetal: new THREE.MeshStandardMaterial({
          map: tGunBody.map, bumpMap: tGunBody.bumpMap, bumpScale: 0.02,
          color: 0xd9e3ef, roughness: 0.24, metalness: 0.46
        }),
        shellBrass: new THREE.MeshStandardMaterial({ map: tGold.map, roughness: 0.30, metalness: 0.50 }),
        muzzleCore: new THREE.MeshBasicMaterial({ color: 0xfff5c0, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
        muzzleOuter: new THREE.MeshBasicMaterial({ color: 0xff8c00, transparent: true, opacity: 0.80, side: THREE.DoubleSide, depthWrite: false }),
        shieldEnergy: new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.44, side: THREE.DoubleSide }),
        shieldOrange: new THREE.MeshBasicMaterial({ color: 0xff6d00, transparent: true, opacity: 0.44, side: THREE.DoubleSide }),
        dustMat: new THREE.MeshBasicMaterial({ color: 0xd8e3ee, transparent: true, opacity: 0.52, depthWrite: false }),
        shadowDiscMat: new THREE.MeshBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.32, depthWrite: false })
      };

      // ===== Наборы PBR-материалов для СКИНОВ ПЕРСОНАЖА =====
      this.heroSkinMats = {
        spectre: {
          suit: this.mats.heroSuit,
          armor: this.mats.heroArmor,
          trim: this.mats.heroArmorTrim,
          visor: this.mats.heroVisor,
          accent: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
          knee: new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
          showRonin: false
        },
        cobalt_phantom: {
          suit: new THREE.MeshStandardMaterial({
            map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.032,
            color: 0x7b98c4, roughness: 0.62, metalness: 0.28
          }),
          armor: new THREE.MeshStandardMaterial({
            map: tCobalt.map, bumpMap: tCobalt.bumpMap, bumpScale: 0.04,
            roughnessMap: tCobalt.roughnessMap, roughness: 0.38, metalness: 0.38
          }),
          trim: new THREE.MeshStandardMaterial({
            map: tGunMetal.map, color: 0x627ea8, roughness: 0.38, metalness: 0.45
          }),
          visor: new THREE.MeshStandardMaterial({
            color: 0x1a0b38, emissive: 0xa855f7, emissiveIntensity: 1.05, roughness: 0.14, metalness: 0.55
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0xa855f7 }),
          knee: new THREE.MeshBasicMaterial({ color: 0x60a5fa }),
          showRonin: false
        },
        chrome_ghost: {
          suit: new THREE.MeshStandardMaterial({
            map: tChrome.map, bumpMap: tChrome.bumpMap, bumpScale: 0.025,
            roughnessMap: tChrome.roughnessMap, color: 0xd8e2ec, roughness: 0.26, metalness: 0.48
          }),
          armor: new THREE.MeshStandardMaterial({
            map: tChrome.map, bumpMap: tChrome.bumpMap, bumpScale: 0.03,
            roughnessMap: tChrome.roughnessMap, roughness: 0.18, metalness: 0.58
          }),
          trim: new THREE.MeshStandardMaterial({
            map: tGunBody.map, color: 0xc5d2df, roughness: 0.22, metalness: 0.55
          }),
          visor: new THREE.MeshStandardMaterial({
            color: 0xffe082, emissive: 0xd49d24, emissiveIntensity: 0.85, roughness: 0.08, metalness: 0.72
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0x18f0d8 }),
          knee: new THREE.MeshBasicMaterial({ color: 0x18f0d8 }),
          showRonin: false
        },
        toxic_raider: {
          suit: new THREE.MeshStandardMaterial({
            map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.035,
            color: 0x5c694e, roughness: 0.80, metalness: 0.16
          }),
          armor: new THREE.MeshStandardMaterial({
            map: tToxic.map, bumpMap: tToxic.bumpMap, bumpScale: 0.04,
            roughnessMap: tToxic.roughnessMap, roughness: 0.56, metalness: 0.28
          }),
          trim: new THREE.MeshStandardMaterial({
            map: tGunMetal.map, color: 0x555e4a, roughness: 0.55, metalness: 0.36
          }),
          visor: new THREE.MeshStandardMaterial({
            color: 0x143308, emissive: 0x8dff1a, emissiveIntensity: 1.05, roughness: 0.14, metalness: 0.48
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0x8dff1a }),
          knee: new THREE.MeshBasicMaterial({ color: 0x8dff1a }),
          showRonin: false
        },
        blood_ronin: {
          suit: new THREE.MeshStandardMaterial({
            map: tCarbon.map, bumpMap: tCarbon.bumpMap, bumpScale: 0.035,
            color: 0x3b262a, roughness: 0.58, metalness: 0.30
          }),
          armor: new THREE.MeshStandardMaterial({
            map: tRonin.map, bumpMap: tRonin.bumpMap, bumpScale: 0.045,
            roughnessMap: tRonin.roughnessMap, roughness: 0.30, metalness: 0.44
          }),
          trim: new THREE.MeshStandardMaterial({
            map: tGold.map, bumpMap: tGold.bumpMap, bumpScale: 0.03,
            roughnessMap: tGold.roughnessMap, roughness: 0.22, metalness: 0.62
          }),
          visor: new THREE.MeshStandardMaterial({
            color: 0x3a0408, emissive: 0xff1e33, emissiveIntensity: 1.25, roughness: 0.10, metalness: 0.55
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0xff2638 }),
          knee: new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
          showRonin: true
        }
      };

      // ===== Наборы PBR-материалов для СКИНОВ ОРУЖИЯ (ПП / Катана / Бита) =====
      const lavaBody = new THREE.MeshStandardMaterial({
        map: tLava.map, bumpMap: tLava.bumpMap, bumpScale: 0.055,
        emissive: 0xff5a00, emissiveMap: tLava.emissiveMap, emissiveIntensity: 1.45,
        roughness: 0.42, metalness: 0.34
      });
      const lavaAccent = new THREE.MeshBasicMaterial({ color: 0xff6d00 });
      this._lavaMats = [lavaBody, lavaAccent];

      this.weaponSkinMats = {
        tactical_black: {
          body: this.mats.gunBody,
          metal: this.mats.gunMetal,
          blade: this.mats.katanaSteel,
          bat: this.mats.batCarbon,
          accent: new THREE.MeshBasicMaterial({ color: 0x00e5ff })
        },
        cyber_amethyst: {
          body: new THREE.MeshStandardMaterial({
            map: tAmethyst.map, bumpMap: tAmethyst.bumpMap, bumpScale: 0.038,
            roughnessMap: tAmethyst.roughnessMap, roughness: 0.36, metalness: 0.40
          }),
          metal: new THREE.MeshStandardMaterial({
            map: tGunMetal.map, color: 0x765ba8, roughness: 0.34, metalness: 0.46
          }),
          blade: new THREE.MeshStandardMaterial({
            map: tAmethyst.map, color: 0xe6d4ff, roughness: 0.16, metalness: 0.52
          }),
          bat: new THREE.MeshStandardMaterial({
            map: tAmethyst.map, bumpMap: tAmethyst.bumpMap, bumpScale: 0.038, roughness: 0.38, metalness: 0.36
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0xc084fc })
        },
        neon_cyber: {
          body: new THREE.MeshStandardMaterial({
            map: tCyber.map, bumpMap: tCyber.bumpMap, bumpScale: 0.032,
            emissive: 0x00e5ff, emissiveMap: tCyber.emissiveMap, emissiveIntensity: 0.95,
            roughness: 0.28, metalness: 0.42
          }),
          metal: new THREE.MeshStandardMaterial({
            map: tCyber.map, emissive: 0xff2e97, emissiveMap: tCyber.emissiveMap, emissiveIntensity: 0.45,
            roughness: 0.26, metalness: 0.48
          }),
          blade: new THREE.MeshStandardMaterial({
            map: tCyber.map, emissive: 0x00e5ff, emissiveMap: tCyber.emissiveMap, emissiveIntensity: 0.72,
            roughness: 0.14, metalness: 0.55
          }),
          bat: new THREE.MeshStandardMaterial({
            map: tCyber.map, emissive: 0x00e5ff, emissiveMap: tCyber.emissiveMap, emissiveIntensity: 0.85,
            roughness: 0.28, metalness: 0.38
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0x00e5ff })
        },
        gold_prestige: {
          body: new THREE.MeshStandardMaterial({
            map: tGold.map, bumpMap: tGold.bumpMap, bumpScale: 0.04,
            roughnessMap: tGold.roughnessMap, roughness: 0.20, metalness: 0.65
          }),
          metal: new THREE.MeshStandardMaterial({
            map: tCarbon.map, color: 0x3b301c, roughness: 0.30, metalness: 0.55
          }),
          blade: new THREE.MeshStandardMaterial({
            map: tGold.map, bumpMap: tGold.bumpMap, bumpScale: 0.02,
            roughness: 0.14, metalness: 0.68
          }),
          bat: new THREE.MeshStandardMaterial({
            map: tGold.map, bumpMap: tGold.bumpMap, bumpScale: 0.036,
            roughnessMap: tGold.roughnessMap, roughness: 0.22, metalness: 0.64
          }),
          accent: new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
        },
        molten_lava: {
          body: lavaBody,
          metal: lavaBody,
          blade: lavaBody,
          bat: lavaBody,
          accent: lavaAccent
        }
      };

      // ===== Общие обтекаемые BufferGeometry =====
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, -0.036);
      bladeShape.quadraticCurveTo(0.75, -0.02, 1.44, 0.048);
      bladeShape.lineTo(1.58, 0.092);
      bladeShape.lineTo(1.42, 0.098);
      bladeShape.quadraticCurveTo(0.72, 0.048, 0, 0.038);
      bladeShape.closePath();
      const katanaBladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1
      });
      katanaBladeGeo.rotateY(Math.PI / 2);
      katanaBladeGeo.translate(-0.009, 0, -0.04);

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
      const batLatheGeo = new THREE.LatheGeometry(batPts, 12);
      batLatheGeo.rotateX(-Math.PI / 2);
      batLatheGeo.translate(0, 0, 0.28);

      this.geos = {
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
        katanaBlade: katanaBladeGeo,
        batBody: batLatheGeo,
        shell: new THREE.CylinderGeometry(0.016, 0.016, 0.068, 6),
        dust: new THREE.SphereGeometry(0.20, 6, 6)
      };
    },

    // Анимация пульсации лавовых трещин
    updateAnimatedMaterials(rawTime) {
      if (!this._lavaMats.length) return;
      const pulse = 1.05 + Math.sin(rawTime * 3.8) * 0.55;
      this._lavaMats[0].emissiveIntensity = pulse;
      const g = Math.floor(85 + (pulse - 0.5) * 65);
      this._lavaMats[1].color.setRGB(1.0, Math.min(0.65, g / 255), 0.02);
    },

    applyHeroSkin(rig, skinId) {
      if (!rig || !rig.skinSlots) return;
      this.init();
      const set = this.heroSkinMats[skinId] || this.heroSkinMats.spectre;
      const s = rig.skinSlots;
      s.suit.forEach((mesh) => { mesh.material = set.suit; });
      s.armor.forEach((mesh) => { mesh.material = set.armor; });
      s.trim.forEach((mesh) => { mesh.material = set.trim; });
      s.visor.forEach((mesh) => { mesh.material = set.visor; });
      s.accent.forEach((mesh) => { mesh.material = set.accent; });
      s.knee.forEach((mesh) => { mesh.material = set.knee; });
      if (rig.roninExtras) {
        rig.roninExtras.forEach((o) => { o.visible = !!set.showRonin; });
      }
      rig.activeSkinId = skinId;
    },

    applyWeaponSkin(weaponObj, skinId) {
      if (!weaponObj) return;
      this.init();
      const slots = weaponObj.userData && weaponObj.userData.skinSlots
        ? weaponObj.userData.skinSlots
        : (weaponObj.group && weaponObj.group.userData && weaponObj.group.userData.skinSlots);
      if (!slots) return;
      const set = this.weaponSkinMats[skinId] || this.weaponSkinMats.tactical_black;
      if (slots.body) slots.body.forEach((m) => { m.material = set.body; });
      if (slots.metal) slots.metal.forEach((m) => { m.material = set.metal; });
      if (slots.blade) slots.blade.forEach((m) => { m.material = set.blade; });
      if (slots.bat) slots.bat.forEach((m) => { m.material = set.bat; });
      if (slots.accent) slots.accent.forEach((m) => { m.material = set.accent; });
    },

    // ========== ДЕТАЛИЗИРОВАННОЕ ОРУЖИЕ ==========

    buildSMG(isSniper = false, isEnemy = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();
      const sLen = isSniper ? 1.52 : 1.0;
      const slots = { body: [], metal: [], accent: [] };

      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.115, 0.40 * sLen), m.gunBody);
      receiver.position.set(0, 0.04, -0.18 * sLen);
      g.add(receiver);
      if (!isEnemy) slots.body.push(receiver);

      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.04, 0.13), m.batMetal);
      bolt.position.set(0.025, 0.058, -0.14);
      g.add(bolt);

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.40 * sLen, 8), m.gunMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.052, -0.54 * sLen);
      g.add(barrel);
      if (!isEnemy) slots.metal.push(barrel);

      const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.026, 0.075, 8), m.gunMetal);
      brake.rotation.x = Math.PI / 2;
      brake.position.set(0, 0.052, -0.74 * sLen);
      g.add(brake);
      if (!isEnemy) slots.metal.push(brake);

      const handguard = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.22 * sLen, 4, 8), m.gunMetal);
      handguard.rotation.x = Math.PI / 2;
      handguard.position.set(0, 0.035, -0.44 * sLen);
      g.add(handguard);
      if (!isEnemy) slots.body.push(handguard);

      if (!isSniper) {
        const foreGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.11, 6), m.katanaWrap);
        foreGrip.position.set(0, -0.04, -0.40);
        foreGrip.rotation.x = -0.15;
        g.add(foreGrip);
      }

      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.10, 0.24), m.gunMetal);
      stock.position.set(0, 0.02, 0.13);
      stock.rotation.x = 0.07;
      g.add(stock);
      if (!isEnemy) slots.body.push(stock);

      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.068), m.katanaWrap);
      grip.position.set(0, -0.065, -0.02);
      grip.rotation.x = 0.26;
      g.add(grip);

      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.20, 0.08), m.gunMetal);
      mag.position.set(0, -0.11, -0.22);
      mag.rotation.x = -0.20;
      g.add(mag);
      if (!isEnemy) slots.metal.push(mag);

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
        if (!isEnemy) slots.metal.push(hood);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.038), m.holoGlass);
        glass.position.set(0, 0.125, -0.16);
        g.add(glass);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), isEnemy ? m.neonRed : m.neonCyan);
        dot.position.set(0, 0.125, -0.158);
        g.add(dot);
        if (!isEnemy) slots.accent.push(dot);
      }

      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.015, 0.28 * sLen),
        isEnemy ? m.neonOrange : m.gunAccent
      );
      rail.position.set(0, 0.10, -0.26 * sLen);
      g.add(rail);
      if (!isEnemy) slots.accent.push(rail);

      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.052, -0.78 * sLen);
      g.add(muzzle);

      const ejectionPort = new THREE.Object3D();
      ejectionPort.position.set(0.055, 0.055, -0.14);
      g.add(ejectionPort);

      g.userData.skinSlots = slots;
      return { group: g, muzzle, bolt, ejectionPort };
    },

    buildKatana(scale = 1.0) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();
      const slots = { blade: [], metal: [], accent: [] };

      const blade = new THREE.Mesh(this.geos.katanaBlade, m.katanaSteel);
      g.add(blade);
      slots.blade.push(blade);

      const edgePts = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        edgePts.push(new THREE.Vector3(0, -0.036 + t * t * 0.128, -0.04 - t * 1.48));
      }
      const edgeGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts), 10, 0.011, 5, false);
      const edge = new THREE.Mesh(edgeGeo, m.neonCyan);
      g.add(edge);
      slots.accent.push(edge);

      const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.022, 12), m.tsubaGold);
      tsuba.rotation.x = Math.PI / 2;
      tsuba.position.set(0, 0, -0.04);
      g.add(tsuba);
      slots.metal.push(tsuba);

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.36, 8), m.katanaWrap);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.16);
      g.add(handle);
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.005, 5, 8), m.neonCyan);
        ring.position.set(0, 0, 0.04 + i * 0.072);
        g.add(ring);
        slots.accent.push(ring);
      }

      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), m.tsubaGold);
      pommel.position.set(0, 0, 0.35);
      g.add(pommel);
      slots.metal.push(pommel);

      g.userData.skinSlots = slots;
      g.scale.setScalar(scale);
      return g;
    },

    buildBat(scale = 1.0, useCarbon = false) {
      this.init();
      const m = this.mats;
      const g = new THREE.Group();
      const slots = { bat: [], metal: [], accent: [] };

      const body = new THREE.Mesh(this.geos.batBody, useCarbon ? m.batCarbon : m.batWood);
      g.add(body);
      slots.bat.push(body);

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 8), m.katanaWrap);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 0, 0.02);
      g.add(grip);

      const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.076, 0.08, 12), m.batMetal);
      band1.rotation.x = Math.PI / 2;
      band1.position.set(0, 0, -0.95);
      g.add(band1);
      slots.metal.push(band1);

      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.081, 0.081, 0.10, 12), m.neonOrange);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(0, 0, -1.07);
      g.add(glow);
      slots.accent.push(glow);

      g.userData.skinSlots = slots;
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
      const matKnee = isHero ? m.neonCyan : matAccent;

      const skinSlots = { suit: [], armor: [], trim: [], visor: [], accent: [], knee: [] };
      const roninExtras = [];
      const reg = (slot, mesh) => { if (isHero) skinSlots[slot].push(mesh); return mesh; };

      const root = new THREE.Group();

      // ТАЗ (pelvis)
      const pelvis = new THREE.Group();
      pelvis.position.y = 0.96;
      root.add(pelvis);

      const pelvisMesh = reg('suit', new THREE.Mesh(g.pelvis, matSuit));
      pelvisMesh.scale.set(1.12, 1.0, 0.78);
      pelvis.add(pelvisMesh);

      const belt = reg('trim', new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.075, 10), matTrim));
      belt.position.y = 0.07;
      belt.scale.set(1.08, 1.0, 0.78);
      pelvis.add(belt);

      const buckle = reg('accent', new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.03), matAccent));
      buckle.position.set(0, 0.07, -0.155);
      pelvis.add(buckle);

      const holster = reg('trim', new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.11, 3, 6), matTrim));
      holster.position.set(0.20, -0.05, 0.0);
      pelvis.add(holster);

      // ВЕРХНЯЯ ЧАСТЬ ТЕЛА (spine)
      const spine = new THREE.Group();
      spine.position.y = 0.10;
      pelvis.add(spine);

      const abdomen = reg('suit', new THREE.Mesh(g.abdomen, matSuit));
      abdomen.position.y = 0.13;
      abdomen.scale.set(1.05, 1.0, 0.78);
      spine.add(abdomen);

      const chest = reg('armor', new THREE.Mesh(g.chest, matArmor));
      chest.position.y = 0.40;
      chest.scale.set(isMelee ? 1.15 : 1.06, 1.0, 0.74);
      spine.add(chest);

      const plate = reg('trim', new THREE.Mesh(g.chestPlate, matTrim));
      plate.position.set(0, 0.42, -0.11);
      plate.scale.set(1.22, 0.85, 0.55);
      spine.add(plate);

      const chestCore = reg('accent', new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 3, 6), matAccent));
      chestCore.rotation.z = Math.PI / 2;
      chestCore.position.set(0, 0.45, -0.185);
      spine.add(chestCore);

      const backPack = reg('trim', new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 4, 8), matTrim));
      backPack.position.set(0, 0.40, 0.18);
      backPack.scale.set(1.0, 1.0, 0.52);
      spine.add(backPack);

      const packGlow = reg('accent', new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.025), matAccent));
      packGlow.position.set(0, 0.44, 0.24);
      spine.add(packGlow);

      // Развевающийся темный шарф (4 сочлененных сегмента для «Кровавого Ронина»)
      let scarfSegments = [];
      if (isHero) {
        const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 6, 12), m.scarfMat);
        scarfCollar.rotation.x = Math.PI / 2 + 0.14;
        scarfCollar.position.set(0, 0.58, 0.0);
        scarfCollar.visible = false;
        spine.add(scarfCollar);
        roninExtras.push(scarfCollar);

        const scarfRoot = new THREE.Group();
        scarfRoot.position.set(0, 0.56, 0.13);
        scarfRoot.visible = false;
        spine.add(scarfRoot);
        roninExtras.push(scarfRoot);

        let parent = scarfRoot;
        const segGeo = new THREE.PlaneGeometry(0.19, 0.24);
        segGeo.translate(0, -0.12, 0);
        for (let i = 0; i < 4; i++) {
          const piv = new THREE.Group();
          if (i > 0) piv.position.set(0, -0.22, 0.0);
          const cloth = new THREE.Mesh(segGeo, m.scarfMat);
          cloth.scale.x = 1.0 - i * 0.12;
          piv.add(cloth);
          parent.add(piv);
          scarfSegments.push(piv);
          parent = piv;
        }
      }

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

      // ШЕЯ и ШЛЕМ
      const neck = new THREE.Group();
      neck.position.set(0, 0.58, 0);
      spine.add(neck);

      const neckMesh = reg('suit', new THREE.Mesh(g.neck, matSuit));
      neckMesh.position.y = 0.05;
      neck.add(neckMesh);

      const head = new THREE.Group();
      head.position.set(0, 0.12, 0);
      neck.add(head);

      const helmet = reg('armor', new THREE.Mesh(g.headDome, matArmor));
      helmet.position.y = 0.12;
      helmet.scale.set(0.95, 1.08, 1.08);
      head.add(helmet);

      if (isHero) {
        const visor = reg('visor', new THREE.Mesh(g.visorArc, m.heroVisor));
        visor.position.set(0, 0.13, 0.01);
        visor.rotation.y = Math.PI;
        head.add(visor);
        const strip = reg('accent', new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.011, 5, 12, 1.45), m.neonCyan));
        strip.rotation.x = Math.PI / 2;
        strip.rotation.z = Math.PI - 0.725;
        strip.position.set(0, 0.14, 0.01);
        head.add(strip);

        // Рожки / золотой гребень на шлеме Кровавого Ронина
        const crest = reg('trim', new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.11, 0.08), m.tsubaGold));
        crest.position.set(0, 0.25, -0.10);
        crest.rotation.x = -0.35;
        crest.visible = false;
        head.add(crest);
        roninExtras.push(crest);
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
        [-0.055, 0.055].forEach((ox) => {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), m.neonOrange);
          eye.position.set(ox, 0.13, -0.138);
          eye.scale.set(1.15, 0.75, 0.55);
          head.add(eye);
        });
      }

      // ===== РУКИ =====
      const makeArm = (side) => {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.285, 0.50, 0);
        spine.add(shoulder);

        const pad = reg('armor', new THREE.Mesh(g.shoulderCap, matArmor));
        pad.position.set(side * 0.02, 0.02, 0);
        pad.scale.set(isMelee ? 1.35 : 1.08, 0.85, 1.15);
        shoulder.add(pad);

        const padRim = reg('accent', new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.011, 5, 10, Math.PI), matAccent));
        padRim.position.set(side * 0.03, 0.03, 0);
        padRim.rotation.z = side * -0.5;
        shoulder.add(padRim);

        // Светящийся иероглиф на наплечнике для «Кровавого Ронина»
        if (isHero) {
          const kanji = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), m.kanjiMat);
          kanji.position.set(side * 0.125, 0.025, 0);
          kanji.rotation.y = side * (Math.PI / 2);
          kanji.visible = false;
          shoulder.add(kanji);
          roninExtras.push(kanji);
        }

        const upper = reg('suit', new THREE.Mesh(g.upperArm, matSuit));
        upper.position.y = -0.145;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.285;
        shoulder.add(elbow);

        elbow.add(reg('trim', new THREE.Mesh(g.jointSphere, matTrim)));

        const fore = reg('armor', new THREE.Mesh(g.foreArm, matArmor));
        fore.position.y = -0.13;
        elbow.add(fore);

        // Светящиеся энерго-полосы на предплечьях героя
        if (isHero) {
          const strip = reg('accent', new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.14, 0.026), matAccent));
          strip.position.set(side * 0.048, -0.13, -0.018);
          elbow.add(strip);
        }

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
        hand.add(reg('trim', new THREE.Mesh(g.hand, matTrim)));

        return { shoulder, elbow, hand };
      };

      const leftArm = makeArm(-1);
      const rightArm = makeArm(1);

      // ===== НОГИ =====
      const makeLeg = (side) => {
        const hip = new THREE.Group();
        hip.position.set(side * 0.13, -0.06, 0);
        pelvis.add(hip);

        hip.add(reg('suit', new THREE.Mesh(g.jointSphere, matSuit)));

        const thigh = reg('suit', new THREE.Mesh(g.thigh, matSuit));
        thigh.position.y = -0.215;
        hip.add(thigh);

        const thighArmor = reg('armor', new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 3, 6), matArmor));
        thighArmor.position.set(side * 0.015, -0.20, -0.04);
        thighArmor.scale.set(1.0, 1.0, 0.55);
        hip.add(thighArmor);

        const knee = new THREE.Group();
        knee.position.y = -0.43;
        hip.add(knee);

        knee.add(reg('armor', new THREE.Mesh(g.kneeSphere, matArmor)));
        const kneeAccent = reg('knee', new THREE.Mesh(new THREE.SphereGeometry(0.046, 6, 6), matKnee));
        kneeAccent.position.set(0, 0, -0.055);
        kneeAccent.scale.set(1.0, 0.72, 0.45);
        knee.add(kneeAccent);

        const shin = reg('armor', new THREE.Mesh(g.shin, matArmor));
        shin.position.y = -0.205;
        knee.add(shin);

        const foot = new THREE.Group();
        foot.position.set(0, -0.42, 0);
        knee.add(foot);

        const boot = reg('trim', new THREE.Mesh(g.boot, matTrim));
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

      const rig = {
        root, pelvis, spine, neck, head,
        leftArm, rightArm, leftLeg, rightLeg,
        backSMG, backKatana, backBat, chestCore,
        scarfSegments, roninExtras, skinSlots,
        flashableMeshes,
        activeSkinId: 'spectre'
      };
      return rig;
    }
  };

  window.PulseGame.Models = Models;
})();
