/**
 * Модуль HUD и меню:
 * - Здоровье, полоска Фокуса Bullet Time (скрывается в Hardcore Mode), заряды рывка
 * - Активное оружие (ПП / Катана / Бита), иконка и прочность/заряд подобранного оружия
 * - Контекстная кнопка «ПОДОБРАТЬ» рядом с прицелом
 * - Динамическая кнопка ОГОНЬ / УДАР и кнопка смены оружия
 * - Фраги, очки, режим (Standard / Hardcore), спидлайны и виньетка Bullet Time
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const WEAPON_ICONS = {
    smg: `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M2 8h16v4h-4l-1 4h-3l1-4H7v4H4v-4H2V8zm17 1h3v2h-3V9z"/></svg>`,
    katana: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#00e5ff" stroke-width="2.4" stroke-linecap="round"><line x1="4" y1="20" x2="20" y2="4"/><line x1="6" y1="14" x2="10" y2="18"/></svg>`,
    bat: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#ff6d00" stroke-width="3.2" stroke-linecap="round"><line x1="5" y1="19" x2="19" y2="5"/></svg>`
  };

  const HUD = {
    els: {},
    _hitTimer: 0,
    _lastIconKey: '',

    init() {
      const ids = [
        'hud-layer', 'menu-overlay', 'pause-overlay', 'gameover-overlay',
        'hp-fill', 'hp-val', 'focus-row', 'focus-fill', 'focus-val',
        'dash-pip-0', 'dash-pip-1', 'ammo-val', 'ammo-sep', 'ammo-mag', 'reload-bar',
        'weapon-icon', 'weapon-name', 'weapon-widget', 'btn-swap', 'btn-swap-label',
        'btn-pickup', 'btn-pickup-name', 'btn-fire', 'btn-fire-label', 'btn-reload', 'btn-ads',
        'kills-val', 'score-val', 'mode-badge', 'trick-banner', 'evade-pill',
        'speedlines', 'bt-vignette', 'dmg-vignette', 'hitmarker',
        'btn-slide', 'btn-slide-label', 'btn-jump-label',
        'go-kills', 'go-score', 'go-hs', 'go-mode', 'go-cr-earned', 'go-cr-note',
        'fps-val'
      ];
      ids.forEach((id) => {
        this.els[id] = document.getElementById(id);
      });
    },

    showScreen(screenName) {
      if (this.els['menu-overlay']) this.els['menu-overlay'].classList.toggle('hidden', screenName !== 'menu');
      if (this.els['pause-overlay']) this.els['pause-overlay'].classList.toggle('hidden', screenName !== 'pause');
      if (this.els['gameover-overlay']) this.els['gameover-overlay'].classList.toggle('hidden', screenName !== 'gameover');
      if (this.els['hud-layer']) this.els['hud-layer'].classList.toggle('hidden', screenName !== 'play');
    },

    syncModeToggles(mode) {
      document.querySelectorAll('.mode-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
      });
      const isHardcore = mode === 'hardcore';
      if (this.els['focus-row']) {
        this.els['focus-row'].classList.toggle('hidden', isHardcore);
      }
      if (this.els['mode-badge']) {
        this.els['mode-badge'].textContent = isHardcore ? 'HARDCORE · 2×' : 'STANDARD';
        this.els['mode-badge'].classList.toggle('hardcore', isHardcore);
      }
    },

    syncMapSelector(mapId) {
      document.querySelectorAll('.map-card').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.map === mapId);
      });
    },

    showHitMarker(isKill, isHeadshot) {
      const hm = this.els['hitmarker'];
      if (!hm) return;
      hm.classList.remove('active', 'kill', 'headshot');
      void hm.offsetWidth;
      hm.classList.add('active');
      if (isKill) hm.classList.add('kill');
      if (isHeadshot) hm.classList.add('headshot');
      this._hitTimer = isKill ? 0.24 : 0.14;
    },

    showGameOver(bots, timeMode, crSummary) {
      const cfg = timeMode.getConfig();
      if (this.els['go-kills']) this.els['go-kills'].textContent = bots.kills;
      if (this.els['go-score']) this.els['go-score'].textContent = bots.score;
      if (this.els['go-hs']) this.els['go-hs'].textContent = bots.headshots;
      if (this.els['go-mode']) this.els['go-mode'].textContent = cfg.name;
      if (crSummary && this.els['go-cr-earned']) {
        this.els['go-cr-earned'].textContent = `+${crSummary.total} CR`;
      }
      if (crSummary && this.els['go-cr-note']) {
        this.els['go-cr-note'].textContent = crSummary.mult > 1
          ? `Хардкор ×2 CR · Бой +${crSummary.kills} · Паркур +${crSummary.parkour}`
          : `Бой +${crSummary.kills} · Паркур +${crSummary.parkour} · Бонус +${crSummary.bonus}`;
      }
      this.showScreen('gameover');
    },

    update(rawDt, player, weapon, bots, timeMode, fps, loot) {
      if (this._hitTimer > 0) {
        this._hitTimer -= rawDt;
        if (this._hitTimer <= 0 && this.els['hitmarker']) {
          this.els['hitmarker'].classList.remove('active');
        }
      }

      // Здоровье
      const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
      if (this.els['hp-fill']) {
        this.els['hp-fill'].style.width = `${hpPct}%`;
        this.els['hp-fill'].classList.toggle('low', hpPct <= 35);
      }
      if (this.els['hp-val']) this.els['hp-val'].textContent = Math.ceil(player.hp);

      // Фокус Bullet Time (скрыт в Hardcore Mode)
      if (timeMode.mode !== timeMode.MODES.HARDCORE && this.els['focus-fill']) {
        const fp = Math.max(0, Math.min(100, (timeMode.focus / timeMode.maxFocus) * 100));
        this.els['focus-fill'].style.width = `${fp}%`;
        if (this.els['focus-val']) this.els['focus-val'].textContent = Math.round(fp);
      }

      // Заряды рывка
      for (let i = 0; i < 2; i++) {
        const pip = this.els[`dash-pip-${i}`];
        if (pip) pip.classList.toggle('filled', i < player.dashCharges);
      }

      // Активное оружие, иконка, патроны / прочность
      const wType = weapon.getActiveWeaponType();
      if (this._lastIconKey !== wType) {
        this._lastIconKey = wType;
        if (this.els['weapon-icon']) this.els['weapon-icon'].innerHTML = WEAPON_ICONS[wType] || WEAPON_ICONS.smg;
        if (this.els['weapon-name']) {
          this.els['weapon-name'].textContent = wType === 'katana' ? 'КАТАНА' : (wType === 'bat' ? 'БИТА' : 'ПП-SMG');
        }
        if (this.els['weapon-widget']) {
          this.els['weapon-widget'].classList.toggle('katana', wType === 'katana');
          this.els['weapon-widget'].classList.toggle('bat', wType === 'bat');
        }
        if (this.els['btn-fire']) {
          this.els['btn-fire'].classList.toggle('melee-katana', wType === 'katana');
          this.els['btn-fire'].classList.toggle('melee-bat', wType === 'bat');
        }
        if (this.els['btn-fire-label']) {
          this.els['btn-fire-label'].textContent = wType === 'smg' ? 'ОГОНЬ' : 'УДАР';
        }
        if (this.els['btn-reload']) {
          this.els['btn-reload'].classList.toggle('hidden', wType !== 'smg');
        }
        if (this.els['btn-ads']) {
          this.els['btn-ads'].classList.toggle('hidden', wType !== 'smg');
        }
      }

      if (wType === 'smg') {
        if (this.els['ammo-val']) {
          this.els['ammo-val'].textContent = weapon.reloading ? '•••' : weapon.ammo;
          this.els['ammo-val'].classList.toggle('low', weapon.ammo <= 8 && !weapon.reloading);
        }
        if (this.els['ammo-sep']) this.els['ammo-sep'].textContent = '/';
        if (this.els['ammo-mag']) this.els['ammo-mag'].textContent = weapon.magSize;
        if (this.els['reload-bar']) {
          const pct = weapon.reloading ? (1 - weapon.reloadTimer / weapon.reloadTime) * 100 : 0;
          this.els['reload-bar'].style.width = `${Math.max(0, Math.min(100, pct))}%`;
          this.els['reload-bar'].style.background = '#00e5ff';
        }
      } else if (weapon.secondary) {
        const s = weapon.secondary;
        if (this.els['ammo-val']) {
          this.els['ammo-val'].textContent = s.durability;
          this.els['ammo-val'].classList.toggle('low', s.durability <= 3);
        }
        if (this.els['ammo-sep']) this.els['ammo-sep'].textContent = '×';
        if (this.els['ammo-mag']) this.els['ammo-mag'].textContent = s.maxDurability;
        if (this.els['reload-bar']) {
          this.els['reload-bar'].style.width = `${Math.max(0, (s.durability / s.maxDurability) * 100)}%`;
          this.els['reload-bar'].style.background = wType === 'katana' ? '#00e5ff' : '#ff6d00';
        }
      }

      // Кнопка смены оружия (показывается, когда во 2-м слоте есть Катана или Бита)
      if (this.els['btn-swap']) {
        const hasSec = !!weapon.secondary;
        this.els['btn-swap'].classList.toggle('hidden', !hasSec);
        if (hasSec && this.els['btn-swap-label']) {
          this.els['btn-swap-label'].textContent = wType === 'smg' ? weapon.secondary.nameRu : 'ПП';
        }
      }

      // Контекстная кнопка «ПОДОБРАТЬ» рядом с прицелом
      if (this.els['btn-pickup']) {
        const drop = loot && loot.nearbyDrop;
        this.els['btn-pickup'].classList.toggle('hidden', !drop);
        if (drop && this.els['btn-pickup-name']) {
          this.els['btn-pickup-name'].textContent = drop.spec.nameRu;
          this.els['btn-pickup'].classList.toggle('katana', drop.type === 'katana');
          this.els['btn-pickup'].classList.toggle('bat', drop.type === 'bat');
        }
      }

      // Фраги и очки
      if (this.els['kills-val']) this.els['kills-val'].textContent = bots.kills;
      if (this.els['score-val']) this.els['score-val'].textContent = bots.score;

      // Контекстные подписи кнопок движения
      if (this.els['btn-slide-label']) {
        this.els['btn-slide-label'].textContent = player.grounded ? 'ПОДКАТ' : 'РЫВОК';
      }
      if (this.els['btn-slide']) {
        this.els['btn-slide'].classList.toggle('air-mode', !player.grounded);
      }
      if (this.els['btn-jump-label']) {
        this.els['btn-jump-label'].textContent = player.wallRunning ? 'ОТСТЕН.' : (!player.grounded && player.jumpsLeft > 0 ? '2×' : 'ПРЫЖОК');
      }

      // Баннер трюков
      if (this.els['trick-banner']) {
        if (player.trickTimer > 0 && player.trickLabel) {
          this.els['trick-banner'].textContent = player.trickLabel;
          this.els['trick-banner'].classList.add('show');
        } else {
          this.els['trick-banner'].classList.remove('show');
        }
      }
      if (this.els['evade-pill']) {
        this.els['evade-pill'].classList.toggle('show', player.isEvasive());
      }

      // Speedlines / Bullet Time / Damage
      if (this.els['speedlines']) {
        const slOpacity = Math.max(0, (player.momentum - 0.18) * 0.95);
        this.els['speedlines'].style.opacity = slOpacity.toFixed(2);
      }
      if (this.els['bt-vignette']) {
        const btAlpha = Math.max(0, Math.min(1, (1 - timeMode.timeScale) / 0.65));
        this.els['bt-vignette'].style.opacity = btAlpha.toFixed(2);
      }
      if (this.els['dmg-vignette']) {
        this.els['dmg-vignette'].style.opacity = player.hitFlash.toFixed(2);
      }

      if (this.els['fps-val']) {
        this.els['fps-val'].textContent = `${fps} FPS`;
      }
    }
  };

  window.PulseGame.HUD = HUD;
})();
