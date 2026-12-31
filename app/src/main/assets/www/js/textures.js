/**
 * Процедурный генератор Canvas-текстур (100% офлайн, без внешних картинок).
 * Создаёт пары диффузной карты (map), карты рельефа (bumpMap) и шероховатости (roughnessMap)
 * с повторением (RepeatWrapping) и анизотропной фильтрацией для чёткости под острыми углами.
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

  function finalizeTex(canvas, repeatX, repeatY, maxAniso, isColor) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = Math.min(4, maxAniso || 1);
    if (isColor && THREE.sRGBEncoding) {
      // Оставляем линейным в NoToneMapping чтобы не пересвечивать WebView
    }
    tex.needsUpdate = true;
    return tex;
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
      const a = this._aniso;

      // Бетон и промышленные поверхности
      c.concreteLight = this._makeConcrete('#d5dee8', '#8d9aab', '#556170', 101, false);
      c.concreteDark = this._makeConcrete('#4c5766', '#2c3440', '#181e27', 202, true);
      c.concreteRooftop = this._makeConcrete('#2d3345', '#1d2230', '#12151f', 303, true);
      c.zenStone = this._makeZenStone(404);
      c.zenDark = this._makeZenDarkStone(505);

      // Полы и настилы
      c.deckRooftop = this._makeDeck('#252a3b', '#00e5ff', '#ff2d95', 606);
      c.deckFoundry = this._makeDeck('#3c3733', '#ff9800', '#544a42', 707);
      c.deckZen = this._makeZenFloor(808);

      // Стены Wall-Run с неоновыми шевронами и следами обуви
      c.wallRunCyan = this._makeWallRun('#1e2b3c', '#00e5ff', '#0088aa', 909);
      c.wallRunOrange = this._makeWallRun('#2d2520', '#ff8f00', '#b84a00', 1010);
      c.wallRunGoldRed = this._makeWallRun('#2e1a1b', '#ff3d3d', '#ffd166', 1111);

      // Грузовые контейнеры (Индустриальный Док)
      c.containerRed = this._makeContainer('#9e3428', '#6e2017', '#f4c06c', 1212);
      c.containerTeal = this._makeContainer('#1f616b', '#134148', '#b9e7ee', 1313);
      c.containerAmber = this._makeContainer('#a96c1f', '#754810', '#1d1b18', 1414);

      // Фасады небоскребов и рекламные голограммы
      c.facadeNight = this._makeBuildingFacade(1515);
      c.billboardCyan = this._makeBillboard('#071b2d', '#00e5ff', '#ff2d95', 'CHRONO', 'SECTOR 09', 1616);
      c.billboardMag = this._makeBillboard('#280923', '#ff2d95', '#ffd166', 'DASH', 'APEX LABS', 1717);

      // Оружие и броня
      c.gunMetal = this._makeBrushedMetal('#273140', '#5d7088', 1818);
      c.gunBody = this._makeBrushedMetal('#3d4a5d', '#7c90a8', 1919);
      c.carbonArmor = this._makeCarbon('#1f2836', '#334257', 2020);
      c.heroPlate = this._makeCarbon('#e6edf5', '#c3d0de', 2121);
      c.katanaWrap = this._makeTsukaWrap('#181f2b', '#00e5ff', 2222);
      c.batWood = this._makeWood(2323);

      // Небосводы (градиентные купола)
      c.skyRooftops = this._makeSky('#090d1f', '#211340', '#d94862', '#ff8c42', true, 2424);
      c.skyFoundry = this._makeSky('#2e333b', '#524b47', '#b57b4a', '#e3a867', false, 2525);
      c.skyZen = this._makeSky('#5b9bd5', '#9bc9e8', '#f5dec2', '#ffe9c6', false, 2626);
    },

    _makeConcrete(base, seam, dark, seed, addVents) {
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
      rg.fillStyle = '#c8c8c8';
      rg.fillRect(0, 0, S, S);

      // Зернистость и пятна потертости
      for (let i = 0; i < 650; i++) {
        const x = r() * S;
        const y = r() * S;
        const sz = 1 + r() * 4;
        const alpha = 0.03 + r() * 0.08;
        d.fillStyle = r() > 0.45 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 0.7})`;
        d.fillRect(x, y, sz, sz);
        b.fillStyle = r() > 0.5 ? 'rgba(210,210,210,0.22)' : 'rgba(60,60,60,0.22)';
        b.fillRect(x, y, sz, sz);
        rg.fillStyle = r() > 0.5 ? 'rgba(240,240,240,0.25)' : 'rgba(130,130,130,0.25)';
        rg.fillRect(x, y, sz * 1.5, sz * 1.5);
      }

      // Стыки бетонных плит
      d.strokeStyle = seam;
      d.lineWidth = 3;
      d.strokeRect(2, 2, S - 4, S - 4);
      d.beginPath();
      d.moveTo(0, S / 2);
      d.lineTo(S, S / 2);
      d.moveTo(S / 2, 0);
      d.lineTo(S / 2, S);
      d.stroke();

      b.strokeStyle = '#202020';
      b.lineWidth = 4;
      b.strokeRect(2, 2, S - 4, S - 4);
      b.beginPath();
      b.moveTo(0, S / 2);
      b.lineTo(S, S / 2);
      b.moveTo(S / 2, 0);
      b.lineTo(S / 2, S);
      b.stroke();

      // Заклепки/отверстия опалубки по углам плит
      const bolts = [14, S / 2 - 14, S / 2 + 14, S - 14];
      d.fillStyle = dark;
      b.fillStyle = '#303030';
      for (let bx of bolts) {
        for (let by of bolts) {
          d.beginPath();
          d.arc(bx, by, 2.2, 0, Math.PI * 2);
          d.fill();
          b.beginPath();
          b.arc(bx, by, 2.6, 0, Math.PI * 2);
          b.fill();
        }
      }

      // Легкие вертикальные потеки/грязь
      for (let i = 0; i < 8; i++) {
        const sx = r() * S;
        const sw = 3 + r() * 10;
        const grad = d.createLinearGradient(0, 0, 0, 48 + r() * 80);
        grad.addColorStop(0, 'rgba(0,0,0,0.22)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = grad;
        d.fillRect(sx, 0, sw, 110);
      }

      // Вентиляционная решетка для темного индустриального бетона
      if (addVents) {
        const vx = S * 0.5 + 24;
        const vy = S * 0.5 + 32;
        d.fillStyle = dark;
        d.fillRect(vx, vy, 76, 56);
        b.fillStyle = '#141414';
        b.fillRect(vx, vy, 76, 56);
        for (let y = vy + 6; y < vy + 52; y += 9) {
          d.fillStyle = seam;
          d.fillRect(vx + 5, y, 66, 3);
          b.fillStyle = '#b8b8b8';
          b.fillRect(vx + 5, y, 66, 3);
        }
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeDeck(base, accentA, accentB, seed) {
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
      b.fillStyle = '#787878';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#9e9e9e';
      rg.fillRect(0, 0, S, S);

      // Металлический настил с ребрами
      for (let i = 0; i < 420; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.09)';
        d.fillRect(r() * S, r() * S, 2 + r() * 5, 2 + r() * 3);
      }

      // Сетка плит
      d.strokeStyle = 'rgba(0,0,0,0.45)';
      d.lineWidth = 4;
      d.strokeRect(2, 2, S - 4, S - 4);
      d.strokeStyle = 'rgba(255,255,255,0.09)';
      d.lineWidth = 1.5;
      d.strokeRect(6, 6, S - 12, S - 12);

      b.strokeStyle = '#1d1d1d';
      b.lineWidth = 5;
      b.strokeRect(2, 2, S - 4, S - 4);

      // Диагональная техническая разметка
      d.fillStyle = accentA;
      d.globalAlpha = 0.28;
      d.fillRect(0, S / 2 - 4, S, 8);
      d.globalAlpha = 1.0;

      // Полоски дренажной решетки в центре
      d.fillStyle = 'rgba(0,0,0,0.38)';
      b.fillStyle = '#252525';
      rg.fillStyle = '#e5e5e5';
      for (let x = 28; x < S - 28; x += 18) {
        d.fillRect(x, 24, 6, 36);
        b.fillRect(x, 24, 6, 36);
        rg.fillRect(x, 24, 6, 36);
      }

      // Предупреждающий уголок
      d.fillStyle = accentB;
      d.globalAlpha = 0.55;
      d.fillRect(10, S - 22, 34, 8);
      d.fillRect(S - 44, S - 22, 34, 8);
      d.globalAlpha = 1.0;

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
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
      rg.fillStyle = '#808080';
      rg.fillRect(0, 0, W, H);

      // Горизонтальные рифленые ребра металлических панелей
      for (let y = 0; y < H; y += 16) {
        d.fillStyle = y % 32 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
        d.fillRect(0, y, W, 6);
        b.fillStyle = y % 32 === 0 ? '#b8b8b8' : '#3a3a3a';
        b.fillRect(0, y, W, 6);
      }

      // Вертикальные стыки панелей
      for (let x = 0; x < W; x += 128) {
        d.fillStyle = 'rgba(0,0,0,0.55)';
        d.fillRect(x, 0, 4, H);
        b.fillStyle = '#181818';
        b.fillRect(x, 0, 5, H);
      }

      // Царапины и потертости
      for (let i = 0; i < 90; i++) {
        const sx = r() * W;
        const sy = r() * H;
        const sl = 14 + r() * 48;
        d.strokeStyle = r() > 0.4 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.26)';
        d.lineWidth = 1 + r() * 1.4;
        d.beginPath();
        d.moveTo(sx, sy);
        d.lineTo(sx + sl, sy + (r() - 0.5) * 6);
        d.stroke();
        rg.strokeStyle = '#d8d8d8';
        rg.beginPath();
        rg.moveTo(sx, sy);
        rg.lineTo(sx + sl, sy);
        rg.stroke();
      }

      // Следы от подошв паркур-ботинок в средней полосе
      d.fillStyle = 'rgba(10,12,16,0.36)';
      for (let i = 0; i < 18; i++) {
        const fx = 20 + r() * (W - 40);
        const fy = H * 0.42 + (r() - 0.5) * 44;
        d.save();
        d.translate(fx, fy);
        d.rotate((r() - 0.5) * 0.4);
        d.fillRect(-10, -4, 22, 8);
        d.fillRect(14, -3, 9, 6);
        d.restore();
      }

      // Верхняя и нижняя светящиеся неоновые направляющие
      d.fillStyle = neonMain;
      d.fillRect(0, 22, W, 14);
      d.fillRect(0, H - 36, W, 14);
      d.fillStyle = '#ffffff';
      d.globalAlpha = 0.72;
      d.fillRect(0, 26, W, 5);
      d.fillRect(0, H - 32, W, 5);
      d.globalAlpha = 1.0;

      // Крупные неоновые шевроны >>> вдоль стены
      for (let cx = 42; cx < W; cx += 96) {
        d.strokeStyle = neonSub;
        d.lineWidth = 20;
        d.lineCap = 'round';
        d.lineJoin = 'round';
        d.beginPath();
        d.moveTo(cx - 22, H * 0.28);
        d.lineTo(cx + 22, H * 0.50);
        d.lineTo(cx - 22, H * 0.72);
        d.stroke();

        d.strokeStyle = neonMain;
        d.lineWidth = 10;
        d.beginPath();
        d.moveTo(cx - 22, H * 0.28);
        d.lineTo(cx + 22, H * 0.50);
        d.lineTo(cx - 22, H * 0.72);
        d.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeContainer(base, dark, stripe, seed) {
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
      rg.fillStyle = '#a0a0a0';
      rg.fillRect(0, 0, S, S);

      // Вертикальная гофра контейнера
      for (let x = 0; x < S; x += 24) {
        d.fillStyle = dark;
        d.fillRect(x, 0, 9, S);
        d.fillStyle = 'rgba(255,255,255,0.12)';
        d.fillRect(x + 9, 0, 4, S);
        b.fillStyle = '#282828';
        b.fillRect(x, 0, 9, S);
        b.fillStyle = '#d4d4d4';
        b.fillRect(x + 9, 0, 12, S);
      }

      // Несущая рама по краям
      d.strokeStyle = dark;
      d.lineWidth = 16;
      d.strokeRect(8, 8, S - 16, S - 16);

      // Потертости и ржавчина
      for (let i = 0; i < 160; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(60,30,15,0.22)' : 'rgba(255,255,255,0.09)';
        d.fillRect(r() * S, r() * S, 2 + r() * 8, 1 + r() * 4);
      }

      // Маркировочная полоса
      d.fillStyle = stripe;
      d.fillRect(28, 36, 92, 16);
      d.fillStyle = '#181818';
      d.font = 'bold 12px sans-serif';
      d.fillText('CD-88', 36, 48);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeZenStone(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const rough = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');
      const rg = rough.getContext('2d');

      d.fillStyle = '#ede8e0';
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#8a8a8a';
      b.fillRect(0, 0, S, S);
      rg.fillStyle = '#a6a6a6';
      rg.fillRect(0, 0, S, S);

      // Прожилки светлого мрамора / камня
      for (let i = 0; i < 14; i++) {
        d.strokeStyle = `rgba(170,158,142,${0.12 + r() * 0.14})`;
        d.lineWidth = 1 + r() * 2.5;
        d.beginPath();
        let px = r() * S, py = r() * S;
        d.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (r() - 0.3) * 60;
          py += (r() - 0.5) * 40;
          d.lineTo(px, py);
        }
        d.stroke();
      }

      // Минималистичная кладка плит + тонкий золотой акцент
      d.strokeStyle = 'rgba(130,115,96,0.45)';
      d.lineWidth = 3;
      d.strokeRect(2, 2, S - 4, S - 4);
      d.beginPath();
      d.moveTo(0, S / 2);
      d.lineTo(S, S / 2);
      d.stroke();
      b.strokeStyle = '#303030';
      b.lineWidth = 4;
      b.strokeRect(2, 2, S - 4, S - 4);
      b.beginPath();
      b.moveTo(0, S / 2);
      b.lineTo(S, S / 2);
      b.stroke();

      d.fillStyle = 'rgba(218,165,64,0.55)';
      d.fillRect(0, 12, S, 4);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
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
      rg.fillStyle = '#707070';
      rg.fillRect(0, 0, S, S);

      for (let i = 0; i < 200; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(255,215,160,0.06)' : 'rgba(20,5,5,0.12)';
        d.fillRect(r() * S, r() * S, 18, 2);
      }
      d.fillStyle = '#f2c15a';
      d.fillRect(0, 0, S, 8);
      d.fillRect(0, S - 8, S, 8);
      b.fillStyle = '#e0e0e0';
      b.fillRect(0, 0, S, 8);
      b.fillRect(0, S - 8, S, 8);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeZenFloor(seed) {
      const r = rand(seed);
      const S = 256;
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
      rg.fillStyle = '#9a9a9a';
      rg.fillRect(0, 0, S, S);

      for (let gx = 0; gx < 2; gx++) {
        for (let gy = 0; gy < 2; gy++) {
          const x = gx * 128, y = gy * 128;
          d.fillStyle = (gx + gy) % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(130,118,100,0.08)';
          d.fillRect(x + 2, y + 2, 124, 124);
          d.strokeStyle = 'rgba(120,104,88,0.45)';
          d.lineWidth = 3;
          d.strokeRect(x + 2, y + 2, 124, 124);
          b.strokeStyle = '#333333';
          b.lineWidth = 4;
          b.strokeRect(x + 2, y + 2, 124, 124);
        }
      }
      for (let i = 0; i < 240; i++) {
        d.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)';
        d.fillRect(r() * S, r() * S, 3, 3);
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeBuildingFacade(seed) {
      const r = rand(seed);
      const S = 256;
      const diff = makeCanvas(S, S);
      const d = diff.getContext('2d');
      d.fillStyle = '#0d1324';
      d.fillRect(0, 0, S, S);
      for (let y = 10; y < S - 8; y += 20) {
        for (let x = 10; x < S - 8; x += 22) {
          const lit = r();
          if (lit > 0.62) {
            d.fillStyle = lit > 0.90 ? '#00e5ff' : (lit > 0.80 ? '#ff6d99' : '#ffd59a');
            d.globalAlpha = 0.65 + r() * 0.3;
            d.fillRect(x, y, 12, 9);
            d.globalAlpha = 1.0;
          } else {
            d.fillStyle = '#18213a';
            d.fillRect(x, y, 12, 9);
          }
        }
      }
      return { map: finalizeTex(diff, 1, 2, this._aniso, true) };
    },

    _makeBillboard(bg, mainColor, subColor, title, sub, seed) {
      const W = 256, H = 128;
      const c = makeCanvas(W, H);
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, W - 12, H - 12);
      ctx.fillStyle = mainColor;
      ctx.font = '900 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, W / 2, 66);
      ctx.fillStyle = subColor;
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(sub, W / 2, 98);
      // Голографические сканлайны
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let y = 0; y < H; y += 6) {
        ctx.fillRect(0, y, W, 2);
      }
      return finalizeTex(c, 1, 1, this._aniso, true);
    },

    _makeBrushedMetal(base, highlight, seed) {
      const r = rand(seed);
      const S = 128;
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

      // Горизонтальная шлифовка металла
      for (let y = 0; y < S; y++) {
        const a = 0.03 + r() * 0.08;
        d.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
        d.fillRect(0, y, S, 1);
        b.fillStyle = r() > 0.5 ? 'rgba(180,180,180,0.25)' : 'rgba(90,90,90,0.25)';
        b.fillRect(0, y, S, 1);
      }

      // Потертые светлые грани по периметру
      d.strokeStyle = highlight;
      d.lineWidth = 4;
      d.strokeRect(2, 2, S - 4, S - 4);
      rg.strokeStyle = '#303030';
      rg.lineWidth = 4;
      rg.strokeRect(2, 2, S - 4, S - 4);

      // Швы панелей
      d.fillStyle = 'rgba(0,0,0,0.45)';
      d.fillRect(0, S / 2, S, 2);
      b.fillStyle = '#202020';
      b.fillRect(0, S / 2, S, 3);

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false),
        roughnessMap: finalizeTex(rough, 1, 1, this._aniso, false)
      };
    },

    _makeCarbon(colA, colB, seed) {
      const S = 128;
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
          b.fillStyle = even ? '#a8a8a8' : '#585858';
          b.fillRect(x, y, step, step);
          rg.fillStyle = even ? '#505050' : '#969696';
          rg.fillRect(x, y, step, step);
          // Мелкое перекрестное волокно
          d.fillStyle = even ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
          d.fillRect(x, y + 3, step, 3);
        }
      }

      return {
        map: finalizeTex(diff, 2, 2, this._aniso, true),
        bumpMap: finalizeTex(bump, 2, 2, this._aniso, false),
        roughnessMap: finalizeTex(rough, 2, 2, this._aniso, false)
      };
    },

    _makeTsukaWrap(base, accent, seed) {
      const S = 128;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');

      d.fillStyle = accent;
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#303030';
      b.fillRect(0, 0, S, S);

      // Ромбическая обмотка цука-ито
      d.strokeStyle = base;
      d.lineWidth = 14;
      b.strokeStyle = '#e0e0e0';
      b.lineWidth = 14;
      for (let i = -S; i < S * 2; i += 32) {
        d.beginPath();
        d.moveTo(i, 0);
        d.lineTo(i + S, S);
        d.moveTo(i + S, 0);
        d.lineTo(i, S);
        d.stroke();

        b.beginPath();
        b.moveTo(i, 0);
        b.lineTo(i + S, S);
        b.moveTo(i + S, 0);
        b.lineTo(i, S);
        b.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 2, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 2, this._aniso, false)
      };
    },

    _makeWood(seed) {
      const r = rand(seed);
      const S = 128;
      const diff = makeCanvas(S, S);
      const bump = makeCanvas(S, S);
      const d = diff.getContext('2d');
      const b = bump.getContext('2d');

      d.fillStyle = '#bc7c40';
      d.fillRect(0, 0, S, S);
      b.fillStyle = '#808080';
      b.fillRect(0, 0, S, S);

      for (let i = 0; i < 42; i++) {
        const y = r() * S;
        d.strokeStyle = i % 2 === 0 ? 'rgba(92,48,18,0.32)' : 'rgba(240,196,136,0.22)';
        d.lineWidth = 1.5 + r() * 2.5;
        d.beginPath();
        d.moveTo(0, y);
        d.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 14, S * 0.7, y + (r() - 0.5) * 14, S, y);
        d.stroke();

        b.strokeStyle = i % 2 === 0 ? '#555555' : '#aaaaaa';
        b.beginPath();
        b.moveTo(0, y);
        b.lineTo(S, y);
        b.stroke();
      }

      return {
        map: finalizeTex(diff, 1, 1, this._aniso, true),
        bumpMap: finalizeTex(bump, 1, 1, this._aniso, false)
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
        for (let i = 0; i < 180; i++) {
          const sx = r() * W;
          const sy = r() * H * 0.48;
          const sz = r() > 0.85 ? 2 : 1;
          ctx.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.6})`;
          ctx.fillRect(sx, sy, sz, sz);
        }
      } else {
        // Мягкие облачные полосы на горизонте
        for (let i = 0; i < 24; i++) {
          const cx = r() * W;
          const cy = H * (0.28 + r() * 0.25);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.ellipse(cx, cy, 28 + r() * 54, 6 + r() * 10, 0, 0, Math.PI * 2);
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
