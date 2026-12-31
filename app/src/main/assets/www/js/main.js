/**
 * Главный игровой модуль и цикл requestAnimationFrame.
 * - Физика, паркур, инерция и баллистика строго привязаны к deltaTime (без лимита в 60 FPS: 60 / 90 / 120 Гц)
 * - Глобальный timeScale влияет на мир, но не замедляет поворот камеры пальцем
 * - Экспортирует методы паузы/возобновления для жизненного цикла Android Activity
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  let renderer, scene, camera;
  let state = 'menu'; // 'menu' | 'play' | 'pause' | 'gameover'
  let lastTime = 0;
  let totalRawTime = 0;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let currentFps = 60;
  let rafId = null;
  let selectedMapId = 'rooftops';

  const G = window.PulseGame;

  function initThree() {
    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.15, 320);

    G.Economy.init();
    G.Textures.init(renderer);
    G.Models.init();
    G.Arena.build(scene, selectedMapId);
    G.Loot.init(scene);
    G.Player.build(scene);
    G.CamSys.init(camera);
    G.Weapon.init(scene);
    G.Bots.init(scene);
    G.Controls.init();
    G.HUD.init();
    G.Armory.init();

    // Стартовый обзор арены для живого меню
    G.Bots.reset();
    G.HUD.syncModeToggles(G.TimeMode.mode);
    G.HUD.syncMapSelector(selectedMapId);
    G.HUD.showScreen('menu');

    window.addEventListener('resize', onResize);
    bindUI();

    lastTime = performance.now();
    loop(lastTime);
  }

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (camera && renderer) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      renderer.setSize(w, h, false);
      if (G.Armory) G.Armory.onResize(w, h);
    }
  }

  function startMatch() {
    G.AudioSys.init();
    if (G.Armory && G.Armory.active) G.Armory.close();
    G.Economy.startMatch();
    G.TimeMode.reset();
    G.Arena.update(0.016, totalRawTime);
    G.Loot.reset();
    G.Player.reset();
    G.Player.applyCurrentSkins();
    G.CamSys.reset(0);
    G.Weapon.reset();
    G.Bots.reset();
    G.Controls.resetInputs();
    G.Controls.setActive(true);
    G.HUD.syncModeToggles(G.TimeMode.mode);
    G.HUD.showScreen('play');
    state = 'play';
  }

  function setPaused(paused) {
    if (state === 'menu' || state === 'gameover') return;
    if (paused && state === 'play') {
      state = 'pause';
      G.TimeMode.paused = true;
      G.Controls.setActive(false);
      G.HUD.syncModeToggles(G.TimeMode.mode);
      G.HUD.showScreen('pause');
    } else if (!paused && state === 'pause') {
      state = 'play';
      G.TimeMode.paused = false;
      G.Controls.setActive(true);
      G.HUD.showScreen('play');
      lastTime = performance.now();
    }
  }

  function returnToMenu() {
    state = 'menu';
    G.TimeMode.reset();
    G.Controls.setActive(false);
    G.HUD.syncModeToggles(G.TimeMode.mode);
    G.HUD.showScreen('menu');
  }

  function bindUI() {
    const btnPlay = document.getElementById('btn-play');
    if (btnPlay) btnPlay.addEventListener('click', startMatch);

    const btnPause = document.getElementById('btn-pause');
    if (btnPause) {
      btnPause.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPaused(true);
      });
    }

    const btnResume = document.getElementById('btn-resume');
    if (btnResume) btnResume.addEventListener('click', () => setPaused(false));

    const btnRestartPause = document.getElementById('btn-restart-pause');
    if (btnRestartPause) btnRestartPause.addEventListener('click', startMatch);

    const btnMenuPause = document.getElementById('btn-menu-pause');
    if (btnMenuPause) btnMenuPause.addEventListener('click', returnToMenu);

    const btnRetry = document.getElementById('btn-retry');
    if (btnRetry) btnRetry.addEventListener('click', startMatch);

    const btnMenuOver = document.getElementById('btn-menu-over');
    if (btnMenuOver) btnMenuOver.addEventListener('click', returnToMenu);

    // Переключатели сложности Standard / Hardcore в меню И на паузе
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        G.TimeMode.setMode(btn.dataset.mode);
        G.HUD.syncModeToggles(G.TimeMode.mode);
      });
    });

    // Селектор 3 паркур-арен с мгновенным живым предпросмотром позади меню
    document.querySelectorAll('.map-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.map;
        if (!id || id === selectedMapId) return;
        selectedMapId = id;
        G.HUD.syncMapSelector(selectedMapId);
        G.Arena.build(scene, selectedMapId);
        G.Loot.reset();
        G.Bots.reset();
        G.Player.reset();
      });
    });

    // Кнопка настроек в главном меню
    const btnMenuSettings = document.getElementById('btn-menu-settings');
    const menuSettingsBox = document.getElementById('menu-settings-box');
    if (btnMenuSettings && menuSettingsBox) {
      btnMenuSettings.addEventListener('click', () => {
        menuSettingsBox.classList.toggle('hidden');
      });
    }

    // Синхронизированные слайдеры чувствительности камеры (меню + пауза)
    const sensInputs = document.querySelectorAll('.sens-input');
    sensInputs.forEach((slider) => {
      slider.addEventListener('input', () => {
        const val = parseFloat(slider.value);
        G.Controls.sensitivity = val;
        sensInputs.forEach((s) => { s.value = String(val); });
      });
    });

    // Синхронизированные переключатели звука (меню + пауза)
    const soundBtns = document.querySelectorAll('.sound-toggle-btn');
    soundBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = !G.AudioSys.enabled;
        G.AudioSys.setEnabled(next);
        soundBtns.forEach((b) => { b.textContent = next ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ'; });
      });
    });
  }

  function loop(now) {
    rafId = requestAnimationFrame(loop);

    // Строгий deltaTime без ограничения на 60 FPS (работает на 60 / 90 / 120 Гц)
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    totalRawTime += rawDt;

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }

    G.Models.updateAnimatedMaterials(totalRawTime);

    if (G.Armory && G.Armory.active) {
      G.Armory.updateAndRender(renderer, rawDt, totalRawTime);
      return;
    }

    if (state === 'menu') {
      G.Arena.update(rawDt, totalRawTime);
      G.CamSys.updateMenuOrbit(rawDt);
      renderer.render(scene, camera);
      return;
    }

    if (state === 'pause' || state === 'gameover') {
      renderer.render(scene, camera);
      return;
    }

    // ===== Активный геймплей =====
    G.Controls.syncKeyboardFallback();
    G.Economy.updateMatch(rawDt);

    // Проверка условия Bullet Time (ТОЛЬКО в Standard Mode):
    // Огонь/Прицел в паркуре ИЛИ воздушный/стеновой рывок с холодным оружием
    const wantSlowMo = ((G.Controls.firing || G.Controls.ads) && G.Player.isInParkourAction()) || G.Player.meleeBtTimer > 0;
    const btEvent = G.TimeMode.update(rawDt, wantSlowMo);
    if (btEvent.entered) G.AudioSys.playBulletTimeToggle(true);
    if (btEvent.exited) G.AudioSys.playBulletTimeToggle(false);
    G.AudioSys.updateTimeScale(G.TimeMode.timeScale);

    // Глобальный масштабированный шаг времени для физики мира
    const scaledDt = rawDt * G.TimeMode.timeScale;

    G.Arena.update(scaledDt, totalRawTime);
    G.Loot.update(scaledDt, totalRawTime, G.Player, G.Weapon, G.Controls);
    G.Player.update(scaledDt, rawDt, G.Controls, G.CamSys.yaw);
    G.CamSys.update(rawDt, G.Player, G.TimeMode, G.Controls);
    G.Weapon.update(scaledDt, rawDt, G.Controls, G.Player, G.CamSys, G.Bots, G.TimeMode);
    G.Bots.update(scaledDt, G.Player, G.TimeMode);

    G.HUD.update(rawDt, G.Player, G.Weapon, G.Bots, G.TimeMode, currentFps, G.Loot);

    if (!G.Player.alive && state === 'play') {
      state = 'gameover';
      const crSummary = G.Economy.finishMatch();
      G.Controls.setActive(false);
      G.TimeMode.reset();
      G.HUD.showGameOver(G.Bots, G.TimeMode, crSummary);
    }

    renderer.render(scene, camera);
  }

  // Публичные хуки для Android MainActivity (onPause / onBackPressed)
  G.setPaused = setPaused;
  G.getGameState = () => state;
  G.startMatch = startMatch;

  window.addEventListener('DOMContentLoaded', initThree);
})();
