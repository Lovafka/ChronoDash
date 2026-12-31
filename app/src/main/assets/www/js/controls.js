/**
 * Полностью переписанный модуль сенсорного управления (Multi-Touch Fix).
 * Каждый палец жестко привязан к уникальному touch.identifier:
 * - Палец на левом стике управляет только движением (+ авто-спринт)
 * - Любой свободный палец в правой части экрана (включая зажатие и скольжение по кнопке Огонь)
 *   плавно вращает камеру без рывков и конфликтов
 * - Стандартные жесты браузера отключены (preventDefault, touch-action: none, user-select: none)
 * - Сохранена поддержка мыши/клавиатуры для проверки на ПК
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const Controls = {
    moveX: 0,
    moveY: 0,
    firing: false,
    ads: false,
    sensitivity: 0.0052,

    _jumpQueued: false,
    _slideDashQueued: false,
    _reloadQueued: false,
    _swapQueued: false,
    _pickupQueued: false,

    // Уникальные touch.identifier для независимых пальцев
    _joyTouchId: null,
    _joyOriginX: 0,
    _joyOriginY: 0,
    _joyMaxRadius: 56,

    _lookTouchId: null,
    _lookLastX: 0,
    _lookLastY: 0,

    _fireTouchId: null,
    _fireLastX: 0,
    _fireLastY: 0,

    // Mouse fallback для ПК
    _mouseLookDown: false,
    _mouseLastX: 0,
    _mouseLastY: 0,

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

      // Блокируем контекстное меню и случайные системные жесты WebView
      document.addEventListener('contextmenu', (e) => e.preventDefault());

      const findTouch = (touchList, id) => {
        for (let i = 0; i < touchList.length; i++) {
          if (touchList[i].identifier === id) return touchList[i];
        }
        return null;
      };

      // ===== 1. ЛЕВЫЙ СТИК (только touch.identifier) =====
      if (joyZone) {
        joyZone.addEventListener('touchstart', (e) => {
          if (!this._active) return;
          e.preventDefault();
          if (this._joyTouchId !== null) return;
          const t = e.changedTouches[0];
          if (!t) return;
          this._joyTouchId = t.identifier;
          const rect = this._joyBaseEl.getBoundingClientRect();
          this._joyOriginX = rect.left + rect.width / 2;
          this._joyOriginY = rect.top + rect.height / 2;
          this._updateJoystick(t.clientX, t.clientY);
          window.PulseGame.AudioSys.init();
        }, { passive: false });

        joyZone.addEventListener('touchmove', (e) => {
          if (this._joyTouchId === null) return;
          const t = findTouch(e.changedTouches, this._joyTouchId);
          if (!t) return;
          e.preventDefault();
          this._updateJoystick(t.clientX, t.clientY);
        }, { passive: false });

        const endJoyTouch = (e) => {
          if (this._joyTouchId === null) return;
          if (!findTouch(e.changedTouches, this._joyTouchId)) return;
          e.preventDefault();
          this._joyTouchId = null;
          this.moveX = 0;
          this.moveY = 0;
          if (this._joyKnobEl) this._joyKnobEl.style.transform = 'translate(0px, 0px)';
          if (this._joySprintEl) this._joySprintEl.classList.remove('active');
        };
        joyZone.addEventListener('touchend', endJoyTouch, { passive: false });
        joyZone.addEventListener('touchcancel', endJoyTouch, { passive: false });
      }

      // ===== 2. ПРАВАЯ ЗОНА СВАЙПА КАМЕРЫ =====
      if (lookZone) {
        lookZone.addEventListener('touchstart', (e) => {
          if (!this._active) return;
          e.preventDefault();
          if (this._lookTouchId !== null) return;
          const t = e.changedTouches[0];
          if (!t || t.identifier === this._joyTouchId) return;
          this._lookTouchId = t.identifier;
          this._lookLastX = t.clientX;
          this._lookLastY = t.clientY;
        }, { passive: false });

        lookZone.addEventListener('touchmove', (e) => {
          if (this._lookTouchId === null) return;
          const t = findTouch(e.changedTouches, this._lookTouchId);
          if (!t) return;
          e.preventDefault();
          const dx = t.clientX - this._lookLastX;
          const dy = t.clientY - this._lookLastY;
          this._lookLastX = t.clientX;
          this._lookLastY = t.clientY;
          window.PulseGame.CamSys.applyLookDelta(dx, dy, this.sensitivity);
        }, { passive: false });

        const endLookTouch = (e) => {
          if (this._lookTouchId === null) return;
          if (!findTouch(e.changedTouches, this._lookTouchId)) return;
          e.preventDefault();
          this._lookTouchId = null;
        };
        lookZone.addEventListener('touchend', endLookTouch, { passive: false });
        lookZone.addEventListener('touchcancel', endLookTouch, { passive: false });

        // Mouse fallback для десктопа
        lookZone.addEventListener('mousedown', (e) => {
          if (!this._active) return;
          this._mouseLookDown = true;
          this._mouseLastX = e.clientX;
          this._mouseLastY = e.clientY;
        });
        window.addEventListener('mousemove', (e) => {
          if (!this._active || !this._mouseLookDown) return;
          const dx = e.clientX - this._mouseLastX;
          const dy = e.clientY - this._mouseLastY;
          this._mouseLastX = e.clientX;
          this._mouseLastY = e.clientY;
          window.PulseGame.CamSys.applyLookDelta(dx, dy, this.sensitivity);
        });
        window.addEventListener('mouseup', () => { this._mouseLookDown = false; });
      }

      // ===== 3. КНОПКА ОГОНЬ (одновременный огонь + плавная доводка камеры тем же пальцем!) =====
      if (btnFire) {
        btnFire.addEventListener('touchstart', (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          const t = e.changedTouches[0];
          if (!t) return;
          this._fireTouchId = t.identifier;
          this._fireLastX = t.clientX;
          this._fireLastY = t.clientY;
          this.firing = true;
          btnFire.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        }, { passive: false });

        btnFire.addEventListener('touchmove', (e) => {
          if (this._fireTouchId === null) return;
          const t = findTouch(e.changedTouches, this._fireTouchId);
          if (!t) return;
          e.preventDefault();
          e.stopPropagation();
          const dx = t.clientX - this._fireLastX;
          const dy = t.clientY - this._fireLastY;
          this._fireLastX = t.clientX;
          this._fireLastY = t.clientY;
          window.PulseGame.CamSys.applyLookDelta(dx, dy, this.sensitivity * 0.94);
        }, { passive: false });

        const endFireTouch = (e) => {
          if (this._fireTouchId === null) return;
          if (!findTouch(e.changedTouches, this._fireTouchId)) return;
          e.preventDefault();
          e.stopPropagation();
          this._fireTouchId = null;
          this.firing = false;
          btnFire.classList.remove('pressed');
        };
        btnFire.addEventListener('touchend', endFireTouch, { passive: false });
        btnFire.addEventListener('touchcancel', endFireTouch, { passive: false });

        // Mouse fallback
        btnFire.addEventListener('mousedown', (e) => {
          if (!this._active) return;
          e.preventDefault();
          this.firing = true;
          btnFire.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        });
        window.addEventListener('mouseup', () => {
          if (this._fireTouchId === null) {
            this.firing = false;
            btnFire.classList.remove('pressed');
          }
        });
      }

      // ===== 4. Вспомогательный биндер кнопок с touch + mouse =====
      const bindTapBtn = (el, onDown, toggleClass) => {
        if (!el) return;
        const press = (e) => {
          if (!this._active) return;
          e.preventDefault();
          e.stopPropagation();
          onDown();
          if (toggleClass !== false) el.classList.add('pressed');
          window.PulseGame.AudioSys.init();
        };
        const release = (e) => {
          if (toggleClass !== false) el.classList.remove('pressed');
        };
        el.addEventListener('touchstart', press, { passive: false });
        el.addEventListener('touchend', release, { passive: false });
        el.addEventListener('touchcancel', release, { passive: false });
        el.addEventListener('mousedown', press);
        el.addEventListener('mouseup', release);
      };

      bindTapBtn(btnJump, () => { this._jumpQueued = true; });
      bindTapBtn(btnSlide, () => { this._slideDashQueued = true; });
      bindTapBtn(btnReload, () => { this._reloadQueued = true; });
      bindTapBtn(btnSwap, () => { this._swapQueued = true; });
      bindTapBtn(btnPickup, () => { this._pickupQueued = true; }, false);
      bindTapBtn(btnAds, () => {
        this.ads = !this.ads;
        btnAds.classList.toggle('active', this.ads);
      }, false);

      // ===== 5. Клавиатура для тестов на ПК =====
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
      this.moveY = -dy / maxR;

      if (this._joyKnobEl) {
        this._joyKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      if (this._joySprintEl) {
        this._joySprintEl.classList.toggle('active', dist / maxR > 0.72);
      }
    },

    setActive(val) {
      this._active = !!val;
      if (!val) this.resetInputs();
    },

    resetInputs() {
      this.moveX = 0;
      this.moveY = 0;
      this.firing = false;
      this.ads = false;
      this._jumpQueued = false;
      this._slideDashQueued = false;
      this._reloadQueued = false;
      this._swapQueued = false;
      this._pickupQueued = false;
      this._joyTouchId = null;
      this._lookTouchId = null;
      this._fireTouchId = null;
      this._mouseLookDown = false;
      if (this._joyKnobEl) this._joyKnobEl.style.transform = 'translate(0px, 0px)';
      if (this._joySprintEl) this._joySprintEl.classList.remove('active');
      const btnAds = document.getElementById('btn-ads');
      if (btnAds) btnAds.classList.remove('active');
      const btnFire = document.getElementById('btn-fire');
      if (btnFire) btnFire.classList.remove('pressed');
    },

    syncKeyboardFallback() {
      if (this._joyTouchId !== null) return;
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
