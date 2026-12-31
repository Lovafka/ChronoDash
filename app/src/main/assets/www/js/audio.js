/**
 * Модуль процедурного звука (Web Audio API).
 * Не требует внешних MP3/OGG файлов — идеально для легкого APK.
 * Тон и фильтр звуков динамически снижаются при Bullet Time (timeScale < 1).
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const AudioSys = {
    ctx: null,
    noiseBuffer: null,
    enabled: true,
    masterGain: null,
    slowMoFilter: null,

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.42;

        // Общий LowPass фильтр для атмосферного "глубокого" звучания в Bullet Time
        this.slowMoFilter = this.ctx.createBiquadFilter();
        this.slowMoFilter.type = 'lowpass';
        this.slowMoFilter.frequency.value = 18000;
        this.slowMoFilter.Q.value = 0.8;

        this.slowMoFilter.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        // Предвычисляем буфер белого шума для выстрелов, подкатов и взрывов
        const sr = this.ctx.sampleRate;
        this.noiseBuffer = this.ctx.createBuffer(1, sr * 1.0, sr);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } catch (e) {
        this.ctx = null;
      }
    },

    setEnabled(val) {
      this.enabled = !!val;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.enabled ? 0.42 : 0, this.ctx.currentTime, 0.04);
      }
    },

    updateTimeScale(timeScale) {
      if (!this.ctx || !this.slowMoFilter) return;
      // В замедлении срез частот плавно падает, делая звук кинематографичным
      const targetFreq = 1600 + (timeScale - 0.35) / 0.65 * 16400;
      const clamped = Math.max(900, Math.min(18000, targetFreq));
      this.slowMoFilter.frequency.setTargetAtTime(clamped, this.ctx.currentTime, 0.05);
    },

    _pitch(timeScale) {
      // Легкое снижение высоты тона в замедлении (не ниже 0.48, чтобы оставалось сочно)
      return 0.48 + 0.52 * Math.max(0, Math.min(1, timeScale));
    },

    playShoot(timeScale, isHardcore) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      // 1. Хлёсткий щелчок пороховых газов
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = (isHardcore ? 1.15 : 1.0) * p * (0.94 + Math.random() * 0.12);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isHardcore ? 2100 : 1750) * p, t);
      bp.frequency.exponentialRampToValueAtTime(340 * p, t + 0.08 / p);
      bp.Q.value = 1.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09 / p);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + 0.11 / p);

      // 2. Плотный низкий удар затвора
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210 * p, t);
      osc.frequency.exponentialRampToValueAtTime(52 * p, t + 0.075 / p);

      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.32, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.08 / p);

      osc.connect(og);
      og.connect(this.slowMoFilter);
      osc.start(t);
      osc.stop(t + 0.09 / p);
    },

    playBotShoot(timeScale, isSniper) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = (isSniper ? 0.68 : 1.05) * p;

      const filter = this.ctx.createBiquadFilter();
      filter.type = isSniper ? 'lowpass' : 'bandpass';
      filter.frequency.setValueAtTime((isSniper ? 2900 : 1200) * p, t);
      filter.frequency.exponentialRampToValueAtTime(180 * p, t + (isSniper ? 0.28 : 0.08) / p);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isSniper ? 0.42 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (isSniper ? 0.30 : 0.09) / p);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + (isSniper ? 0.34 : 0.10) / p);
    },

    playHitMarker(isKill, timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const osc = this.ctx.createOscillator();
      osc.type = isKill ? 'sine' : 'triangle';
      const g = this.ctx.createGain();

      if (isKill) {
        osc.frequency.setValueAtTime(580 * p, t);
        osc.frequency.exponentialRampToValueAtTime(1240 * p, t + 0.09);
        g.gain.setValueAtTime(0.28, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      } else {
        osc.frequency.setValueAtTime(1450 * p, t);
        osc.frequency.exponentialRampToValueAtTime(820 * p, t + 0.035);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      }

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + (isKill ? 0.24 : 0.055));
    },

    playPlayerDamage() {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.30, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    },

    playJump(kind, timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const base = kind === 'double' ? 280 : kind === 'wall' ? 330 : kind === 'pad' ? 220 : 170;
      const top = kind === 'pad' ? 920 : kind === 'wall' ? 680 : 460;
      const dur = kind === 'pad' ? 0.28 : 0.12;

      osc.frequency.setValueAtTime(base * p, t);
      osc.frequency.exponentialRampToValueAtTime(top * p, t + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(kind === 'pad' ? 0.28 : 0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.03);

      osc.connect(g);
      g.connect(this.slowMoFilter);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    },

    playDash(timeScale) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.4 * p;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 * p, t);
      bp.frequency.exponentialRampToValueAtTime(420 * p, t + 0.18);
      bp.Q.value = 0.7;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + 0.22);
    },

    playSlide(timeScale) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.75 * p;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980 * p, t);
      bp.frequency.exponentialRampToValueAtTime(360 * p, t + 0.25);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.27);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + 0.28);
    },

    playBulletTimeToggle(entering) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      if (entering) {
        osc.frequency.setValueAtTime(190, t);
        osc.frequency.exponentialRampToValueAtTime(48, t + 0.28);
      } else {
        osc.frequency.setValueAtTime(60, t);
        osc.frequency.exponentialRampToValueAtTime(185, t + 0.2);
      }
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.32);
    },

    playReload() {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      [0, 0.32].forEach((offset, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(idx === 0 ? 440 : 660, t + offset);
        osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 220 : 880, t + offset + 0.06);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.11, t + offset);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.08);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t + offset);
        osc.stop(t + offset + 0.09);
      });
    },

    playSniperWarning() {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1100, t);
      osc.frequency.exponentialRampToValueAtTime(1900, t + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.19);
    },

    // ===== Звуки ближнего боя и лута (учитывают Bullet Time pitch) =====
    playKatanaSlash(timeScale) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.65 * p * (0.94 + Math.random() * 0.12);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3400 * p, t);
      bp.frequency.exponentialRampToValueAtTime(520 * p, t + 0.16 / p);
      bp.Q.value = 2.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18 / p);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + 0.20 / p);

      // Тонкий звон стали
      const ring = this.ctx.createOscillator();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(1800 * p, t);
      ring.frequency.exponentialRampToValueAtTime(920 * p, t + 0.12 / p);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.08, t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.14 / p);
      ring.connect(rg);
      rg.connect(this.slowMoFilter);
      ring.start(t);
      ring.stop(t + 0.16 / p);
    },

    playBatSwing(timeScale) {
      if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.85 * p;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(680 * p, t);
      bp.frequency.exponentialRampToValueAtTime(190 * p, t + 0.22 / p);
      bp.Q.value = 1.4;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.30, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24 / p);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.slowMoFilter);
      src.start(t);
      src.stop(t + 0.26 / p);
    },

    playBatHit(isKill, timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      // Сочный деревянно-металлический удар "Home Run"
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((isKill ? 420 : 300) * p, t);
      osc.frequency.exponentialRampToValueAtTime(62 * p, t + (isKill ? 0.22 : 0.13) / p);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isKill ? 0.56 : 0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (isKill ? 0.24 : 0.14) / p);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26 / p);

      // Щелчок по бите
      if (isKill) {
        const crack = this.ctx.createOscillator();
        crack.type = 'sine';
        crack.frequency.setValueAtTime(980 * p, t);
        crack.frequency.exponentialRampToValueAtTime(1450 * p, t + 0.08);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.22, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        crack.connect(cg);
        cg.connect(this.masterGain);
        crack.start(t);
        crack.stop(t + 0.20);
      }
    },

    playKatanaHit(isKill, timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1180 * p, t);
      osc.frequency.exponentialRampToValueAtTime(220 * p, t + 0.10 / p);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isKill ? 0.28 : 0.20, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12 / p);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.14 / p);
    },

    playDeflect(timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);

      // Яркий звон отражённой пули
      [2200, 3150].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq * p, t);
        osc.frequency.exponentialRampToValueAtTime((freq * 0.62) * p, t + 0.26);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(i === 0 ? 0.28 : 0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.30);
      });
    },

    playPickup(type) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const notes = type === 'katana' ? [660, 990, 1320] : [330, 495, 660];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + idx * 0.055);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.18, t + idx * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.14);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t + idx * 0.055);
        osc.stop(t + idx * 0.055 + 0.16);
      });
    },

    playSlam(timeScale) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const p = this._pitch(timeScale);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160 * p, t);
      osc.frequency.exponentialRampToValueAtTime(34 * p, t + 0.28);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.48, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.34);
    },

    // ===== Звуки кейсов, рулетки и валюты CR =====
    playRouletteTick(isGold) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      if (isGold) {
        // Высокий золотой звон при прохождении мимо легендарной карточки
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, t);
        osc.frequency.exponentialRampToValueAtTime(2340, t + 0.08);
        g.gain.setValueAtTime(0.20, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.18);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640 + Math.random() * 60, t);
        osc.frequency.exponentialRampToValueAtTime(280, t + 0.025);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.038);
      }
    },

    playCaseOpen(rarity) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const chords = {
        common: [523, 659],
        rare: [523, 659, 784],
        epic: [587, 740, 880, 1175],
        legendary: [440, 554, 659, 880, 1109, 1319]
      };
      const notes = chords[rarity] || chords.common;
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = rarity === 'legendary' ? 'sawtooth' : 'triangle';
        const delay = i * (rarity === 'legendary' ? 0.075 : 0.06);
        osc.frequency.setValueAtTime(freq, t + delay);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = rarity === 'legendary' ? 3800 : 2800;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(rarity === 'legendary' ? 0.14 : 0.16, t + delay);
        g.gain.exponentialRampToValueAtTime(0.001, t + delay + (rarity === 'legendary' ? 0.65 : 0.42));
        osc.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain);
        osc.start(t + delay);
        osc.stop(t + delay + 0.72);
      });
    },

    playCreditEarn() {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(988, t);
      osc.frequency.setValueAtTime(1319, t + 0.045);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  };

  window.PulseGame.AudioSys = AudioSys;
})();
