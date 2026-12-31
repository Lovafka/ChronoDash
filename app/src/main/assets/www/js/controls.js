/**
 * Модуль мобильного управления (Multi-Touch) + клавиатура/мышь для тестирования на ПК.
 * - Левый стик: движение + авто-спринт при сильном отклонении
 * - Правая половина экрана: свободные свайпы для вращения камеры
 * - Кнопка Огонь: стрельба + одновременная доводка прицела тем же пальцем!
 * - Кнопки Прыжок, Подкат/Рывок, Прицел, Перезарядка
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const Controls = {
    moveX: 0,
    moveY: 0,
    firing: false,
    ads: false,
    sensitivity: 0.0046,

    _jumpQueued: false,
    _slideDashQueued: false,
    _reloadQueued: false,
    _swapQueued: false,
    _pickupQueued: false,

    // Состояние указателей для мультитача
    _joyPointerId: null,
    _joyOriginX: 0,
    _joyOriginY: 0,
    _joyMaxRadius: 56,

    _lookPointerId: null,
    _lookLastX: 0,
    _lookLastY: 0,

    _firePointerId: null,
    _fireLastX: 0,
    _fireLastY: 0,

    // Клавиатура
    _keys: {},
    _active: false,

    _joyBaseEl: null,
    _joyKnobEl: null,
    _joySprintEl: null,

    init() {
      this._joyBaseEl = document.getElementById('joy-base');
      this._joyKnobEl = document.getElementById('joy-knob');
      this._joySprintEl = document.getElementById('joy-sprint-ring');

      const joyZone = document.getElementById('joy-zone');
      const lookZone = document.getElementById('look-zone');
      const btnFire = document.getElementById('btn-fire');
      const btnJump = document.getElementById('btn-jump');
      const btnSlide = document.getElementById('btn-slide');
      const btnAds = document.getElementById('btn-ads');
      const btnReload = document.getElementById('btn-reload');
      const btnSwap = document.getElementById('btn-swap');
      const btnPickup = document.getElementById('btn-pickup');

      // Левый виртуальный стик
      if (joyZone) {
        joyZone.addEventListener('pointerdown', (e) => {
          if (!this._active || this._joyPointerId !== null) return;
          e.preventDefault();
          joyZone.setPointerCapture(e.pointerId);
          this._joyPointerId = e.pointerId;
          const rect = this._joyBaseEl.getBoundingClientRect();
          this._joyOriginX = rect.left + rect.width / 2;
          this._joyOriginY = rect.top + rect.height / 2;
          this._updateJoystick(e.clientX, e.clientY);
        });
        const endJoy = (e) => {
          if (e.pointerId !== this._joyPointerId) return;
          this._joyPointerId = null;
          this.moveX = 0;
          this.moveY = 0;
          if (this._joyKnobEl) {
            this._joyKnobEl.style.transform = 'translate(0px, 0px)';
          }
          if (this._joySprintEl) {
            this._joySprintEl.classList.remove('active');
          }
        };
        joyZone.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this._joyPointerId) return;
          e.preventDefault();
          this._updateJoystick(e.clientX, e.clientY);
        });
        joyZone.addEventListener('pointerup', endJoy);
        joyZone.addEventListener('pointercancel', endJoy);
      }

      // Правая зона свайпа камеры
      if (lookZone) {
        lookZone.addEventListener('pointerdown', (e) => {
          if (!this._active || this._lookPointerId !== null) return;
          e.preventDefault();
          lookZone.setPointerCapture(e.pointerId);
          this._lookPointerId = e.pointerId;
          this._lookLastX = e.clientX;
          this._lookLastY = e.clientY;
        });
        lookZone.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this._lookPointerId) return;
          e.preventDefault();
          const dx = e.clientX - this._lookLastX;
          const dy = e.clientY - this._lookLastY;
          this._lookLastX = e.clientX;
          this._lookLastY = e.clientY;
          window.PulseGame.CamSys.applyLookDelta(dx, dy, this.sensitivity);
        });
        const endLook = (e) => {
          if (e.pointerId !== this._lookPointerId) return;
          this._lookPointerId = null;
        };
        lookZone.addEventListener('pointerup', endLook);
        lookZone.addEventListener('pointercancel', endLook);
      }

      // Кнопка ОГОНЬ (поддерживает одновременное доведение прицела пальцем!)
      if (btnFire) {
        btnFire.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          btnFire.setPointerCapture(e.pointerId);
          this._firePointerId = e.pointerId;
          this._fireLastX = e.clientX;
          this._fireLastY = e.clientY;
          this.firing = true;
          btnFire.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        });
        btnFire.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this._firePointerId) return;
          e.preventDefault();
          const dx = e.clientX - this._fireLastX;
          const dy = e.clientY - this._fireLastY;
          this._fireLastX = e.clientX;
          this._fireLastY = e.clientY;
          window.PulseGame.CamSys.applyLookDelta(dx, dy, this.sensitivity * 0.92);
        });
        const endFire = (e) => {
          if (e.pointerId !== this._firePointerId) return;
          this._firePointerId = null;
          this.firing = false;
          btnFire.classList.remove('pressed');
        };
        btnFire.addEventListener('pointerup', endFire);
        btnFire.addEventListener('pointercancel', endFire);
      }

      // Кнопка ПРЫЖОК
      if (btnJump) {
        btnJump.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this._jumpQueued = true;
          btnJump.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        });
        const up = () => btnJump.classList.remove('pressed');
        btnJump.addEventListener('pointerup', up);
        btnJump.addEventListener('pointercancel', up);
      }

      // Кнопка ПОДКАТ / РЫВОК
      if (btnSlide) {
        btnSlide.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this._slideDashQueued = true;
          btnSlide.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        });
        const up = () => btnSlide.classList.remove('pressed');
        btnSlide.addEventListener('pointerup', up);
        btnSlide.addEventListener('pointercancel', up);
      }

      // Кнопка ПРИЦЕЛ (ADS — в Standard запускает Bullet Time в паркуре)
      if (btnAds) {
        btnAds.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this.ads = !this.ads;
          btnAds.classList.toggle('active', this.ads);
          window.PulseGame.AudioSys.init();
        });
      }

      // Кнопка ПЕРЕЗАРЯДКА
      if (btnReload) {
        btnReload.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this._reloadQueued = true;
          btnReload.classList.add('pressed');
        });
        const up = () => btnReload.classList.remove('pressed');
        btnReload.addEventListener('pointerup', up);
        btnReload.addEventListener('pointercancel', up);
      }

      // Кнопка СМЕНЫ ОРУЖИЯ (ПП <-> Катана/Бита)
      if (btnSwap) {
        btnSwap.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this._swapQueued = true;
          btnSwap.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        });
        const up = () => btnSwap.classList.remove('pressed');
        btnSwap.addEventListener('pointerup', up);
        btnSwap.addEventListener('pointercancel', up);
      }

      // Контекстная кнопка ПОДОБРАТЬ
      if (btnPickup) {
        btnPickup.addEventListener('pointerdown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          this._pickupQueued = true;
          window.PulseGame.AudioSys.init();
        });
      }

      // Клавиатура для удобства отладки на ПК / хромбуках
      window.addEventListener('keydown', (e) => {
        if (!this._active) return;
        this._keys[e.code] = true;
        if (e.code === 'Space') this._jumpQueued = true;
        if (e.code === 'ShiftLeft' || e.code === 'KeyC') this._slideDashQueued = true;
        if (e.code === 'KeyR') this._reloadQueued = true;
        if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') this._swapQueued = true;
        if (e.code === 'KeyE') this._pickupQueued = true;
        if (e.code === 'KeyF') this.firing = true;
      });
      window.addEventListener('keyup', (e) => {
        this._keys[e.code] = false;
        if (e.code === 'KeyF') this.firing = false;
      });
    },

    _updateJoystick(clientX, clientY) {
      let dx = clientX - this._joyOriginX;
      let dy = clientY - this._joyOriginY;
      const maxR = this._joyMaxRadius;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.moveX = dx / maxR;
      this.moveY = -dy / maxR; // вверх экрана = вперед (+1)

      if (this._joyKnobEl) {
        this._joyKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      if (this._joySprintEl) {
        this._joySprintEl.classList.toggle('active', dist / maxR > 0.72);
      }
    },

    setActive(val) {
      this._active = !!val;
      if (!val) {
        this.resetInputs();
      }
    },

    resetInputs() {
      this.moveX = 0;
      this.moveY = 0;
      this.firing = false;
      this.ads = false;
      this._jumpQueued = false;
      this._slideDashQueued = false;
      this._reloadQueued = false;
      this._joyPointerId = null;
      this._lookPointerId = null;
      this._firePointerId = null;
      if (this._joyKnobEl) this._joyKnobEl.style.transform = 'translate(0px, 0px)';
      if (this._joySprintEl) this._joySprintEl.classList.remove('active');
      const btnAds = document.getElementById('btn-ads');
      if (btnAds) btnAds.classList.remove('active');
      const btnFire = document.getElementById('btn-fire');
      if (btnFire) btnFire.classList.remove('pressed');
    },

    syncKeyboardFallback() {
      if (this._joyPointerId !== null) return;
      let kx = 0, ky = 0;
      if (this._keys['KeyW'] || this._keys['ArrowUp']) ky += 1;
      if (this._keys['KeyS'] || this._keys['ArrowDown']) ky -= 1;
      if (this._keys['KeyD'] || this._keys['ArrowRight']) kx += 1;
      if (this._keys['KeyA'] || this._keys['ArrowLeft']) kx -= 1;
      if (kx !== 0 || ky !== 0) {
        const len = Math.hypot(kx, ky);
        this.moveX = kx / len;
        this.moveY = ky / len;
      } else {
        this.moveX = 0;
        this.moveY = 0;
      }
    },

    consumeJump() {
      const v = this._jumpQueued;
      this._jumpQueued = false;
      return v;
    },

    consumeSlideDash() {
      const v = this._slideDashQueued;
      this._slideDashQueued = false;
      return v;
    },

    consumeReload() {
      const v = this._reloadQueued;
      this._reloadQueued = false;
      return v;
    },

    consumeSwap() {
      const v = this._swapQueued;
      this._swapQueued = false;
      return v;
    },

    consumePickup() {
      const v = this._pickupQueued;
      this._pickupQueued = false;
      return v;
    }
  };

  window.PulseGame.Controls = Controls;
})();
