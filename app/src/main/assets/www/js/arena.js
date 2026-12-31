/**
 * Модуль вертикальной Low-Poly паркур-арены.
 * Архитектура в духе Mirror's Edge / Titanfall Gauntlet:
 * - Светлый индустриально-футуристичный день с четким контрастом
 * - Яркий бирюзовый (#00e5ff) маркирует стены для Wall-Run
 * - Яркий оранжевый (#ff6d00) маркирует уступы (Mantle/Vault) и трамплины
 * - Минимальное число материалов и отсутствие тяжелых shadow-карт для 60-120 FPS на Android
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const ARENA_HALF = 46;

  function createGridTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#313d4f';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(130, 175, 220, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.strokeStyle = 'rgba(130, 175, 220, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    return tex;
  }

  function createConcreteTexture(baseHex, stripeHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = stripeHex;
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, 0, 128, 14);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  const Arena = {
    colliders: [],   // Статические AABB-блоки { minX,maxX,minY,maxY,minZ,maxZ, wallRun, vaultable, ledge }
    ramps: [],       // Наклонные рампы для подката с ускорением { minX,maxX,minZ,maxZ, axis, dir, yLow, yHigh }
    jumpPads: [],    // Трамплины { x, y, z, radius, boostY, boostX, boostZ, mesh, ring }
    botSpawns: {
      assault: [],
      sniper: []
    },
    playerSpawns: [],
    shootableMeshes: [],
    animPads: [],

    build(scene) {
      this.colliders = [];
      this.ramps = [];
      this.jumpPads = [];
      this.shootableMeshes = [];
      this.animPads = [];
      this.botSpawns = { assault: [], sniper: [] };

      // Небо и атмосферная дымка (светлый контрастный горизонт)
      scene.background = new THREE.Color(0xcbdbe9);
      scene.fog = new THREE.FogExp2(0xc4d6e6, 0.0068);

      // Оптимизированное освещение: HemisphereLight + один DirectionalLight с тенями 1024x1024
      const hemi = new THREE.HemisphereLight(0xf3f8ff, 0x3b485a, 0.96);
      hemi.position.set(0, 60, 0);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(0xfff5e4, 1.15);
      sun.position.set(36, 58, 28);
      sun.castShadow = true;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 160;
      const d = 52;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0008;
      scene.add(sun);

      const rim = new THREE.DirectionalLight(0x6bdcff, 0.36);
      rim.position.set(-40, 28, -32);
      scene.add(rim);

      // Общие переиспользуемые материалы
      const floorTex = createGridTexture();
      const matFloor = new THREE.MeshLambertMaterial({ map: floorTex });
      const matConcrete = new THREE.MeshLambertMaterial({ map: createConcreteTexture('#dce4ed', 'rgba(70,90,115,0.22)') });
      const matConcreteDark = new THREE.MeshLambertMaterial({ map: createConcreteTexture('#59697d', 'rgba(20,30,45,0.28)') });
      const matWallRunBase = new THREE.MeshLambertMaterial({ color: 0x223044 });
      const matCyanNeon = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      const matOrangeNeon = new THREE.MeshBasicMaterial({ color: 0xff6d00 });
      const matBridge = new THREE.MeshLambertMaterial({ color: 0x8ea0b5 });
      const matSkyTower = new THREE.MeshLambertMaterial({ color: 0xaabbd0 });

      // Нижний пол арены
      const floorGeo = new THREE.BoxGeometry(ARENA_HALF * 2, 2, ARENA_HALF * 2);
      const floorMesh = new THREE.Mesh(floorGeo, matFloor);
      floorMesh.position.set(0, -1, 0);
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);
      this.shootableMeshes.push(floorMesh);

      // Декоративные башни мегаполиса за пределами арены (глубина и масштаб)
      this._buildBackdrop(scene, matSkyTower, matCyanNeon);

      const addBox = (cx, cy, cz, w, h, d, opts = {}) => {
        const mat = opts.wallRun ? matWallRunBase : (opts.dark ? matConcreteDark : (opts.bridge ? matBridge : matConcrete));
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(cx, cy, cz);
        mesh.receiveShadow = true;
        mesh.castShadow = !opts.bridge && h < 14;
        scene.add(mesh);
        this.shootableMeshes.push(mesh);

        // Визуальные полосы для Wall-Run стен (ярко-бирюзовый неон)
        if (opts.wallRun) {
          const isAlongZ = d > w;
          const stripeThick = 0.28;
          const stripY = [cy + h * 0.28, cy - h * 0.16];
          stripY.forEach((sy) => {
            const sg = isAlongZ
              ? new THREE.BoxGeometry(w + 0.08, stripeThick, d * 0.94)
              : new THREE.BoxGeometry(w * 0.94, stripeThick, d + 0.08);
            const sm = new THREE.Mesh(sg, matCyanNeon);
            sm.position.set(cx, sy, cz);
            scene.add(sm);
          });
          // Шевроны направления
          const count = Math.max(2, Math.floor((isAlongZ ? d : w) / 4.5));
          for (let i = 0; i < count; i++) {
            const offset = ((i + 0.5) / count - 0.5) * ((isAlongZ ? d : w) - 2);
            const barGeo = isAlongZ
              ? new THREE.BoxGeometry(w + 0.1, h * 0.42, 0.22)
              : new THREE.BoxGeometry(0.22, h * 0.42, d + 0.1);
            const bar = new THREE.Mesh(barGeo, matCyanNeon);
            bar.position.set(
              isAlongZ ? cx : cx + offset,
              cy + 0.1,
              isAlongZ ? cz + offset : cz
            );
            scene.add(bar);
          }
        }

        // Оранжевые уступы для паркура (Mantle / Vault / Rooftop trim)
        if (opts.trimOrange) {
          const trim = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.16, 0.22, d + 0.16),
            matOrangeNeon
          );
          trim.position.set(cx, cy + h * 0.5 - 0.08, cz);
          scene.add(trim);
        }

        this.colliders.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minY: cy - h / 2, maxY: cy + h / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          wallRun: !!opts.wallRun,
          vaultable: !!opts.vaultable,
          ledge: opts.ledge !== false
        });
      };

      const addRamp = (cx, cz, w, d, yLow, yHigh, axis, dir) => {
        // axis: 'z' или 'x'; dir: +1 значит подъем в сторону +axis
        const span = axis === 'z' ? d : w;
        const height = yHigh - yLow;
        const length = Math.hypot(span, height);
        const angle = Math.atan2(height, span);

        const geo = axis === 'z'
          ? new THREE.BoxGeometry(w, 0.5, length)
          : new THREE.BoxGeometry(length, 0.5, d);
        const mesh = new THREE.Mesh(geo, matConcreteDark);
        mesh.position.set(cx, (yLow + yHigh) / 2 - 0.25, cz);
        mesh.receiveShadow = true;
        if (axis === 'z') {
          mesh.rotation.x = dir > 0 ? -angle : angle;
        } else {
          mesh.rotation.z = dir > 0 ? angle : -angle;
        }
        scene.add(mesh);
        this.shootableMeshes.push(mesh);

        // Светящиеся направляющие края на рампе
        const edgeGeo = axis === 'z'
          ? new THREE.BoxGeometry(0.18, 0.62, length)
          : new THREE.BoxGeometry(length, 0.62, 0.18);
        [-1, 1].forEach((s) => {
          const edge = new THREE.Mesh(edgeGeo, matOrangeNeon);
          edge.position.set(
            axis === 'z' ? cx + s * (w / 2 - 0.12) : cx,
            (yLow + yHigh) / 2 - 0.12,
            axis === 'x' ? cz + s * (d / 2 - 0.12) : cz
          );
          if (axis === 'z') edge.rotation.x = dir > 0 ? -angle : angle;
          else edge.rotation.z = dir > 0 ? angle : -angle;
          scene.add(edge);
        });

        this.ramps.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          yLow, yHigh, axis, dir
        });
      };

      const addJumpPad = (x, y, z, boostY, boostX = 0, boostZ = 0) => {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(2.1, 2.5, 0.35, 16),
          matConcreteDark
        );
        base.position.set(x, y + 0.18, z);
        scene.add(base);

        const core = new THREE.Mesh(
          new THREE.CylinderGeometry(1.5, 1.5, 0.18, 16),
          matOrangeNeon
        );
        core.position.set(x, y + 0.34, z);
        scene.add(core);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.9, 0.12, 8, 24),
          matCyanNeon
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, y + 0.55, z);
        scene.add(ring);

        this.animPads.push({ ring, baseY: y + 0.55, phase: Math.random() * Math.PI * 2 });
        this.jumpPads.push({ x, y, z, radius: 2.25, boostY, boostX, boostZ });
      };

      // ===== 1. Периметр арены =====
      const wallH = 12;
      addBox(0, wallH / 2, -ARENA_HALF, ARENA_HALF * 2, wallH, 2.2, { dark: true, wallRun: true, ledge: false });
      addBox(0, wallH / 2, ARENA_HALF, ARENA_HALF * 2, wallH, 2.2, { dark: true, wallRun: true, ledge: false });
      addBox(-ARENA_HALF, wallH / 2, 0, 2.2, wallH, ARENA_HALF * 2, { dark: true, wallRun: true, ledge: false });
      addBox(ARENA_HALF, wallH / 2, 0, 2.2, wallH, ARENA_HALF * 2, { dark: true, wallRun: true, ledge: false });

      // ===== 2. Центральный бульвар с параллельными стенами для связок Wall-Run =====
      addBox(-6.6, 5.2, -10, 1.4, 8.2, 16, { wallRun: true });
      addBox(6.6, 5.2, -1, 1.4, 8.2, 16, { wallRun: true });
      addBox(-6.6, 5.4, 10, 1.4, 8.2, 14, { wallRun: true });

      // Внешние длинные wall-run коридоры (левый и правый фланги)
      addBox(-24, 5.5, 0, 1.5, 9.0, 26, { wallRun: true });
      addBox(24, 5.5, 0, 1.5, 9.0, 26, { wallRun: true });
      addBox(-17.5, 7.5, -16, 14, 7.5, 1.4, { wallRun: true });
      addBox(17.5, 7.5, 16, 14, 7.5, 1.4, { wallRun: true });

      // ===== 3. Центральный узел / многоуровневая платформа (y = 5.5) =====
      addBox(0, 2.75, 0, 11, 5.5, 11, { trimOrange: true });
      addBox(0, 6.2, -3.5, 6.5, 1.4, 1.2, { dark: true, vaultable: true, trimOrange: true }); // Укрытие-барьер на крыше
      addBox(0, 6.2, 3.5, 6.5, 1.4, 1.2, { dark: true, vaultable: true, trimOrange: true });

      // Наклонные рампы на центральную платформу (отлично для Slide Boost!)
      addRamp(0, -11.5, 5.6, 12, 0, 5.5, 'z', 1);
      addRamp(0, 11.5, 5.6, 12, 0, 5.5, 'z', -1);

      // ===== 4. Средние платформы и соединительные мостики (y = 6..8.5) =====
      addBox(-18, 3.0, -24, 14, 6.0, 12, { trimOrange: true });
      addBox(18, 3.0, -24, 14, 6.0, 12, { trimOrange: true });
      addBox(-18, 3.0, 24, 14, 6.0, 12, { trimOrange: true });
      addBox(18, 3.0, 24, 14, 6.0, 12, { trimOrange: true });

      // Мостики между боковыми платформами и центром
      addBox(-11.5, 5.25, -24, 10, 0.7, 4.2, { bridge: true, trimOrange: true });
      addBox(11.5, 5.25, -24, 10, 0.7, 4.2, { bridge: true, trimOrange: true });
      addBox(-11.5, 5.25, 24, 10, 0.7, 4.2, { bridge: true, trimOrange: true });
      addBox(11.5, 5.25, 24, 10, 0.7, 4.2, { bridge: true, trimOrange: true });

      // Центральные верхние перемычки над бульваром
      addBox(0, 5.25, -24, 13, 0.7, 6.5, { bridge: true, trimOrange: true });
      addBox(0, 5.25, 24, 13, 0.7, 6.5, { bridge: true, trimOrange: true });

      // Боковые мостики между севером и югом
      addBox(-31, 5.25, 0, 4.5, 0.8, 34, { bridge: true, trimOrange: true });
      addBox(31, 5.25, 0, 4.5, 0.8, 34, { bridge: true, trimOrange: true });

      // ===== 5. Высокие снайперские вышки (y = 12..13.5) =====
      const addTower = (tx, tz) => {
        // Опорные колонны + высокая крыша
        addBox(tx, 6.0, tz, 11, 12.0, 11, { dark: true, trimOrange: true });
        // Низкий бортик для снайпера (можно перепрыгнуть)
        addBox(tx, 12.6, tz + (tz > 0 ? -4.8 : 4.8), 8.2, 1.2, 1.0, { vaultable: true, trimOrange: true });
      };
      addTower(-34, -34);
      addTower(34, -34);
      addTower(-34, 34);
      addTower(34, 34);

      // ===== 6. Низкие препятствия для Auto-Vault и перестрелок =====
      const coverCoords = [
        [-12, 0], [12, 0], [-14, -10], [14, 10],
        [-15, 11], [15, -11], [0, -33], [0, 33],
        [-22, -13], [22, 13], [-38, 0], [38, 0]
      ];
      coverCoords.forEach(([cx, cz], i) => {
        const horiz = i % 2 === 0;
        addBox(cx, 0.65, cz, horiz ? 4.4 : 1.4, 1.3, horiz ? 1.4 : 4.4, {
          dark: true,
          vaultable: true,
          trimOrange: true
        });
      });

      // ===== 7. Трамплины (Jump Pads) для быстрого выхода на верхний ярус =====
      addJumpPad(-27, 0, -25, 22.5, -5, -5);
      addJumpPad(27, 0, -25, 22.5, 5, -5);
      addJumpPad(-27, 0, 25, 22.5, -5, 5);
      addJumpPad(27, 0, 25, 22.5, 5, 5);
      addJumpPad(-13, 0, -6, 17.5, 4, 0);
      addJumpPad(13, 0, 6, 17.5, -4, 0);

      // ===== 8. Точки спавна игрока и ботов =====
      this.playerSpawns = [
        { x: 0, y: 0.1, z: 32, yaw: 0 },
        { x: 0, y: 5.7, z: 0, yaw: 0 }
      ];

      this.botSpawns.assault = [
        { x: -18, y: 6.2, z: -24, minX: -23, maxX: -13, minZ: -28, maxZ: -20 },
        { x: 18, y: 6.2, z: -24, minX: 13, maxX: 23, minZ: -28, maxZ: -20 },
        { x: 0, y: 5.8, z: -24, minX: -5, maxX: 5, minZ: -26, maxZ: -22 },
        { x: -31, y: 5.8, z: -6, minX: -32, maxX: -30, minZ: -14, maxZ: 14 },
        { x: 31, y: 5.8, z: 6, minX: 30, maxX: 32, minZ: -14, maxZ: 14 },
        { x: -14, y: 0.2, z: 16, minX: -21, maxX: -8, minZ: 10, maxZ: 22 },
        { x: 14, y: 0.2, z: -15, minX: 8, maxX: 21, minZ: -21, maxZ: -8 },
        { x: 0, y: 5.7, z: 0, minX: -4, maxX: 4, minZ: -4, maxZ: 4 }
      ];

      this.botSpawns.sniper = [
        { x: -34, y: 12.2, z: -34 },
        { x: 34, y: 12.2, z: -34 },
        { x: -34, y: 12.2, z: 34 },
        { x: 34, y: 12.2, z: 34 }
      ];
    },

    _buildBackdrop(scene, matTower, matNeon) {
      const towers = [
        [-80, -70, 22, 70, 22], [75, -80, 28, 92, 24], [-95, 25, 24, 58, 30],
        [92, 22, 22, 66, 26], [0, -105, 42, 85, 20], [-20, 102, 34, 64, 20],
        [68, 86, 25, 78, 25], [-74, 82, 20, 52, 22]
      ];
      towers.forEach(([x, z, w, h, d], idx) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matTower);
        mesh.position.set(x, h * 0.5 - 24, z);
        scene.add(mesh);
        if (idx % 2 === 0) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.7, d + 0.4), matNeon);
          band.position.set(x, h * 0.65 - 24, z);
          scene.add(band);
        }
      });

      // Подвесное основание под ареной
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(ARENA_HALF * 2.08, 14, ARENA_HALF * 2.08),
        new THREE.MeshLambertMaterial({ color: 0x263345 })
      );
      skirt.position.set(0, -9, 0);
      scene.add(skirt);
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
