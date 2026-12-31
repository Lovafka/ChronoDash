/**
 * Модуль экономики ChronoDash:
 * - Валюта Chrono-Credits (CR), стартовый баланс 150 CR
 * - Сохранение баланса, открытых и экипированных скинов в localStorage
 * - 3 кейса с разными шансами редкости и компенсацией 50% за дубликат
 * - Начисление CR в бою (убийства, хэдшоты, серии паркура, x2 в Хардкор-режиме)
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const STORAGE_KEY = 'chronodash_economy_v1';

  const RARITIES = {
    common:    { id: 'common',    nameRu: 'ОБЫЧНЫЙ',     color: '#3b82f6', bg: 'rgba(59,130,246,0.22)', glow: 'rgba(59,130,246,0.55)' },
    rare:      { id: 'rare',      nameRu: 'РЕДКИЙ',      color: '#a855f7', bg: 'rgba(168,85,247,0.22)', glow: 'rgba(168,85,247,0.60)' },
    epic:      { id: 'epic',      nameRu: 'ЭПИЧЕСКИЙ',   color: '#ff2e97', bg: 'rgba(255,46,151,0.22)', glow: 'rgba(255,46,151,0.65)' },
    legendary: { id: 'legendary', nameRu: 'ЛЕГЕНДАРНЫЙ', color: '#fbbf24', bg: 'rgba(251,191,36,0.24)', glow: 'rgba(251,191,36,0.78)' }
  };

  const HERO_SKINS = [
    {
      id: 'spectre',
      kind: 'hero',
      nameRu: 'Спектр',
      rarity: 'common',
      desc: 'Темно-графитовый костюм, карбоновая броня и неоново-голубой визор.',
      swatchA: '#222b38',
      swatchB: '#00e5ff'
    },
    {
      id: 'cobalt_phantom',
      kind: 'hero',
      nameRu: 'Кобальтовый Фантом',
      rarity: 'rare',
      desc: 'Гексагональная сапфирово-серая броня и фиолетово-синяя подсветка.',
      swatchA: '#1d365a',
      swatchB: '#a855f7'
    },
    {
      id: 'chrome_ghost',
      kind: 'hero',
      nameRu: 'Призрак Хрома',
      rarity: 'epic',
      desc: 'Бело-серебристая глянцевая броня, золотой визор и бирюзовые энерго-линии.',
      swatchA: '#e5ecf2',
      swatchB: '#18f0d8'
    },
    {
      id: 'toxic_raider',
      kind: 'hero',
      nameRu: 'Токсичный Рейдер',
      rarity: 'epic',
      desc: 'Темно-оливковый камуфляжный экзоскелет с кислотно-зелеными вставками.',
      swatchA: '#3b4a33',
      swatchB: '#8dff1a'
    },
    {
      id: 'blood_ronin',
      kind: 'hero',
      nameRu: 'Кровавый Ронин',
      rarity: 'legendary',
      desc: 'Черно-алый кибер-доспех с золотом, иероглифами и развевающимся шарфом.',
      swatchA: '#8b111c',
      swatchB: '#fbbf24'
    }
  ];

  const WEAPON_SKINS = [
    {
      id: 'tactical_black',
      kind: 'weapon',
      nameRu: 'Тактический Черный',
      rarity: 'common',
      desc: 'Матовый оружейный металл, шлифованная сталь и карбоновые накладки.',
      swatchA: '#252e3c',
      swatchB: '#6d829c'
    },
    {
      id: 'cyber_amethyst',
      kind: 'weapon',
      nameRu: 'Кибер-Аметист',
      rarity: 'rare',
      desc: 'Глубокий индиго-металл с фиолетовыми геометрическими насечками.',
      swatchA: '#321f5e',
      swatchB: '#c084fc'
    },
    {
      id: 'neon_cyber',
      kind: 'weapon',
      nameRu: 'Неоновый Киберпанк',
      rarity: 'epic',
      desc: 'Фиолетово-голубой градиент со светящимся голографическим контуром.',
      swatchA: '#4a1c8a',
      swatchB: '#00e5ff'
    },
    {
      id: 'gold_prestige',
      kind: 'weapon',
      nameRu: 'Золотой Престиж',
      rarity: 'legendary',
      desc: 'Полированное 24К золото с изысканной черной гравировкой.',
      swatchA: '#f5b82e',
      swatchB: '#1c1710'
    },
    {
      id: 'molten_lava',
      kind: 'weapon',
      nameRu: 'Расплавленная Лава',
      rarity: 'legendary',
      desc: 'Темный вулканический обсидиан с пульсирующими оранжевыми трещинами.',
      swatchA: '#1d1616',
      swatchB: '#ff5d00'
    }
  ];

  const ALL_ITEMS = [...HERO_SKINS, ...WEAPON_SKINS];

  const CASES = [
    {
      id: 'standard',
      nameRu: 'Стандартный Контейнер',
      price: 100,
      accent: '#3b82f6',
      accent2: '#a855f7',
      desc: 'Высокий шанс на обычные и редкие облики.',
      odds: { common: 48, rare: 34, epic: 14, legendary: 4 },
      preferredItems: null
    },
    {
      id: 'neon',
      nameRu: 'Неоновый Кейс',
      price: 250,
      accent: '#ff2e97',
      accent2: '#00e5ff',
      desc: 'Повышенный шанс на эпические скины серии Неон.',
      odds: { common: 14, rare: 28, epic: 46, legendary: 12 },
      preferredItems: ['chrome_ghost', 'toxic_raider', 'neon_cyber']
    },
    {
      id: 'ronin',
      nameRu: 'Элитный Сейф Ронина',
      price: 500,
      accent: '#fbbf24',
      accent2: '#ff1744',
      desc: 'Высокий шанс на легендарные артефакты Ронина.',
      odds: { common: 0, rare: 14, epic: 36, legendary: 50 },
      preferredItems: ['blood_ronin', 'gold_prestige', 'molten_lava']
    }
  ];

  const Economy = {
    RARITIES,
    HERO_SKINS,
    WEAPON_SKINS,
    ALL_ITEMS,
    CASES,

    credits: 150,
    ownedHeroes: ['spectre'],
    ownedWeapons: ['tactical_black'],
    equippedHero: 'spectre',
    equippedWeapon: 'tactical_black',

    // Статистика заработка за текущий матч
    matchCredits: 0,
    matchKillCr: 0,
    matchParkourCr: 0,
    parkourStreak: 0,
    parkourStreakTimer: 0,
    _listeners: [],

    init() {
      this._load();
    },

    onChange(fn) {
      if (typeof fn === 'function') this._listeners.push(fn);
    },

    _emit() {
      for (let i = 0; i < this._listeners.length; i++) {
        try { this._listeners[i](this); } catch (e) {}
      }
    },

    _load() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
          this.credits = 150;
          this.ownedHeroes = ['spectre'];
          this.ownedWeapons = ['tactical_black'];
          this.equippedHero = 'spectre';
          this.equippedWeapon = 'tactical_black';
          this._save();
          return;
        }
        const data = JSON.parse(raw);
        this.credits = typeof data.credits === 'number' && isFinite(data.credits) ? Math.max(0, Math.floor(data.credits)) : 150;
        this.ownedHeroes = Array.isArray(data.ownedHeroes) && data.ownedHeroes.length ? data.ownedHeroes : ['spectre'];
        this.ownedWeapons = Array.isArray(data.ownedWeapons) && data.ownedWeapons.length ? data.ownedWeapons : ['tactical_black'];
        if (!this.ownedHeroes.includes('spectre')) this.ownedHeroes.push('spectre');
        if (!this.ownedWeapons.includes('tactical_black')) this.ownedWeapons.push('tactical_black');
        this.equippedHero = this.ownedHeroes.includes(data.equippedHero) ? data.equippedHero : 'spectre';
        this.equippedWeapon = this.ownedWeapons.includes(data.equippedWeapon) ? data.equippedWeapon : 'tactical_black';
      } catch (e) {
        this.credits = 150;
      }
    },

    _save() {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          credits: this.credits,
          ownedHeroes: this.ownedHeroes,
          ownedWeapons: this.ownedWeapons,
          equippedHero: this.equippedHero,
          equippedWeapon: this.equippedWeapon
        }));
      } catch (e) {}
    },

    getItem(id) {
      return ALL_ITEMS.find((i) => i.id === id) || null;
    },

    getCase(id) {
      return CASES.find((c) => c.id === id) || CASES[0];
    },

    isOwned(item) {
      if (!item) return false;
      return item.kind === 'hero'
        ? this.ownedHeroes.includes(item.id)
        : this.ownedWeapons.includes(item.id);
    },

    equipItem(itemId) {
      const item = this.getItem(itemId);
      if (!item || !this.isOwned(item)) return false;
      if (item.kind === 'hero') {
        this.equippedHero = item.id;
      } else {
        this.equippedWeapon = item.id;
      }
      this._save();
      this._emit();

      // Мгновенно обновляем 3D-героя и оружие в игре
      const G = window.PulseGame;
      if (G.Player && G.Player.applyCurrentSkins) {
        G.Player.applyCurrentSkins();
      }
      return true;
    },

    addCredits(amount, save = true) {
      const delta = Math.max(0, Math.round(amount));
      if (delta <= 0) return 0;
      this.credits += delta;
      if (save) this._save();
      this._emit();
      return delta;
    },

    // ===== Награды во время матча =====
    startMatch() {
      this.matchCredits = 0;
      this.matchKillCr = 0;
      this.matchParkourCr = 0;
      this.parkourStreak = 0;
      this.parkourStreakTimer = 0;
    },

    updateMatch(rawDt) {
      if (this.parkourStreakTimer > 0) {
        this.parkourStreakTimer -= rawDt;
        if (this.parkourStreakTimer <= 0) {
          this.parkourStreak = 0;
        }
      }
    },

    _hardcoreMult() {
      const tm = window.PulseGame.TimeMode;
      return tm && tm.mode === tm.MODES.HARDCORE ? 2 : 1;
    },

    rewardKill(isHeadshot, isMelee) {
      const mult = this._hardcoreMult();
      const base = (isMelee ? 14 : 10) + (isHeadshot ? 5 : 0);
      const earned = base * mult;
      this.matchKillCr += earned;
      this.matchCredits += earned;
      this.addCredits(earned, true);
      if (window.PulseGame.AudioSys && window.PulseGame.AudioSys.playCreditEarn) {
        window.PulseGame.AudioSys.playCreditEarn();
      }
      return earned;
    },

    rewardParkourTrick() {
      const mult = this._hardcoreMult();
      this.parkourStreak = Math.min(5, this.parkourStreak + 1);
      this.parkourStreakTimer = 4.2;
      const earned = (2 + Math.min(3, this.parkourStreak - 1)) * mult;
      this.matchParkourCr += earned;
      this.matchCredits += earned;
      this.addCredits(earned, false);
      return earned;
    },

    finishMatch() {
      // Финальный бонус за участие + сохраняем накопленные за паркур CR
      const bonus = 10 * this._hardcoreMult();
      this.matchCredits += bonus;
      this.credits += bonus;
      this._save();
      this._emit();
      return {
        total: this.matchCredits,
        kills: this.matchKillCr,
        parkour: this.matchParkourCr,
        bonus,
        mult: this._hardcoreMult()
      };
    },

    // ===== Логика рулетки и кейсов =====
    rollItemFromCase(caseObj) {
      const r = Math.random() * 100;
      let acc = 0;
      let rarity = 'common';
      const order = ['legendary', 'epic', 'rare', 'common'];
      for (let i = 0; i < order.length; i++) {
        const key = order[i];
        acc += caseObj.odds[key] || 0;
        if (r <= acc) {
          rarity = key;
          break;
        }
      }
      let pool = ALL_ITEMS.filter((it) => it.rarity === rarity);
      if (!pool.length) pool = ALL_ITEMS;

      // В премиальных кейсах отдаём предпочтение указанным тематическим предметам
      if (caseObj.preferredItems && caseObj.preferredItems.length) {
        const pref = pool.filter((it) => caseObj.preferredItems.includes(it.id));
        if (pref.length && Math.random() < 0.78) {
          pool = pref;
        }
      }
      return pool[Math.floor(Math.random() * pool.length)];
    },

    openCase(caseId) {
      const caseObj = this.getCase(caseId);
      if (!caseObj || this.credits < caseObj.price) {
        return { ok: false, reason: 'insufficient_credits' };
      }

      // Списываем цену кейса
      this.credits -= caseObj.price;

      const winner = this.rollItemFromCase(caseObj);
      const isDuplicate = this.isOwned(winner);
      let refund = 0;

      if (isDuplicate) {
        refund = Math.round(caseObj.price * 0.5);
        this.credits += refund;
      } else {
        if (winner.kind === 'hero') this.ownedHeroes.push(winner.id);
        else this.ownedWeapons.push(winner.id);
      }

      this._save();
      this._emit();

      // Генерируем ленту из 42 карточек, победитель на позиции 34
      const strip = [];
      const winIndex = 34;
      for (let i = 0; i < 42; i++) {
        if (i === winIndex) strip.push(winner);
        else strip.push(this.rollItemFromCase(caseObj));
      }

      return {
        ok: true,
        caseObj,
        winner,
        isDuplicate,
        refund,
        strip,
        winIndex
      };
    }
  };

  window.PulseGame.Economy = Economy;
})();
