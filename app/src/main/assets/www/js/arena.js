/**
 * Мульти-аренный модуль ChronoDash с 3 полноценными паркур-картами,
 * процедурными текстурами (map / bumpMap / roughnessMap), небосводами,
 * атмосферным туманом FogExp2 и точечными неоновыми источниками света:
 *  1) rooftops — «Неоновый Небоскреб» (крыши, пропасть, голограммы, мостики, трамплины)
 *  2) foundry  — «Индустриальный Док» (контейнеры, краны, трубы, длинные рампы, коридоры)
 *  3) zen      — «Храм Ветров» (светлый кибер-храм, колонны, ярусы, арки, красно-золотой неон)
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const ARENA_HALF = 48;

  const MAP_LIST = [
    { id: 'rooftops', name: 'Неоновый Небоскреб', sub: 'Крыши · Пропасть · Голограммы' },
    { id: 'foundry',  name: 'Индустриальный Док', sub: 'Контейнеры · Краны · Рампы' },
    { id: 'zen',      name: 'Храм Ветров',        sub: 'Колонны · Арки · Ярусы' }
  ];

  function cloneTexSet(src, rx, ry) {
    if (!src) return null;
    const dup = (t) => {
      if (!t) return null;
      const c = t.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    return { map: dup(src.map), bumpMap: dup(src.bumpMap), roughnessMap: dup(src.roughnessMap) };
  }

  function makeTexturedMat(texSet, opts = {}) {
    return new THREE.MeshStandardMaterial({
      map: texSet ? texSet.map : null,
      bumpMap: texSet ? texSet.bumpMap : null,
      bumpScale: opts.bumpScale !== undefined ? opts.bumpScale : 0.05,
      roughnessMap: texSet ? texSet.roughnessMap : null,
      roughness: opts.roughness !== undefined ? opts.roughness : 0.78,
      metalness: opts.metalness !== undefined ? opts.metalness : 0.16,
      color: opts.color !== undefined ? opts.color : 0xffffff,
      emissive: opts.emissive !== undefined ? opts.emissive : 0x000000,
      emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0
    });
  }

  const Arena = {
    MAP_LIST,
    currentMapId: 'rooftops',
    group: null,
    colliders: [],
    ramps: [],
    jumpPads: [],
    botSpawns: { assault: [], sniper: [] },
    playerSpawns: [],
    shootableMeshes: [],
    animPads: [],
    hasAbyss: false,
    floorBaseY: 0,
    killY: -14,

    build(scene, mapId) {
      const id = mapId || this.currentMapId || 'rooftops';
      this.currentMapId = id;

      // Удаляем предыдущую арену при смене карты
      if (this.group) {
        scene.remove(this.group);
      }
      this.group = new THREE.Group();
      scene.add(this.group);

      this.colliders = [];
      this.ramps = [];
      this.jumpPads = [];
      this.shootableMeshes = [];
      this.animPads = [];
      this.botSpawns = { assault: [], sniper: [] };
      this.playerSpawns = [];
      this.hasAbyss = false;
      this.floorBaseY = 0;
      this.killY = -14;

      const T = window.PulseGame.Textures;
      if (!T._cache) T.init(null);

      if (id === 'foundry') {
        this._buildFoundry(scene, this.group, T);
      } else if (id === 'zen') {
        this._buildZen(scene, this.group, T);
      } else {
        this._buildRooftops(scene, this.group, T);
      }
    },

    isOverSolid(x, z) {
      if (!this.hasAbyss) return true;
      for (let i = 0; i < this.colliders.length; i++) {
        const b = this.colliders[i];
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
          return true;
        }
      }
      return false;
    },

    _addSkyDome(group, skyTex) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(210, 20, 14),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      );
      group.add(dome);
    },

    _makeHelpers(group, accentA, accentB, matWallRun) {
      const addBox = (cx, cy, cz, w, h, d, mat, opts = {}) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.wallRun ? matWallRun : mat);
        mesh.position.set(cx, cy, cz);
        group.add(mesh);
        this.shootableMeshes.push(mesh);

        if (opts.wallRun) {
          const isAlongZ = d > w;
          const stripThick = 0.24;
          [cy + h * 0.34, cy - h * 0.30].forEach((sy) => {
            const sg = isAlongZ
              ? new THREE.BoxGeometry(w + 0.08, stripThick, d * 0.96)
              : new THREE.BoxGeometry(w * 0.96, stripThick, d + 0.08);
            const sm = new THREE.Mesh(sg, accentA);
            sm.position.set(cx, sy, cz);
            group.add(sm);
          });
        }

        if (opts.trimB) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.20, d + 0.14), accentB);
          trim.position.set(cx, cy + h * 0.5 - 0.06, cz);
          group.add(trim);
        }

        if (!opts.decorOnly) {
          this.colliders.push({
            minX: cx - w / 2, maxX: cx + w / 2,
            minY: cy - h / 2, maxY: cy + h / 2,
            minZ: cz - d / 2, maxZ: cz + d / 2,
            wallRun: !!opts.wallRun,
            vaultable: !!opts.vaultable,
            ledge: opts.ledge !== false
          });
        }
        return mesh;
      };

      const addRamp = (cx, cz, w, d, yLow, yHigh, axis, dir, mat) => {
        const span = axis === 'z' ? d : w;
        const height = yHigh - yLow;
        const length = Math.hypot(span, height);
        const angle = Math.atan2(height, span);
        const geo = axis === 'z'
          ? new THREE.BoxGeometry(w, 0.55, length)
          : new THREE.BoxGeometry(length, 0.55, d);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, (yLow + yHigh) / 2 - 0.27, cz);
        if (axis === 'z') mesh.rotation.x = dir > 0 ? -angle : angle;
        else mesh.rotation.z = dir > 0 ? angle : -angle;
        group.add(mesh);
        this.shootableMeshes.push(mesh);

        const edgeGeo = axis === 'z'
          ? new THREE.BoxGeometry(0.18, 0.66, length)
          : new THREE.BoxGeometry(length, 0.66, 0.18);
        [-1, 1].forEach((s) => {
          const edge = new THREE.Mesh(edgeGeo, accentB);
          edge.position.set(
            axis === 'z' ? cx + s * (w / 2 - 0.12) : cx,
            (yLow + yHigh) / 2 - 0.14,
            axis === 'x' ? cz + s * (d / 2 - 0.12) : cz
          );
          if (axis === 'z') edge.rotation.x = dir > 0 ? -angle : angle;
          else edge.rotation.z = dir > 0 ? angle : -angle;
          group.add(edge);
        });

        this.ramps.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          yLow, yHigh, axis, dir
        });
      };

      const addJumpPad = (x, y, z, boostY, boostX = 0, boostZ = 0, baseMat) => {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.4, 0.35, 16), baseMat);
        base.position.set(x, y + 0.18, z);
        group.add(base);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.18, 16), accentB);
        core.position.set(x, y + 0.34, z);
        group.add(core);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.88, 0.12, 8, 24), accentA);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, y + 0.56, z);
        group.add(ring);
        this.animPads.push({ ring, baseY: y + 0.56, phase: Math.random() * Math.PI * 2 });
        this.jumpPads.push({ x, y, z, radius: 2.35, boostY, boostX, boostZ });
      };

      // Низкие ворота / лазерная балка для подката (просвет снизу 1.18 м: стоя 1.80 не пройти, в подкате 0.85 легко!)
      const addSlideGate = (cx, baseY, cz, width, alongX, pillarMat) => {
        const beamH = 0.65;
        const beamBottom = baseY + 1.18;
        const beamCY = beamBottom + beamH / 2;
        const pillarH = beamBottom + beamH + 0.4 - baseY;
        const pCY = baseY + pillarH / 2;
        const half = width / 2;

        // Вертикальные опоры
        if (alongX) {
          addBox(cx - half, pCY, cz, 0.65, pillarH, 0.65, pillarMat, { ledge: false });
          addBox(cx + half, pCY, cz, 0.65, pillarH, 0.65, pillarMat, { ledge: false });
          addBox(cx, beamCY, cz, width - 0.3, beamH, 0.85, pillarMat, { ledge: false });
          const laser = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.12, 0.96), accentB);
          laser.position.set(cx, beamBottom + 0.06, cz);
          group.add(laser);
        } else {
          addBox(cx, pCY, cz - half, 0.65, pillarH, 0.65, pillarMat, { ledge: false });
          addBox(cx, pCY, cz + half, 0.65, pillarH, 0.65, pillarMat, { ledge: false });
          addBox(cx, beamCY, cz, 0.85, beamH, width - 0.3, pillarMat, { ledge: false });
          const laser = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, width - 0.3), accentB);
          laser.position.set(cx, beamBottom + 0.06, cz);
          group.add(laser);
        }
      };

      return { addBox, addRamp, addJumpPad, addSlideGate };
    },

    // =========================================================================
    // КАРТА 1: «Неоновый Небоскреб» (Cyber Rooftops) — крыши и пропасть внизу!
    // =========================================================================
    _buildRooftops(scene, group, T) {
      this.hasAbyss = true;
      this.floorBaseY = -999;
      this.killY = -14;

      scene.background = new THREE.Color(0x10132a);
      scene.fog = new THREE.FogExp2(0x151833, 0.0082);
      this._addSkyDome(group, T.get('skyRooftops'));

      const hemi = new THREE.HemisphereLight(0x88a4ff, 0x261233, 0.92);
      group.add(hemi);
      const sun = new THREE.DirectionalLight(0xff8e6b, 1.05);
      sun.position.set(42, 48, -36);
      group.add(sun);
      const rim = new THREE.DirectionalLight(0x00e5ff, 0.65);
      rim.position.set(-40, 22, 34);
      group.add(rim);

      // Неоновые точечные источники от вывесок
      const pt1 = new THREE.PointLight(0x00e5ff, 1.6, 42);
      pt1.position.set(-14, 12, -8);
      group.add(pt1);
      const pt2 = new THREE.PointLight(0xff2d95, 1.5, 42);
      pt2.position.set(16, 12, 8);
      group.add(pt2);

      const matRoof = makeTexturedMat(cloneTexSet(T.get('concreteRooftop'), 3, 3), { roughness: 0.72, metalness: 0.20 });
      const matDeck = makeTexturedMat(cloneTexSet(T.get('deckRooftop'), 2, 2), { roughness: 0.56, metalness: 0.30 });
      const matFacade = new THREE.MeshStandardMaterial({ map: T.get('facadeNight').map, roughness: 0.65, metalness: 0.25 });
      const matWallRun = makeTexturedMat(cloneTexSet(T.get('wallRunCyan'), 2, 1), { roughness: 0.5, metalness: 0.25, emissive: 0x003344, emissiveIntensity: 0.5 });
      const matNeonC = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      const matNeonM = new THREE.MeshBasicMaterial({ color: 0xff2d95 });
      const matBill1 = new THREE.MeshBasicMaterial({ map: T.get('billboardCyan'), side: THREE.DoubleSide });
      const matBill2 = new THREE.MeshBasicMaterial({ map: T.get('billboardMag'), side: THREE.DoubleSide });

      const { addBox, addRamp, addJumpPad, addSlideGate } = this._makeHelpers(group, matNeonC, matNeonM, matWallRun);

      // Вспомогательная крыша небоскреба (тело уходит глубоко в пропасть)
      const addBuilding = (cx, topY, cz, w, d, opts = {}) => {
        const bodyH = 42;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, bodyH, d - 0.3), matFacade);
        body.position.set(cx, topY - bodyH / 2 - 0.6, cz);
        group.add(body);
        addBox(cx, topY - 0.6, cz, w, 1.2, d, matRoof, { trimB: opts.trimB !== false, ledge: true });
      };

      // Центральная главная крыша (y = 0)
      addBuilding(0, 0, 0, 22, 22);
      // 4 угловых / периферийных небоскреба вокруг пропасти
      addBuilding(-26, 2.5, -22, 20, 18);
      addBuilding(26, 3.0, -22, 20, 18);
      addBuilding(-24, 1.5, 24, 20, 18);
      addBuilding(24, 2.0, 24, 20, 18);
      // Стартовая южная крыша (соединена мостиком и трамплином)
      addBuilding(0, 0, 30, 18, 14);
      // Высокая северная вышка-платформа
      addBuilding(0, 6.0, -30, 18, 12);

      // Узкие светящиеся sky-мостики между зданиями
      addBox(0, -0.35, 17, 5.2, 0.7, 13, matDeck, { trimB: true });
      addBox(-14, 1.0, -11, 13, 0.7, 4.0, matDeck, { trimB: true });
      addBox(14, 1.2, -11, 13, 0.7, 4.0, matDeck, { trimB: true });
      addBox(-14, 0.5, 14, 13, 0.7, 4.0, matDeck, { trimB: true });
      addBox(14, 0.8, 14, 13, 0.7, 4.0, matDeck, { trimB: true });
      addBox(-25, 1.8, 1, 4.2, 0.7, 29, matDeck, { trimB: true });
      addBox(25, 2.2, 1, 4.2, 0.7, 29, matDeck, { trimB: true });

      // Наклонные рампы для подъема на северную вышку и центр
      addRamp(0, -17.5, 5.6, 13, 0, 6.0, 'z', -1, matDeck);
      addBox(0, 3.6, -2.5, 6.4, 7.2, 1.2, matWallRun, { wallRun: true }); // Центральный wall-run щит

      // Стены для Wall-Run НАД пропастью и между небоскребами!
      addBox(-9.5, 4.6, 17, 1.3, 7.8, 12, matWallRun, { wallRun: true });
      addBox(9.5, 4.6, 17, 1.3, 7.8, 12, matWallRun, { wallRun: true });
      addBox(-14, 5.8, 0, 1.3, 8.2, 15, matWallRun, { wallRun: true });
      addBox(14, 5.8, 0, 1.3, 8.2, 15, matWallRun, { wallRun: true });

      // Укрытия и вентиляционные блоки на крышах (Auto-Vault 0.92–1.15 м)
      [[-5, -5], [5, 5], [-26, -18], [26, -18], [-22, 22], [22, 22], [-5, 30], [5, 30]].forEach(([x, z], i) => {
        const y = z < -12 ? (x < 0 ? 2.5 : 3.0) : (z > 18 && Math.abs(x) > 12 ? (x < 0 ? 1.5 : 2.0) : 0);
        addBox(x, y + 0.48, z, i % 2 === 0 ? 3.8 : 1.3, 0.96, i % 2 === 0 ? 1.3 : 3.8, matRoof, { vaultable: true, trimB: true });
      });

      // Низкие лазерные ворота для подката и невысокая ступенька (auto-step 0.34 м)
      addSlideGate(0, 0, 14, 4.8, true, matRoof);
      addSlideGate(0, 0, 5.5, 6.2, true, matRoof);
      addBox(0, 0.17, 23.5, 5.2, 0.34, 2.2, matDeck, { trimB: false });

      // Трамплины между крышами
      addJumpPad(0, 0, 26, 20.5, 0, -10, matDeck);
      addJumpPad(-22, 1.5, 20, 21.5, 4, -8, matDeck);
      addJumpPad(22, 2.0, 20, 21.5, -4, -8, matDeck);
      addJumpPad(-8, 0, -6, 20.5, 3, -8, matDeck);
      addJumpPad(8, 0, -6, 20.5, -3, -8, matDeck);

      // Крупные парящие голографические рекламные щиты
      const b1 = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), matBill1);
      b1.position.set(-28, 16, -34);
      b1.rotation.y = 0.45;
      group.add(b1);
      const b2 = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), matBill2);
      b2.position.set(28, 17, -34);
      b2.rotation.y = -0.45;
      group.add(b2);
      const b3 = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), matBill1);
      b3.position.set(0, 18, -42);
      group.add(b3);

      // Дальние небоскребы в тумане пропасти
      const bgTowers = [
        [-68, -68, 22, 95, 22], [72, -62, 26, 110, 24], [-82, 12, 24, 78, 28],
        [80, 16, 22, 86, 24], [0, -88, 36, 105, 22], [-58, 72, 24, 74, 24], [62, 74, 22, 84, 22]
      ];
      bgTowers.forEach(([x, z, w, h, d], idx) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matFacade);
        m.position.set(x, h * 0.5 - 52, z);
        group.add(m);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.8, d + 0.5), idx % 2 === 0 ? matNeonC : matNeonM);
        cap.position.set(x, h - 52, z);
        group.add(cap);
      });

      this.playerSpawns = [{ x: 0, y: 0.2, z: 32, yaw: 0 }];
      this.botSpawns.assault = [
        { x: -24, y: 2.7, z: -22, minX: -32, maxX: -18, minZ: -28, maxZ: -16 },
        { x: 24, y: 3.2, z: -22, minX: 18, maxX: 32, minZ: -28, maxZ: -16 },
        { x: 0, y: 0.2, z: -3, minX: -8, maxX: 8, minZ: -8, maxZ: 6 },
        { x: -24, y: 1.7, z: 24, minX: -31, maxX: -17, minZ: 18, maxZ: 30 },
        { x: 24, y: 2.2, z: 24, minX: 17, maxX: 31, minZ: 18, maxZ: 30 },
        { x: 0, y: 0.2, z: 6, minX: -7, maxX: 7, minZ: 1, maxZ: 9 }
      ];
      this.botSpawns.sniper = [
        { x: 0, y: 6.2, z: -30 },
        { x: -29, y: 2.7, z: -26 },
        { x: 29, y: 3.2, z: -26 }
      ];
    },

    // =========================================================================
    // КАРТА 2: «Индустриальный Док» (Cargo Foundry) — контейнеры, краны, рампы!
    // =========================================================================
    _buildFoundry(scene, group, T) {
      this.hasAbyss = false;
      this.floorBaseY = 0;

      scene.background = new THREE.Color(0x3a322c);
      scene.fog = new THREE.FogExp2(0x362f29, 0.0072);
      this._addSkyDome(group, T.get('skyFoundry'));

      const hemi = new THREE.HemisphereLight(0xffe0b5, 0x3b3532, 0.98);
      group.add(hemi);
      const sun = new THREE.DirectionalLight(0xffcb88, 1.15);
      sun.position.set(34, 52, 26);
      group.add(sun);
      const rim = new THREE.DirectionalLight(0x6bdcff, 0.48);
      rim.position.set(-40, 26, -32);
      group.add(rim);

      const pt1 = new THREE.PointLight(0xff8f00, 1.5, 44);
      pt1.position.set(-16, 13, 0);
      group.add(pt1);
      const pt2 = new THREE.PointLight(0x00e5ff, 1.2, 40);
      pt2.position.set(16, 12, 0);
      group.add(pt2);

      const matFloor = makeTexturedMat(cloneTexSet(T.get('deckFoundry'), 18, 18), { roughness: 0.78, metalness: 0.22 });
      const matConc = makeTexturedMat(cloneTexSet(T.get('concreteDark'), 2, 2), { roughness: 0.85, metalness: 0.14 });
      const matContR = makeTexturedMat(cloneTexSet(T.get('containerRed'), 2, 1), { roughness: 0.65, metalness: 0.24 });
      const matContT = makeTexturedMat(cloneTexSet(T.get('containerTeal'), 2, 1), { roughness: 0.65, metalness: 0.24 });
      const matContA = makeTexturedMat(cloneTexSet(T.get('containerAmber'), 2, 1), { roughness: 0.65, metalness: 0.24 });
      const matWallRun = makeTexturedMat(cloneTexSet(T.get('wallRunOrange'), 3, 1), { roughness: 0.52, metalness: 0.26, emissive: 0x331600, emissiveIntensity: 0.45 });
      const matPipe = makeTexturedMat(cloneTexSet(T.get('gunMetal'), 2, 1), { roughness: 0.42, metalness: 0.42 });
      const matNeonO = new THREE.MeshBasicMaterial({ color: 0xff8f00 });
      const matNeonC = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

      const { addBox, addRamp, addJumpPad, addSlideGate } = this._makeHelpers(group, matNeonO, matNeonC, matWallRun);

      // Пол дока
      const floor = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2, 2, ARENA_HALF * 2), matFloor);
      floor.position.set(0, -1, 0);
      group.add(floor);
      this.shootableMeshes.push(floor);

      // Периметр склада
      const wH = 13;
      addBox(0, wH / 2, -ARENA_HALF, ARENA_HALF * 2, wH, 2.2, matConc, { wallRun: true, ledge: false });
      addBox(0, wH / 2, ARENA_HALF, ARENA_HALF * 2, wH, 2.2, matConc, { wallRun: true, ledge: false });
      addBox(-ARENA_HALF, wH / 2, 0, 2.2, wH, ARENA_HALF * 2, matConc, { wallRun: true, ledge: false });
      addBox(ARENA_HALF, wH / 2, 0, 2.2, wH, ARENA_HALF * 2, matConc, { wallRun: true, ledge: false });

      // Ряды грузовых контейнеров (многоуровневые!) + узкие коридоры для ближнего боя
      addBox(-16, 2.2, -16, 12, 4.4, 5.2, matContR, { trimB: true });
      addBox(-16, 6.6, -16, 12, 4.4, 5.2, matContA);
      addBox(16, 2.2, -16, 12, 4.4, 5.2, matContT, { trimB: true });
      addBox(16, 6.6, -16, 12, 4.4, 5.2, matContR);

      addBox(-16, 2.2, 16, 12, 4.4, 5.2, matContT, { trimB: true });
      addBox(16, 2.2, 16, 12, 4.4, 5.2, matContA, { trimB: true });

      addBox(-28, 2.2, 0, 5.4, 4.4, 15, matContA, { trimB: true });
      addBox(28, 2.2, 0, 5.4, 4.4, 15, matContR, { trimB: true });

      // Центральный погрузочный мост + длинные рампы для скоростных подкатов!
      addBox(0, 4.4, 0, 14, 0.8, 12, matConc, { trimB: true });
      addRamp(0, -14.5, 6.5, 17, 0, 4.4, 'z', 1, matFloor);
      addRamp(0, 14.5, 6.5, 17, 0, 4.4, 'z', -1, matFloor);
      addRamp(-16.5, 0, 19, 5.6, 0, 4.4, 'x', 1, matFloor);
      addRamp(16.5, 0, 19, 5.6, 0, 4.4, 'x', -1, matFloor);

      // Wall-run перегородки вдоль погрузочного канала
      addBox(-8, 4.6, -16, 1.3, 8.2, 12, matWallRun, { wallRun: true });
      addBox(8, 4.6, 16, 1.3, 8.2, 12, matWallRun, { wallRun: true });
      addBox(-36, 5.2, -16, 1.5, 9.0, 22, matWallRun, { wallRun: true });
      addBox(36, 5.2, 16, 1.5, 9.0, 22, matWallRun, { wallRun: true });

      // Верхние пешеходные мостки (catwalks) и башни
      addBox(-34, 4.5, -34, 12, 9.0, 12, matConc, { trimB: true });
      addBox(34, 4.5, -34, 12, 9.0, 12, matConc, { trimB: true });
      addBox(0, 8.8, -16, 20, 0.8, 3.6, matPipe, { trimB: true });

      // Подвесные портовые краны и толстые индустриальные трубы (декор масштаба!)
      [-22, 22].forEach((cz) => {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(88, 2.2, 2.2), matContA);
        beam.position.set(0, 22, cz);
        group.add(beam);
        [-38, 38].forEach((cx) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(2.2, 22, 2.2), matPipe);
          leg.position.set(cx, 11, cz);
          group.add(leg);
        });
      });
      [-43, 43].forEach((px) => {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 86, 10), matPipe);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(px, 14.5, 0);
        group.add(pipe);
      });

      // Низкие промышленные балки/ворота для подката, столы Vault и ступеньки (auto-step 0.35 м)
      addSlideGate(0, 0, 24.5, 7.6, true, matPipe);
      addSlideGate(-16, 0, 8, 5.8, false, matPipe);
      addSlideGate(16, 0, -8, 5.8, false, matPipe);
      addBox(-7, 0.48, 22, 4.2, 0.96, 1.4, matContA, { vaultable: true, trimB: true });
      addBox(7, 0.48, 22, 4.2, 0.96, 1.4, matContT, { vaultable: true, trimB: true });
      addBox(0, 0.175, 29, 6.4, 0.35, 2.4, matConc);

      // Трамплины на верхние контейнеры и кран-мостки
      addJumpPad(-26, 0, -24, 21, 5, 2, matConc);
      addJumpPad(26, 0, -24, 21, -5, 2, matConc);
      addJumpPad(-8, 0, 25, 18.5, 0, -6, matConc);
      addJumpPad(8, 0, -25, 18.5, 0, 6, matConc);

      this.playerSpawns = [{ x: 0, y: 0.2, z: 32, yaw: 0 }];
      this.botSpawns.assault = [
        { x: -16, y: 9.0, z: -16, minX: -21, maxX: -11, minZ: -18, maxZ: -14 },
        { x: 16, y: 9.0, z: -16, minX: 11, maxX: 21, minZ: -18, maxZ: -14 },
        { x: 0, y: 5.0, z: 0, minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
        { x: -16, y: 4.6, z: 16, minX: -21, maxX: -11, minZ: 14, maxZ: 18 },
        { x: 16, y: 4.6, z: 16, minX: 11, maxX: 21, minZ: 14, maxZ: 18 },
        { x: -12, y: 0.2, z: -4, minX: -20, maxX: -8, minZ: -8, maxZ: 6 }
      ];
      this.botSpawns.sniper = [
        { x: -34, y: 9.2, z: -34 },
        { x: 34, y: 9.2, z: -34 },
        { x: 0, y: 9.4, z: -16 }
      ];
    },

    // =========================================================================
    // КАРТА 3: «Храм Ветров» (Zen Citadel) — светлый кибер-храм, арки, колонны!
    // =========================================================================
    _buildZen(scene, group, T) {
      this.hasAbyss = false;
      this.floorBaseY = 0;

      scene.background = new THREE.Color(0xdce8f2);
      scene.fog = new THREE.FogExp2(0xe6dfd3, 0.0056);
      this._addSkyDome(group, T.get('skyZen'));

      const hemi = new THREE.HemisphereLight(0xfff9f0, 0x8d8273, 1.08);
      group.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff0d1, 1.2);
      sun.position.set(36, 62, 32);
      group.add(sun);
      const rim = new THREE.DirectionalLight(0xffb56b, 0.46);
      rim.position.set(-42, 26, -34);
      group.add(rim);

      const pt1 = new THREE.PointLight(0xff3d3d, 1.15, 38);
      pt1.position.set(0, 12, 0);
      group.add(pt1);

      const matFloor = makeTexturedMat(cloneTexSet(T.get('deckZen'), 16, 16), { roughness: 0.62, metalness: 0.08 });
      const matStone = makeTexturedMat(cloneTexSet(T.get('zenStone'), 2, 2), { roughness: 0.54, metalness: 0.10 });
      const matRed = makeTexturedMat(cloneTexSet(T.get('zenDark'), 2, 1), { roughness: 0.45, metalness: 0.20 });
      const matWallRun = makeTexturedMat(cloneTexSet(T.get('wallRunGoldRed'), 2, 1), { roughness: 0.45, metalness: 0.22, emissive: 0x3a0808, emissiveIntensity: 0.45 });
      const matNeonRed = new THREE.MeshBasicMaterial({ color: 0xff2a38 });
      const matGold = new THREE.MeshStandardMaterial({ color: 0xf4c456, emissive: 0x452f00, roughness: 0.28, metalness: 0.45 });

      const { addBox, addRamp, addJumpPad, addSlideGate } = this._makeHelpers(group, matNeonRed, matGold, matWallRun);

      // Светлый каменный пол двора
      const floor = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2, 2, ARENA_HALF * 2), matFloor);
      floor.position.set(0, -1, 0);
      group.add(floor);
      this.shootableMeshes.push(floor);

      // Периметр цитадели
      const wH = 12;
      addBox(0, wH / 2, -ARENA_HALF, ARENA_HALF * 2, wH, 2.2, matStone, { wallRun: true, ledge: false });
      addBox(0, wH / 2, ARENA_HALF, ARENA_HALF * 2, wH, 2.2, matStone, { wallRun: true, ledge: false });
      addBox(-ARENA_HALF, wH / 2, 0, 2.2, wH, ARENA_HALF * 2, matStone, { wallRun: true, ledge: false });
      addBox(ARENA_HALF, wH / 2, 0, 2.2, wH, ARENA_HALF * 2, matStone, { wallRun: true, ledge: false });

      // Многоярусный центральный алтарь (2 ступени: y = 3.2 и y = 6.4)
      addBox(0, 1.6, 0, 22, 3.2, 22, matStone, { trimB: true });
      addBox(0, 4.8, 0, 11, 3.2, 11, matRed, { trimB: true });

      // Широкие лестницы-рампы со всех 4 сторон
      addRamp(0, 15.5, 8.0, 9.5, 0, 3.2, 'z', -1, matStone);
      addRamp(0, -15.5, 8.0, 9.5, 0, 3.2, 'z', 1, matStone);
      addRamp(-15.5, 0, 9.5, 8.0, 0, 3.2, 'x', 1, matStone);
      addRamp(15.5, 0, 9.5, 8.0, 0, 3.2, 'x', -1, matStone);

      // Высокие паркур-стены (длинный непрерывный бег!) между колоннами храма
      addBox(-19, 6.2, 0, 1.5, 11.0, 26, matWallRun, { wallRun: true });
      addBox(19, 6.2, 0, 1.5, 11.0, 26, matWallRun, { wallRun: true });
      addBox(0, 6.2, -23, 24, 10.5, 1.5, matWallRun, { wallRun: true });

      // Красные Тории-арки для силуэта и вертикальной перспективы!
      const addTorii = (tx, tz, rotY) => {
        const tg = new THREE.Group();
        tg.position.set(tx, 0, tz);
        tg.rotation.y = rotY;
        const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 14, 10), matRed);
        pL.position.set(-5.2, 7, 0);
        tg.add(pL);
        const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 14, 10), matRed);
        pR.position.set(5.2, 7, 0);
        tg.add(pR);
        const top1 = new THREE.Mesh(new THREE.BoxGeometry(14.6, 1.2, 1.4), matRed);
        top1.position.set(0, 13.8, 0);
        tg.add(top1);
        const topGold = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.35, 1.6), matGold);
        topGold.position.set(0, 14.5, 0);
        tg.add(topGold);
        const mid = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.7, 0.9), matGold);
        mid.position.set(0, 11.4, 0);
        tg.add(mid);
        group.add(tg);
      };
      addTorii(0, 26, 0);
      addTorii(0, -34, 0);
      addTorii(-32, 0, Math.PI / 2);
      addTorii(32, 0, Math.PI / 2);

      // 4 угловых павильона-вышки
      [[-32, -32], [32, -32], [-32, 32], [32, 32]].forEach(([tx, tz]) => {
        addBox(tx, 4.8, tz, 11, 9.6, 11, matStone, { trimB: true });
        // Колонны павильона
        const roof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 3.2, 4), matRed);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(tx, 15.8, tz);
        group.add(roof);
        [-4.5, 4.5].forEach((ox) => {
          [-4.5, 4.5].forEach((oz) => {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 5.2, 8), matRed);
            col.position.set(tx + ox, 12.2, tz + oz);
            group.add(col);
          });
        });
      });

      // Низкие храмовые перекладины для подката, каменные скамьи Vault и ступени (auto-step 0.32 м)
      addSlideGate(0, 0, 23, 7.6, true, matRed);
      addSlideGate(-12, 0, 12, 5.6, false, matRed);
      addSlideGate(12, 0, -12, 5.6, false, matRed);
      addBox(-6, 0.46, 20, 4.0, 0.92, 1.3, matStone, { vaultable: true, trimB: true });
      addBox(6, 0.46, 20, 4.0, 0.92, 1.3, matStone, { vaultable: true, trimB: true });
      addBox(0, 0.16, 28, 8.0, 0.32, 2.6, matStone);

      // Трамплины в углах двора
      addJumpPad(-22, 0, -22, 22, -4, -4, matStone);
      addJumpPad(22, 0, -22, 22, 4, -4, matStone);
      addJumpPad(-22, 0, 22, 22, -4, 4, matStone);
      addJumpPad(22, 0, 22, 22, 4, 4, matStone);

      // Дальние каменные пики за стенами храма
      [[-76, -68, 22, 64], [78, -70, 26, 72], [-84, 34, 20, 56], [82, 36, 22, 58]].forEach(([x, z, r, h]) => {
        const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), matStone);
        peak.position.set(x, h * 0.45 - 12, z);
        group.add(peak);
      });

      this.playerSpawns = [{ x: 0, y: 0.2, z: 33, yaw: 0 }];
      this.botSpawns.assault = [
        { x: -7, y: 3.4, z: -7, minX: -9, maxX: -2, minZ: -9, maxZ: 9 },
        { x: 7, y: 3.4, z: 7, minX: 2, maxX: 9, minZ: -9, maxZ: 9 },
        { x: 0, y: 6.6, z: 0, minX: -4, maxX: 4, minZ: -4, maxZ: 4 },
        { x: -24, y: 0.2, z: -12, minX: -29, maxX: -21, minZ: -20, maxZ: 20 },
        { x: 24, y: 0.2, z: 12, minX: 21, maxX: 29, minZ: -20, maxZ: 20 },
        { x: 0, y: 0.2, z: -30, minX: -12, maxX: 12, minZ: -36, maxZ: -26 }
      ];
      this.botSpawns.sniper = [
        { x: -32, y: 9.8, z: -32 },
        { x: 32, y: 9.8, z: -32 },
        { x: -32, y: 9.8, z: 32 }
      ];
    },

    update(scaledDt, rawTime) {
      for (let i = 0; i < this.animPads.length; i++) {
        const p = this.animPads[i];
        const wave = (rawTime * 1.4 + p.phase) % 1;
        p.ring.position.y = p.baseY + wave * 1.8;
        const s = 0.8 + wave * 0.45;
        p.ring.scale.set(s, s, s);
      }
    }
  };

  window.PulseGame.Arena = Arena;
  window.PulseGame.ARENA_HALF = ARENA_HALF;
})();
