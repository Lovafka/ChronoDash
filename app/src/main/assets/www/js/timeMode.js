/**
 * Модуль управления временем и режимами сложности.
 * Обеспечивает работу Bullet Time (только в Standard) и Hardcore Mode.
 * Все системы физики, пуль и анимаций получают scaledDt = rawDt * timeScale.
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const MODES = {
    STANDARD: 'standard',
    HARDCORE: 'hardcore'
  };

  const TimeMode = {
    MODES,
    mode: MODES.STANDARD,

    // Глобальный множитель времени для мира (камера пальцем не замедляется)
    timeScale: 1.0,
    targetScale: 1.0,
    slowMoScale: 0.35,

    // Энергия Фокуса (0..100) для Bullet Time
    focus: 100,
    maxFocus: 100,
    focusDrainPerSec: 28,
    focusPassiveRegenPerSec: 5.5,
    isBulletTimeActive: false,

    // Флаг паузы
    paused: false,

    // Настройки урона и очков по режимам
    getConfig() {
      if (this.mode === MODES.HARDCORE) {
        return {
          name: 'HARDCORE',
          labelRu: 'ХАРДКОР',
          bulletTimeEnabled: false,
          aimAssistEnabled: false,
          playerDamage: 48,        // Убийство большинства ботов за 2-3 попадания
          botAssaultDamage: 22,    // Высокая опасность от ботов
          botSniperDamage: 68,     // Снайпер почти ваншотит без уклонения
          scoreMultiplier: 2,      // Удвоенные очки за фраги
          enemySpreadMult: 0.85,
          focusOnKill: 0
        };
      }
      return {
        name: 'STANDARD',
        labelRu: 'СТАНДАРТ',
        bulletTimeEnabled: true,
        aimAssistEnabled: true,
        playerDamage: 24,
        botAssaultDamage: 9,
        botSniperDamage: 32,
        scoreMultiplier: 1,
        enemySpreadMult: 1.05,
        focusOnKill: 38
      };
    },

    setMode(newMode) {
      if (newMode !== MODES.STANDARD && newMode !== MODES.HARDCORE) return;
      this.mode = newMode;
      if (newMode === MODES.HARDCORE) {
        this.isBulletTimeActive = false;
        this.targetScale = 1.0;
        this.timeScale = 1.0;
      }
    },

    reset() {
      this.timeScale = 1.0;
      this.targetScale = 1.0;
      this.focus = this.maxFocus;
      this.isBulletTimeActive = false;
      this.paused = false;
    },

    addFocus(amount) {
      if (this.mode === MODES.HARDCORE) return;
      this.focus = Math.min(this.maxFocus, Math.max(0, this.focus + amount));
    },

    /**
     * Обновляет timeScale и шкалу Фокуса по реальному rawDt (в секундах).
     * Bullet Time активируется ТОЛЬКО в Standard режиме, если игрок:
     * - зажимает Огонь или Прицел во время паркура (прыжок, бег по стене, подкат, воздушный рывок)
     * - и имеет запас энергии Фокуса.
     */
    update(rawDt, wantSlowMo) {
      const cfg = this.getConfig();
      const prevActive = this.isBulletTimeActive;

      if (!cfg.bulletTimeEnabled) {
        this.isBulletTimeActive = false;
        this.targetScale = 1.0;
        this.timeScale += (1.0 - this.timeScale) * Math.min(1, rawDt * 18);
        return { entered: false, exited: false };
      }

      const minToEnter = prevActive ? 2 : 10;
      if (wantSlowMo && this.focus > minToEnter) {
        this.isBulletTimeActive = true;
        this.targetScale = this.slowMoScale;
        this.focus = Math.max(0, this.focus - this.focusDrainPerSec * rawDt);
      } else {
        this.isBulletTimeActive = false;
        this.targetScale = 1.0;
        this.focus = Math.min(this.maxFocus, this.focus + this.focusPassiveRegenPerSec * rawDt);
      }

      // Плавный вход и выход из замедления на основе реального deltaTime
      const lerpSpeed = this.isBulletTimeActive ? 13 : 10;
      this.timeScale += (this.targetScale - this.timeScale) * Math.min(1, rawDt * lerpSpeed);
      if (Math.abs(this.timeScale - this.targetScale) < 0.005) {
        this.timeScale = this.targetScale;
      }

      return {
        entered: !prevActive && this.isBulletTimeActive,
        exited: prevActive && !this.isBulletTimeActive
      };
    }
  };

  window.PulseGame.TimeMode = TimeMode;
})();
