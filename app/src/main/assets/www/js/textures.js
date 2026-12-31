/**
 * Высокодетализированный процедурный PBR-генератор CanvasTexture (100% офлайн).
 * - Полные пары map / bumpMap / roughnessMap (+ emissiveMap для лавы и кибер-скинов)
 * - Асфальт/бетон с трещинами, стыками плит, лужами (зеркальные пятна в roughnessMap),
 *   техническими люками, разметкой и потертостями от подошв
 * - Выделенные PBR-текстуры для всех скинов персонажей и оружия
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  function rand(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function finalizeTex(canvas, repeatX, repeatY, maxAniso) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = Math.min(4, maxAniso || 1);
    tex.needsUpdate = true;
    return tex;
  }

  // Вспомогательная рисовка ветвящихся трещин на диффузной и bump-карте
  function drawCracks(d, b, rg, S, r, count, darkColor, alpha) {
    for (let i = 0; i < count; i++) {
      let x = r() * S;
      let y = r() * S;
      let ang = r() * Math.PI * 2;
      const segs = 4 + Math.floor(r() * 6);
      d.strokeStyle = darkColor;
      d.globalAlpha = alpha;
      d.lineWidth = 0.9 + r() * 1.6;
      b.strokeStyle = '#141414';
      b.lineWidth = 2.2 + r() * 1.5;
      rg.strokeStyle = '#f2f2f2';
      rg.lineWidth = 2.4;

      d.beginPath();
      b.beginPath();
      rg.beginPath();
      d.moveTo(x, y);
      b.moveTo(x, y);
      rg.moveTo(x, y);

      for (let k = 0; k < segs; k++) {
        ang += (r() - 0.5) * 1.15;
        const len = 10 + r() * 24;
        x += Math.cos(ang) * len;
        y += Math.sin(ang) * len;
        d.lineTo(x, y);
        b.lineTo(x, y);
        rg.lineTo(x, y);

        if (r() > 0.65) {
          const bang = ang + (r() > 0.5 ? 0.7 : -0.7);
          const bx = x + Math.cos(bang) * (8 + r() * 16);
          const by = y + Math.sin(bang) * (8 + r() * 16);
          d.moveTo(x, y);
          d.lineTo(bx, by);
          d.moveTo(x, y);
          b.moveTo(x, y);
          b.lineTo(bx, by);
          b.moveTo(x, y);
        }
      }
      d.stroke();
      b.stroke();
      rg.stroke();
      d.globalAlpha = 1.0;
    }
  }

  // Влажные лужи: темнее на albedo, абсолютно гладкие (темные = блестящие) в roughnessMap
  function drawPuddles(d, rg, S, r, count) {
    for (let i = 0; i < count; i++) {
      const cx = 40 + r() * (S - 80);
      const cy = 40 + r() * (S - 80);
      const rx = 20 + r() * 44;
      const ry = 14 + r() * 34;
      const rot = r() * Math.PI;

      const dGrad = d.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
      dGrad.addColorStop(0, 'rgba(6,12,20,0.42)');
      dGrad.addColorStop(0.75, 'rgba(8,14,24,0.22)');
      dGrad.addColorStop(1, 'rgba(0,0,0,0)');
      d.save();
      d.translate(cx, cy);
      d.rotate(rot);
      d.scale(1, ry / rx);
      d.fillStyle = dGrad;
      d.beginPath();
      d.arc(0, 0, rx, 0, Math.PI * 2);
      d.fill();
      d.restore();

      const rGrad = rg.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
      rGrad.addColorStop(0, 'rgba(20,20,20,0.92)'); // зеркальная вода
      rGrad.addColorStop(0.72, 'rgba(42,42,42,0.75)');
      rGrad.addColorStop(1, 'rgba(180,180,180,0)');
      rg.save();
      rg.translate(cx, cy);
      rg.rotate(rot);
      rg.scale(1, ry / rx);
      rg.fillStyle = rGrad;
      rg.beginPath();
      rg.arc(0, 0, rx, 0, Math.PI * 2);
      rg.fill();
      rg.restore();
    }
  }

  // Технический люк с болтами и рифлением
  function drawTechHatch(d, b, rg, x, y, sz) {
    d.fillStyle = '#252c36';
    d.fillRect(x, y, sz, sz);
    d.strokeStyle = '#536275';
    d.lineWidth = 3;
    d.strokeRect(x + 2, y + 2, sz - 4, sz - 4);
    b.fillStyle = '#404040';
    b.fillRect(x, y, sz, sz);
    b.strokeStyle = '#d0d0d0';
    b.lineWidth = 4;
    b.strokeRect(x + 2, y + 2, sz - 4, sz - 4);
    rg.fillStyle = '#5c5c5c';
    rg.fillRect(x, y, sz, sz);

    // Диагональное рифление
    d.fillStyle = 'rgba(255,255,255,0.08)';
    b.fillStyle = '#c0c0c0';
    for (let gy = y + 10; gy < y + sz - 8; gy += 10) {
      for (let gx = x + 10; gx < x + sz - 8; gx += 12) {
        d.fillRect(gx, gy, 6, 3);
        b.fillRect(gx, gy, 6, 3);
      }
    }
    // 4 угловых болта
    [[x + 7, y + 7], [x + sz - 7, y + 7], [x + 7, y + sz - 7], [x + sz - 7, y + sz - 7]].forEach(([bx, by]) => {
      d.fillStyle = '#9aa8b8';
      d.beginPath();
      d.arc(bx, by, 2.8, 0, Math.PI * 2);
      d.fill();
      b.fillStyle = '#ffffff';
      b.beginPath();
      b.arc(bx, by, 3, 0, Math.PI * 2);
      b.fill();
    });
  }

  // Следы от подошв паркур-кроссовок
  function drawShoeScuffs(d, rg, S, r, count, spreadY) {
    for (let i = 0; i < count; i++) {
      const fx = 24 + r() * (S - 48);
      const fy = spreadY ? (S * 0.36 + (r() - 0.5) * S * 0.35) : (24 + r() * (S - 48));
      d.save();
      d.translate(fx, fy);
      d.rotate((r() - 0.5) * (spreadY ? 0.5 : Math.PI));
      d.fillStyle = `rgba(10,12,16,${0.22 + r() * 0.22})`;
      d.fillRect(-10, -4, 22, 8);
      d.fillRect(14, -3, 9, 6);
      d.restore();
      rg.save();
      rg.translate(fx, fy);
      rg.rotate((r() - 0.5) * 0.4);
      rg.fillStyle = 'rgba(220,220,220,0.28)';
      rg.fillRect(-10, -4, 26, 8);
      rg.restore();
    }
  }

  const Textures = {
    _cache: null,
    _aniso: 1,

    init(renderer) {
      if (this._cache) return this._cache;
      if (renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy) {
        this._aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      }
      this._cache = {};
      this._buildAll();
      return this._cache;
    },

    get(name) {
      if (!this._cache) this.init(null);
      return this._cache[name];
    },

    _buildAll() {
      const c = this._cache;

      // ===== Полы, крыши, стены карт (высокая детализация 512×512) =====
      c.concreteLight = this._makeConcrete('#ccd6e2', '#7e8da0', '#485463', 101, false, '#ff8f00');
      c.concreteDark = this._makeConcrete('#445060', '#252d38', '#141922', 202, true, '#ff9800');
      c.concreteRooftop = this._makeConcrete('#2a3042', '#171c29', '#0e111a', 303, true, '#00e5ff');
      c.zenStone = this._makeZenStone(404);
      c.zenDark = this._makeZenDarkStone(505);

      c.deckRooftop = this._makeDeck('#23293a', '#00e5ff', '#ff2d95', 606, true);
      c.deckFoundry = this._makeDeck('#3b3530', '#ff9800', '#e5c158', 707, true);
      c.deckZen = this._makeZenFloor(808);

      c.wallRunCyan = this._makeWallRun('#1b2a3c', '#00e5ff', '#007799', 909);
      c.wallRunOrange = this._makeWallRun('#2d241e', '#ff8f00', '#b54600', 1010);
      c.wallRunGoldRed = this._makeWallRun('#2f191a', '#ff3b3b', '#f6c352', 1111);

      c.containerRed = this._makeContainer('#9e3326', '#691c13', '#f4c06c', 1212, 'CD-01');
      c.containerTeal = this._makeContainer('#1e5f69', '#113c43', '#b9e7ee', 1313, 'CD-04');
      c.containerAmber = this._makeContainer('#a96b1d', '#70440d', '#1c1a16', 1414, 'CD-09');

      c.facadeNight = this._makeBuildingFacade(1515);
      c.billboardCyan = this._makeBillboard('#06192c', '#00e5ff', '#ff2d95', 'CHRONO', 'SECTOR 09');
      c.billboardMag = this._makeBillboard('#280923', '#ff2d95', '#ffd166', 'DASH', 'APEX LABS');

      // ===== Базовые материалы оружия и брони =====
      c.gunMetal = this._makeBrushedMetal('#273140', '#60748c', 1818);
      c.gunBody = this._makeBrushedMetal('#3d4a5d', '#869bb4', 1919);
      c.carbonArmor = this._makeCarbon('#1a2230', '#2e3c52', '#00e5ff', 2020);
      c.heroPlate = this._makeCarbon('#242f40', '#38485f', '#00e5ff', 2121);
      c.katanaWrap = this._makeTsukaWrap('#181f2b', '#00e5ff');
      c.batWood = this._makeWood(2323);

      // ===== Детализированные PBR-текстуры СКИНОВ ПЕРСОНАЖА =====
      c.skinCobaltRare = this._makeHexArmor('#1c3354', '#2e4e7d', '#a855f7', 3101);
      c.skinChrome = this._makeChromeArmor(3202);
      c.skinToxicCamo = this._makeToxicCamo(3303);
      c.skinRoninArmor = this._makeRoninArmor(3404);
      c.roninKanji = this._makeRoninKanji();
      c.roninScarf = this._makeScarfFabric();

      // ===== Детализированные PBR-текстуры СКИНОВ ОРУЖИЯ =====
      c.wpnAmethyst = this._makeHexArmor('#2b1a52', '#4c2c8a', '#c084fc', 4101);
      c.wpnCyber = this._makeCyberWeapon(4202);
      c.wpnGold = this._makeGoldPrestige(4303);
      c.wpnLava = this._makeMoltenLava(4404);

      // ===== Небосводы =====
      c.skyRooftops = this._makeSky('#080b1d', '#211340', '#d94862', '#ff8c42', true, 2424);
      c.skyFoundry = this._makeSky('#2d323a', '#524b47', '#b57b4a', '#e3a867', false, 2525);
      c.skyZen = this._makeSky('#5b9bd5', '#9bc9e8', '#f5dec2', '#ffe9c6', false, 2626);
    },

    _makeConcrete(base, seam, dark, seed, addVents, markColor) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#c8c8c8';
      rg.fillRect(0, 0, S, S);

      // Микрозерно асфальта/бетона
      for (let i = 0; i < 2200; i++) {
        const x = r() * S;
        const y = r() * S;
        const sz = 1 + r() * 4.5;
        const alpha = 0.03 + r() * 0.10;
        d.fillStyle = r() > 0.45 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 0.65})`;
        d.fillRect(x, y, sz, sz);
        b.fillStyle = r() > 0.5 ? 'rgba(220,220,220,0.22)' : 'rgba(48,48,48,0.22)';
        b.fillRect(x, y, sz, sz);
        rg.fillStyle = r() > 0.5 ? 'rgba(240,240,240,0.25)' : 'rgba(130,130,130,0.25)';
        rg.fillRect(x, y, sz * 1.4, sz * 1.4);
      }

      // Стыки плит 2×2
      d.strokeStyle = seam;
      d.lineWidth = 5;
      d.strokeRect(2, 2, S - 4, S - 4);
      d.beginPath();
      d.moveTo(0, S / 2); d.lineTo(S, S / 2);
      d.moveTo(S / 2, 0); d.lineTo(S / 2, S);
      d.stroke();

      b.strokeStyle = '#181818';
      b.lineWidth = 7;
      b.strokeRect(2, 2, S - 4, S - 4);
      b.beginPath();
      b.moveTo(0, S / 2); b.lineTo(S, S / 2);
      b.moveTo(S / 2, 0); b.lineTo(S / 2, S);
      b.stroke();

      // Заклепки / отверстия опалубки
      const bolts = [20, S / 2 - 20, S / 2 + 20, S - 20];
      for (const bx of bolts) {
        for (const by of bolts) {
          d.fillStyle = dark;
          d.beginPath(); d.arc(bx, by, 3.2, 0, Math.PI * 2); d.fill();
          b.fillStyle = '#242424';
          b.beginPath(); b.arc(bx, by, 4, 0, Math.PI * 2); b.fill();
        }
      }

      // Ветвящиеся трещины и влажные лужи!
      drawCracks(d, b, rg, S, r, 7, '#0c0e14', 0.45);
      if (addVents) {
        drawPuddles(d, rg, S, r, 3);
      }

      // Потеки грязи и следы от подошв
      for (let i = 0; i < 12; i++) {
        const sx = r() * S;
        const sw = 4 + r() * 14;
        const grad = d.createLinearGradient(0, 0, 0, 68 + r() * 100);
        grad.addColorStop(0, 'rgba(0,0,0,0.28)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = grad;
        d.fillRect(sx, 0, sw, 160);
      }
      drawShoeScuffs(d, rg, S, r, 10, false);

      // Разметка безопасности
      d.fillStyle = markColor;
      d.globalAlpha = 0.28;
      d.fillRect(28, 22, 86, 10);
      d.fillRect(S - 114, S - 32, 86, 10);
      d.globalAlpha = 1.0;

      // Технический люк / вентиляционная решетка
      if (addVents) {
        drawTechHatch(d, b, rg, S / 2 + 44, S / 2 + 44, 108);
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeDeck(base, accentA, accentB, seed, wetPuddles) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#787878';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#a8a8a8';
      rg.fillRect(0, 0, S, S);

      // Мелкозернистый асфальт / металлический настил
      for (let i = 0; i < 1600; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.11)';
        d.fillRect(r() * S, r() * S, 2 + r() * 6, 2 + r() * 4);
        b.fillStyle = r() > 0.5 ? 'rgba(200,200,200,0.18)' : 'rgba(55,55,55,0.18)';
        b.fillRect(r() * S, r() * S, 3, 3);
      }

      // Стыки плит и фаски
      d.strokeStyle = 'rgba(0,0,0,0.55)';
      d.lineWidth = 6;
      d.strokeRect(3, 3, S - 6, S - 6);
      d.beginPath();
      d.moveTo(0, S / 2); d.lineTo(S, S / 2);
      d.moveTo(S / 2, 0); d.lineTo(S / 2, S);
      d.stroke();
      d.strokeStyle = 'rgba(255,255,255,0.09)';
      d.lineWidth = 2;
      d.strokeRect(10, 10, S - 20, S - 20);

      b.strokeStyle = '#191919';
      b.lineWidth = 7;
      b.strokeRect(3, 3, S - 6, S - 6);
      b.beginPath();
      b.moveTo(0, S / 2); b.lineTo(S, S / 2);
      b.moveTo(S / 2, 0); b.lineTo(S / 2, S);
      b.stroke();

      // Трещины, лужи, люки и потертости подошв
      drawCracks(d, b, rg, S, r, 6, '#0b0c12', 0.42);
      if (wetPuddles) drawPuddles(d, rg, S, r, 3);
      drawTechHatch(d, b, rg, 36, 36, 92);
      drawShoeScuffs(d, rg, S, r, 14, false);

      // Разметка полосы безопасности с диагональными полосами
      d.fillStyle = accentA;
      d.globalAlpha = 0.28;
      d.fillRect(0, S / 2 - 7, S, 14);
      d.globalAlpha = 1.0;

      // Предупреждающая зебра снизу
      d.save();
      d.beginPath();
      d.rect(0, S - 36, S, 16);
      d.clip();
      d.fillStyle = accentB;
      d.globalAlpha = 0.58;
      for (let x = -40; x < S + 40; x += 36) {
        d.beginPath();
        d.moveTo(x, S - 36);
        d.lineTo(x + 18, S - 36);
        d.lineTo(x + 4, S - 20);
        d.lineTo(x - 14, S - 20);
        d.closePath();
        d.fill();
      }
      d.restore();
      d.globalAlpha = 1.0;

      // Дренажная решетка
      d.fillStyle = 'rgba(0,0,0,0.45)';
      b.fillStyle = '#1f1f1f';
      rg.fillStyle = '#f0f0f0';
      for (let x = S / 2 + 40; x < S - 36; x += 22) {
        d.fillRect(x, 38, 10, 62);
        b.fillRect(x, 38, 10, 62);
        rg.fillRect(x, 38, 10, 62);
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeWallRun(base, neonMain, neonSub, seed) {
      const r = rand(seed);
      const W = 512, H = 256;
      const diff = makeCanvas(W, H);
      const bump = makeCanvas(W, H);
      const rough = makeCanvas(W, H);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base;
      d.fillRect(0, 0, W, H);
      b.fillStyle = '#7d7d7d';
      b.fillRect(0, 0, W, H);
      rg.fillStyle = '#858585';
      rg.fillRect(0, 0, W, H);

      // Горизонтальные антискользящие ребра
      for (let y = 0; y < H; y += 16) {
        d.fillStyle = y % 32 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.26)';
        d.fillRect(0, y, W, 6);
        b.fillStyle = y % 32 === 0 ? '#c0c0c0' : '#303030';
        b.fillRect(0, y, W, 6);
      }

      // Вертикальные стыки с заклепками
      for (let x = 0; x < W; x += 128) {
        d.fillStyle = 'rgba(0,0,0,0.6)';
        d.fillRect(x, 0, 5, H);
        b.fillStyle = '#141414';
        b.fillRect(x, 0, 6, H);
        for (let y = 48; y < H - 40; y += 44) {
          d.fillStyle = 'rgba(255,255,255,0.22)';
          d.beginPath(); d.arc(x + 12, y, 2.2, 0, Math.PI * 2); d.fill();
          d.beginPath(); d.arc(x + 120, y, 2.2, 0, Math.PI * 2); d.fill();
        }
      }

      // Царапины металла и следы ботинок
      for (let i = 0; i < 120; i++) {
        const sx = r() * W, sy = r() * H, sl = 14 + r() * 54;
        d.strokeStyle = r() > 0.4 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.28)';
        d.lineWidth = 1 + r() * 1.4;
        d.beginPath(); d.moveTo(sx, sy); d.lineTo(sx + sl, sy + (r() - 0.5) * 6); d.stroke();
        rg.strokeStyle = '#d8d8d8';
        rg.beginPath(); rg.moveTo(sx, sy); rg.lineTo(sx + sl, sy); rg.stroke();
      }
      drawShoeScuffs(d, rg, W, r, 22, true);

      // Светящиеся направляющие сверху/снизу
      d.fillStyle = neonMain;
      d.fillRect(0, 20, W, 14);
      d.fillRect(0, H - 34, W, 14);
      d.fillStyle = '#ffffff';
      d.globalAlpha = 0.78;
      d.fillRect(0, 24, W, 5);
      d.fillRect(0, H - 30, W, 5);
      d.globalAlpha = 1.0;

      // Крупные неоновые шевроны >>>
      for (let cx = 42; cx < W; cx += 96) {
        d.strokeStyle = neonSub;
        d.lineWidth = 22;
        d.lineCap = 'round';
        d.lineJoin = 'round';
        d.beginPath();
        d.moveTo(cx - 22, H * 0.28); d.lineTo(cx + 22, H * 0.50); d.lineTo(cx - 22, H * 0.72);
        d.stroke();

        d.strokeStyle = neonMain;
        d.lineWidth = 10;
        d.beginPath();
        d.moveTo(cx - 22, H * 0.28); d.lineTo(cx + 22, H * 0.50); d.lineTo(cx - 22, H * 0.72);
        d.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeContainer(base, dark, stripe, seed, code) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#a0a0a0';
      rg.fillRect(0, 0, S, S);

      for (let x = 0; x < S; x += 36) {
        d.fillStyle = dark;
        d.fillRect(x, 0, 14, S);
        d.fillStyle = 'rgba(255,255,255,0.13)';
        d.fillRect(x + 14, 0, 6, S);
        b.fillStyle = '#242424';
        b.fillRect(x, 0, 14, S);
        b.fillStyle = '#dadada';
        b.fillRect(x + 14, 0, 18, S);
      }

      d.strokeStyle = dark;
      d.lineWidth = 28;
      d.strokeRect(14, 14, S - 28, S - 28);

      // Ржавчина и сколы краски
      for (let i = 0; i < 420; i++) {
        d.fillStyle = r() > 0.45 ? 'rgba(68,28,12,0.28)' : 'rgba(255,255,255,0.10)';
        d.fillRect(r() * S, r() * S, 3 + r() * 14, 2 + r() * 6);
        rg.fillStyle = r() > 0.5 ? '#e4e4e4' : '#707070';
        rg.fillRect(r() * S, r() * S, 6, 4);
      }

      d.fillStyle = stripe;
      d.fillRect(52, 66, 178, 32);
      d.fillStyle = '#181818';
      d.font = '900 22px sans-serif';
      d.fillText(code, 68, 90);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeZenStone(seed) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#ede8e0';
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#888888';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#9c9c9c';
      rg.fillRect(0, 0, S, S);

      for (let i = 0; i < 28; i++) {
        d.strokeStyle = `rgba(155,142,126,${0.12 + r() * 0.16})`;
        d.lineWidth = 1.5 + r() * 3;
        d.beginPath();
        let px = r() * S, py = r() * S;
        d.moveTo(px, py);
        for (let k = 0; k < 5; k++) {
          px += (r() - 0.3) * 90;
          py += (r() - 0.5) * 60;
          d.lineTo(px, py);
        }
        d.stroke();
      }
      drawCracks(d, b, rg, S, r, 4, 'rgba(92,80,66,0.55)', 0.38);

      d.strokeStyle = 'rgba(130,115,96,0.48)';
      d.lineWidth = 5;
      d.strokeRect(2, 2, S - 4, S - 4);
      d.beginPath(); d.moveTo(0, S / 2); d.lineTo(S, S / 2); d.stroke();
      b.strokeStyle = '#2c2c2c';
      b.lineWidth = 6;
      b.strokeRect(2, 2, S - 4, S - 4);
      b.beginPath(); b.moveTo(0, S / 2); b.lineTo(S, S / 2); b.stroke();

      d.fillStyle = 'rgba(218,165,64,0.68)';
      d.fillRect(0, 18, S, 8);
      rg.fillStyle = '#404040';
      rg.fillRect(0, 18, S, 8);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeZenDarkStone(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#8b2121';
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#626262';
      rg.fillRect(0, 0, S, S);

      for (let i = 0; i < 240; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(255,215,160,0.08)' : 'rgba(20,5,5,0.16)';
        d.fillRect(r() * S, r() * S, 24, 2);
      }
      d.fillStyle = '#f2c15a';
      d.fillRect(0, 0, S, 10);
      d.fillRect(0, S - 10, S, 10);
      b.fillStyle = '#e8e8e8';
      b.fillRect(0, 0, S, 10);
      b.fillRect(0, S - 10, S, 10);
      rg.fillStyle = '#323232';
      rg.fillRect(0, 0, S, 10);
      rg.fillRect(0, S - 10, S, 10);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeZenFloor(seed) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#dfd8cd';
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#858585';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#909090';
      rg.fillRect(0, 0, S, S);

      for (let gx = 0; gx < 2; gx++) {
        for (let gy = 0; gy < 2; gy++) {
          const x = gx * 256, y = gy * 256;
          d.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(130,118,100,0.09)';
          d.fillRect(x + 4, y + 4, 248, 248);
          d.strokeStyle = 'rgba(120,104,88,0.48)';
          d.lineWidth = 5;
          d.strokeRect(x + 4, y + 4, 248, 248);
          b.strokeStyle = '#2d2d2d';
          b.lineWidth = 6;
          b.strokeRect(x + 4, y + 4, 248, 248);
        }
      }
      drawCracks(d, b, rg, S, r, 5, 'rgba(92,80,66,0.50)', 0.35);
      drawPuddles(d, rg, S, r, 2);
      drawShoeScuffs(d, rg, S, r, 8, false);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeBuildingFacade(seed) {
      const r = rand(seed);
      const S = 512;
      const diff = makeCanvas(S, S);
      const d = diff.getContext('2d');
      d.fillStyle = '#0c1222';
      d.fillRect(0, 0, S, S);
      for (let y = 14; y < S - 10; y += 30) {
        d.fillStyle = 'rgba(255,255,255,0.04)';
        d.fillRect(0, y - 4, S, 2);
        for (let x = 14; x < S - 12; x += 34) {
          const lit = r();
          if (lit > 0.60) {
            d.fillStyle = lit > 0.90 ? '#00e5ff' : (lit > 0.80 ? '#ff6d99' : '#ffd59a');
            d.globalAlpha = 0.62 + r() * 0.34;
            d.fillRect(x, y, 20, 14);
            d.globalAlpha = 1.0;
          } else {
            d.fillStyle = '#18223d';
            d.fillRect(x, y, 20, 14);
          }
        }
      }
      return { map: finalizeTex(diff, 1, 2, this._aniso) };
    },

    _makeBillboard(bg, mainColor, subColor, title, sub) {
      const W = 512, H = 256;
      const c = makeCanvas(W, H);
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, W - 20, H - 20);
      ctx.fillStyle = mainColor;
      ctx.font = '900 84px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, W / 2, 132);
      ctx.fillStyle = subColor;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(sub, W / 2, 194);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 3);
      return finalizeTex(c, 1, 1, this._aniso);
    },

    _makeBrushedMetal(base, highlight, seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#686868';
      rg.fillRect(0, 0, S, S);

      for (let y = 0; y < S; y++) {
        const a = 0.03 + r() * 0.09;
        d.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
        d.fillRect(0, y, S, 1);
        b.fillStyle = r() > 0.5 ? 'rgba(185,185,185,0.25)' : 'rgba(85,85,85,0.25)';
        b.fillRect(0, y, S, 1);
      }

      d.strokeStyle = highlight;
      d.lineWidth = 6;
      d.strokeRect(3, 3, S - 6, S - 6);
      rg.strokeStyle = '#2c2c2c';
      rg.lineWidth = 6;
      rg.strokeRect(3, 3, S - 6, S - 6);

      // Заклепки и швы
      d.fillStyle = 'rgba(0,0,0,0.45)';
      d.fillRect(0, S / 2, S, 3);
      b.fillStyle = '#1f1f1f';
      b.fillRect(0, S / 2, S, 4);
      [20, S - 20].forEach((bx) => {
        [20, S / 2 - 14, S / 2 + 14, S - 20].forEach((by) => {
          d.fillStyle = highlight;
          d.beginPath(); d.arc(bx, by, 3, 0, Math.PI * 2); d.fill();
        });
      });

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeCarbon(colA, colB, accent, seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      const step = 16;
      for (let y = 0; y < S; y += step) {
        for (let x = 0; x < S; x += step) {
          const even = ((x + y) / step) % 2 === 0;
          d.fillStyle = even ? colA : colB;
          d.fillRect(x, y, step, step);
          b.fillStyle = even ? '#b0b0b0' : '#525252';
          b.fillRect(x, y, step, step);
          rg.fillStyle = even ? '#484848' : '#969696';
          rg.fillRect(x, y, step, step);
          d.fillStyle = even ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.14)';
          d.fillRect(x, y + 3, step, 3);
        }
      }
      // Тонкий неоновый шов
      if (accent) {
        d.strokeStyle = accent;
        d.globalAlpha = 0.25;
        d.lineWidth = 3;
        d.strokeRect(4, 4, S - 8, S - 8);
        d.globalAlpha = 1.0;
      }
      for (let i = 0; i < 40; i++) {
        d.fillStyle = 'rgba(255,255,255,0.05)';
        d.fillRect(r() * S, r() * S, 12, 1);
      }

      return {
        map: finalizeTex(diff, 2, 2, this._aniso),
        bumpMap: finalizeTex(bump, 2, 2, this._aniso),
        roughnessMap: finalizeTex(rough, 2, 2, this._aniso)
      };
    },

    // Гексагональная броня (Кобальтовый Фантом / Кибер-Аметист)
    _makeHexArmor(base, mid, accent, seed) {
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = base; d.fillRect(0, 0, S, S);
      b.fillStyle = '#5a5a5a'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#707070'; rg.fillRect(0, 0, S, S);

      const sz = 24;
      const h = sz * Math.sqrt(3);
      for (let row = -1; row < S / h + 2; row++) {
        for (let col = -1; col < S / (sz * 1.5) + 2; col++) {
          const cx = col * sz * 1.5;
          const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
          d.beginPath(); b.beginPath(); rg.beginPath();
          for (let i = 0; i < 6; i++) {
            const ang = (Math.PI / 3) * i;
            const px = cx + Math.cos(ang) * (sz - 2);
            const py = cy + Math.sin(ang) * (sz - 2);
            if (i === 0) { d.moveTo(px, py); b.moveTo(px, py); rg.moveTo(px, py); }
            else { d.lineTo(px, py); b.lineTo(px, py); rg.lineTo(px, py); }
          }
          d.closePath(); b.closePath(); rg.closePath();
          d.fillStyle = (row + col) % 3 === 0 ? mid : base;
          d.fill();
          d.strokeStyle = (row + col) % 5 === 0 ? accent : 'rgba(0,0,0,0.45)';
          d.lineWidth = (row + col) % 5 === 0 ? 2 : 1.5;
          d.stroke();
          b.fillStyle = '#bcbcbc'; b.fill();
          b.strokeStyle = '#202020'; b.lineWidth = 2; b.stroke();
          rg.fillStyle = '#484848'; rg.fill();
        }
      }

      return {
        map: finalizeTex(diff, 2, 2, this._aniso),
        bumpMap: finalizeTex(bump, 2, 2, this._aniso),
        roughnessMap: finalizeTex(rough, 2, 2, this._aniso)
      };
    },

    // Призрак Хрома: бело-серебристая глянцевая броня с бирюзовыми энерго-линиями
    _makeChromeArmor(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      const grad = d.createLinearGradient(0, 0, S, S);
      grad.addColorStop(0, '#f4f8fc');
      grad.addColorStop(0.5, '#cbd5e1');
      grad.addColorStop(1, '#eef5fa');
      d.fillStyle = grad;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#a0a0a0'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#2e2e2e'; rg.fillRect(0, 0, S, S);

      // Микрошлифовка хрома
      for (let i = 0; i < 180; i++) {
        const y = r() * S;
        d.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(120,140,165,0.14)';
        d.fillRect(0, y, S, 1);
      }

      // Панельные линии и бирюзовые энерго-каналы
      d.strokeStyle = '#64748b';
      d.lineWidth = 4;
      d.strokeRect(12, 12, S - 24, S - 24);
      b.strokeStyle = '#252525';
      b.lineWidth = 5;
      b.strokeRect(12, 12, S - 24, S - 24);

      d.strokeStyle = '#18f0d8';
      d.lineWidth = 4;
      d.beginPath();
      d.moveTo(0, S * 0.35); d.lineTo(S * 0.4, S * 0.35); d.lineTo(S * 0.55, S * 0.5); d.lineTo(S, S * 0.5);
      d.moveTo(S * 0.25, S * 0.78); d.lineTo(S * 0.75, S * 0.78);
      d.stroke();

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    // Токсичный Рейдер: темно-оливковый/черный камуфляж + кислотно-зеленые вставки + потертый металл
    _makeToxicCamo(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#2c3525'; d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#a0a0a0'; rg.fillRect(0, 0, S, S);

      // Цифровой/угловатый камуфляж
      const camoCols = ['#181c16', '#3d4c32', '#232b1f', '#4e5b40'];
      for (let i = 0; i < 42; i++) {
        d.fillStyle = camoCols[Math.floor(r() * camoCols.length)];
        const bx = r() * S, by = r() * S;
        d.fillRect(bx, by, 18 + r() * 42, 12 + r() * 28);
      }
      // Царапины потертого металла
      for (let i = 0; i < 90; i++) {
        d.strokeStyle = 'rgba(195,205,180,0.28)';
        d.lineWidth = 1.2;
        const sx = r() * S, sy = r() * S;
        d.beginPath(); d.moveTo(sx, sy); d.lineTo(sx + 10 + r() * 22, sy + (r() - 0.5) * 8); d.stroke();
        rg.strokeStyle = '#383838';
        rg.beginPath(); rg.moveTo(sx, sy); rg.lineTo(sx + 16, sy); rg.stroke();
      }
      // Кислотно-зеленые предупреждающие полосы
      d.fillStyle = '#8dff1a';
      d.fillRect(0, S - 28, S, 10);
      d.fillRect(16, 18, 64, 8);
      b.fillStyle = '#dcdcdc';
      b.fillRect(0, S - 28, S, 10);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    // Кровавый Ронин: черно-алый лакированный кибер-доспех с золотыми вставками
    _makeRoninArmor(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      const grad = d.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, '#9e1120');
      grad.addColorStop(0.55, '#590b14');
      grad.addColorStop(1, '#1a0a0d');
      d.fillStyle = grad;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#444444'; rg.fillRect(0, 0, S, S);

      // Сегменты пластин самурайского доспеха
      for (let y = 0; y < S; y += 32) {
        d.fillStyle = 'rgba(0,0,0,0.45)';
        d.fillRect(0, y, S, 4);
        d.fillStyle = '#f5be41';
        d.fillRect(0, y + 4, S, 3);
        b.fillStyle = '#202020'; b.fillRect(0, y, S, 5);
        b.fillStyle = '#e0e0e0'; b.fillRect(0, y + 5, S, 5);
        rg.fillStyle = '#222222'; rg.fillRect(0, y + 4, S, 4);
      }
      // Золотой ромбовый орнамент
      d.strokeStyle = '#fbbf24';
      d.lineWidth = 3;
      for (let x = 32; x < S; x += 64) {
        d.beginPath();
        d.moveTo(x, S / 2 - 18); d.lineTo(x + 18, S / 2); d.lineTo(x, S / 2 + 18); d.lineTo(x - 18, S / 2);
        d.closePath();
        d.stroke();
      }
      // Тонкие потертости битвы
      for (let i = 0; i < 60; i++) {
        d.strokeStyle = 'rgba(255,215,180,0.18)';
        d.beginPath();
        const sx = r() * S, sy = r() * S;
        d.moveTo(sx, sy); d.lineTo(sx + 8 + r() * 14, sy + (r() - 0.5) * 6); d.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeRoninKanji() {
      const S = 128;
      const c = makeCanvas(S, S);
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, S, S);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 5;
      ctx.strokeRect(10, 10, S - 20, S - 20);
      ctx.fillStyle = '#ff2a3c';
      ctx.shadowColor = '#ff1744';
      ctx.shadowBlur = 12;
      ctx.font = '900 72px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('刃', S / 2, S / 2 + 4);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    },

    _makeScarfFabric() {
      const S = 128;
      const c = makeCanvas(S, S);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#1b0a0e';
      ctx.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? 'rgba(139,17,28,0.35)' : 'rgba(0,0,0,0.25)';
        ctx.fillRect(0, y, S, 3);
      }
      ctx.fillStyle = '#d49d2a';
      ctx.fillRect(0, S - 14, S, 6);
      ctx.fillStyle = '#a31524';
      ctx.fillRect(0, S - 6, S, 6);
      return finalizeTex(c, 1, 2, this._aniso);
    },

    // Неоновый Киберпанк: фиолетово-голубой градиент со светящимся контуром
    _makeCyberWeapon(seed) {
      const S = 256;
      const diff = makeCanvas(S, S);
      const emis = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const e = emis.getContext('2d');
      const b = bump.getContext('2d');

      const grad = d.createLinearGradient(0, 0, S, S);
      grad.addColorStop(0, '#5b21b6');
      grad.addColorStop(0.5, '#db2777');
      grad.addColorStop(1, '#0891b2');
      d.fillStyle = grad;
      d.fillRect(0, 0, S, S);

      e.fillStyle = '#000000'; e.fillRect(0, 0, S, S);
      b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);

      // Светящийся кибер-контур и цепи
      const drawCircuit = (ctx, col, w) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.strokeRect(8, 8, S - 16, S - 16);
        ctx.beginPath();
        ctx.moveTo(0, 64); ctx.lineTo(80, 64); ctx.lineTo(128, 112); ctx.lineTo(256, 112);
        ctx.moveTo(0, 192); ctx.lineTo(110, 192); ctx.lineTo(160, 144); ctx.lineTo(256, 144);
        ctx.stroke();
      };
      drawCircuit(d, '#00e5ff', 5);
      drawCircuit(e, '#00e5ff', 6);
      drawCircuit(b, '#efefef', 5);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        emissiveMap: finalizeTex(emis, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso)
      };
    },

    // Золотой Престиж: полированное золото + черная гравировка
    _makeGoldPrestige(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      const grad = d.createLinearGradient(0, 0, S, S);
      grad.addColorStop(0, '#ffe082');
      grad.addColorStop(0.5, '#f5b82e');
      grad.addColorStop(1, '#c98a12');
      d.fillStyle = grad; d.fillRect(0, 0, S, S);
      b.fillStyle = '#c8c8c8'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#2c2c2c'; rg.fillRect(0, 0, S, S);

      // Черная гравировка / орнамент
      d.strokeStyle = '#1b1408';
      d.lineWidth = 4;
      b.strokeStyle = '#202020';
      b.lineWidth = 5;
      rg.strokeStyle = '#9a9a9a';
      rg.lineWidth = 5;

      for (let i = -S; i < S * 2; i += 48) {
        d.beginPath(); d.moveTo(i, 0); d.lineTo(i + S, S); d.stroke();
        b.beginPath(); b.moveTo(i, 0); b.lineTo(i + S, S); b.stroke();
        rg.beginPath(); rg.moveTo(i, 0); rg.lineTo(i + S, S); rg.stroke();
      }
      d.strokeRect(10, 10, S - 20, S - 20);
      b.strokeRect(10, 10, S - 20, S - 20);

      for (let i = 0; i < 120; i++) {
        d.fillStyle = 'rgba(255,255,255,0.12)';
        d.fillRect(r() * S, r() * S, 18, 1);
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    // Расплавленная Лава: темный обсидиан + пульсирующие оранжевые трещины (emissiveMap)
    _makeMoltenLava(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const emis = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const e = emis.getContext('2d');
      const b = bump.getContext('2d');

      d.fillStyle = '#141114'; d.fillRect(0, 0, S, S);
      e.fillStyle = '#000000'; e.fillRect(0, 0, S, S);
      b.fillStyle = '#c0c0c0'; b.fillRect(0, 0, S, S);

      for (let i = 0; i < 240; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(48,38,44,0.45)' : 'rgba(6,4,8,0.5)';
        d.fillRect(r() * S, r() * S, 6 + r() * 14, 4 + r() * 10);
      }

      // Яркие магматические трещины
      for (let i = 0; i < 11; i++) {
        let x = r() * S, y = r() * S;
        let ang = r() * Math.PI * 2;
        const pts = [[x, y]];
        for (let k = 0; k < 5; k++) {
          ang += (r() - 0.5) * 1.25;
          x += Math.cos(ang) * (20 + r() * 34);
          y += Math.sin(ang) * (20 + r() * 34);
          pts.push([x, y]);
        }
        const trace = (ctx, color, width) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          pts.forEach(([px, py], idx) => idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py));
          ctx.stroke();
        };
        trace(d, '#ff4500', 8);
        trace(d, '#ffbe0b', 3);
        trace(e, '#ff3c00', 10);
        trace(e, '#ffdf55', 4);
        trace(b, '#121212', 10);
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        emissiveMap: finalizeTex(emis, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso)
      };
    },

    _makeTsukaWrap(base, accent) {
      const S = 128;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');

      d.fillStyle = accent; d.fillRect(0, 0, S, S);
      b.fillStyle = '#282828'; b.fillRect(0, 0, S, S);

      d.strokeStyle = base; d.lineWidth = 14;
      b.strokeStyle = '#e8e8e8'; b.lineWidth = 14;
      for (let i = -S; i < S * 2; i += 32) {
        d.beginPath();
        d.moveTo(i, 0); d.lineTo(i + S, S);
        d.moveTo(i + S, 0); d.lineTo(i, S);
        d.stroke();
        b.beginPath();
        b.moveTo(i, 0); b.lineTo(i + S, S);
        b.moveTo(i + S, 0); b.lineTo(i, S);
        b.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 2, this._aniso),
        bumpMap: finalizeTex(bump, 1, 2, this._aniso)
      };
    },

    _makeWood(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#bc7c40'; d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
      rg.fillStyle = '#909090'; rg.fillRect(0, 0, S, S);

      for (let i = 0; i < 72; i++) {
        const y = r() * S;
        d.strokeStyle = i % 2 === 0 ? 'rgba(92,48,18,0.34)' : 'rgba(240,196,136,0.24)';
        d.lineWidth = 1.5 + r() * 3.0;
        d.beginPath();
        d.moveTo(0, y);
        d.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 18, S * 0.7, y + (r() - 0.5) * 18, S, y);
        d.stroke();
        b.strokeStyle = i % 2 === 0 ? '#505050' : '#b4b4b4';
        b.beginPath(); b.moveTo(0, y); b.lineTo(S, y); b.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso)
      };
    },

    _makeSky(top, mid, horizon, bottom, stars, seed) {
      const r = rand(seed);
      const W = 512, H = 256;
      const c = makeCanvas(W, H);
      const ctx = c.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0.0, top);
      grad.addColorStop(0.42, mid);
      grad.addColorStop(0.56, horizon);
      grad.addColorStop(1.0, bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      if (stars) {
        for (let i = 0; i < 200; i++) {
          ctx.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.6})`;
          ctx.fillRect(r() * W, r() * H * 0.48, r() > 0.85 ? 2 : 1, r() > 0.85 ? 2 : 1);
        }
      } else {
        for (let i = 0; i < 28; i++) {
          ctx.fillStyle = 'rgba(255,255,255,0.13)';
          ctx.beginPath();
          ctx.ellipse(r() * W, H * (0.28 + r() * 0.25), 28 + r() * 54, 6 + r() * 10, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    }
  };

  window.PulseGame.Textures = Textures;
})();
