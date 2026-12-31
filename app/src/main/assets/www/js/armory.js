/**
 * Модуль «АРСЕНАЛ / СКИНЫ / КЕЙСЫ»:
 * - Интерактивное живое 3D-превью героя и оружия на той же WebGL-канве (вращение пальцем 360°!)
 * - Вкладки: Персонаж / Оружие (ПП, Катана, Бита) / Кейсы
 * - Горизонтальная рулетка открытия кейсов с плавным торможением, щелчками Web Audio API
 *   (высокий золотой звон мимо легендарной карточки!) и финальным экраном награды
 */
(function () {
  window.PulseGame = window.PulseGame || {};

  const Armory = {
    active: false,
    tab: 'hero', // 'hero' | 'weapon' | 'cases'
    previewWeaponType: 'smg',
    previewHeroSkinId: null,
    previewWeaponSkinId: null,

    scene: null,
    camera: null,
    heroRig: null,
    heroWeaponHolder: null,
    heroSMG: null,
    heroKatana: null,
    heroBat: null,
    weaponShowcaseGroup: null,
    showcaseSMG: null,
    showcaseKatana: null,
    showcaseBat: null,
    pedestalRing: null,
    pedestalLight: null,

    yaw: 0.35,
    autoSpin: true,
    _dragging: false,
    _lastX: 0,
    _idleTime: 0,

    // Состояние рулетки
    spinning: false,
    _spinData: null,
    _spinStart: 0,
    _spinDur: 4600,
    _lastTickIdx: -1,
    _cardW: 112,
    _cardGap: 8,

    init() {
      const G = window.PulseGame;
      const Models = G.Models;
      const T = G.Textures;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b1322);
      this.scene.fog = new THREE.FogExp2(0x0b1322, 0.045);

      this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 60);
      this.camera.position.set(0, 1.35, 3.85);
      this.camera.lookAt(0, 0.98, 0);

      // Премиальный трехточечный свет витрины
      this.scene.add(new THREE.HemisphereLight(0xaad8ff, 0x151828, 0.95));
      const key = new THREE.DirectionalLight(0xffffff, 1.35);
      key.position.set(2.8, 4.2, 3.2);
      this.scene.add(key);
      const rim = new THREE.DirectionalLight(0x00e5ff, 0.95);
      rim.position.set(-3.2, 2.4, -2.5);
      this.scene.add(rim);
      this.pedestalLight = new THREE.PointLight(0x00e5ff, 1.6, 8);
      this.pedestalLight.position.set(0, 0.45, 0.8);
      this.scene.add(this.pedestalLight);

      // Процедурный подиум
      const floorTex = T.get('deckRooftop');
      const pedMat = new THREE.MeshStandardMaterial({
        map: floorTex ? floorTex.map : null,
        bumpMap: floorTex ? floorTex.bumpMap : null,
        bumpScale: 0.03,
        roughness: 0.35,
        metalness: 0.42
      });
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.34, 0.18, 32), pedMat);
      ped.position.y = -0.09;
      this.scene.add(ped);

      this.pedestalRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.028, 8, 48),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff })
      );
      this.pedestalRing.rotation.x = Math.PI / 2;
      this.pedestalRing.position.y = 0.015;
      this.scene.add(this.pedestalRing);

      // Герой для витрины
      this.heroRig = Models.buildCharacterRig('hero');
      this.heroRig.root.position.set(0, 0, 0);
      this.heroRig.root.rotation.y = Math.PI; // лицом к камере (+Z)
      this.scene.add(this.heroRig.root);

      // Боевая стойка рук героя в витрине
      this.heroSMG = Models.buildSMG(false, false);
      this.heroSMG.group.position.set(0, -0.02, 0.04);
      this.heroSMG.group.rotation.set(-Math.PI / 2, 0, 0);
      this.heroRig.rightArm.hand.add(this.heroSMG.group);

      this.heroKatana = Models.buildKatana(0.95);
      this.heroKatana.position.set(0, -0.02, 0);
      this.heroKatana.rotation.set(-Math.PI / 2 + 0.14, 0, 0);
      this.heroKatana.visible = false;
      this.heroRig.rightArm.hand.add(this.heroKatana);

      this.heroBat = Models.buildBat(0.96, false);
      this.heroBat.position.set(0, -0.02, 0);
      this.heroBat.rotation.set(-Math.PI / 2 + 0.18, 0, 0);
      this.heroBat.visible = false;
      this.heroRig.rightArm.hand.add(this.heroBat);

      // Крупная витрина оружия (для вкладки «Оружие»)
      this.weaponShowcaseGroup = new THREE.Group();
      this.weaponShowcaseGroup.position.set(0, 1.05, 0);
      this.weaponShowcaseGroup.visible = false;
      this.scene.add(this.weaponShowcaseGroup);

      this.showcaseSMG = Models.buildSMG(false, false).group;
      this.showcaseSMG.scale.setScalar(2.0);
      this.showcaseSMG.position.set(0, 0, 0.45);
      this.showcaseSMG.rotation.set(0, Math.PI / 2, 0);
      this.weaponShowcaseGroup.add(this.showcaseSMG);

      this.showcaseKatana = Models.buildKatana(1.25);
      this.showcaseKatana.rotation.set(0.18, Math.PI / 2, 0.25);
      this.showcaseKatana.position.set(0, -0.1, 0.55);
      this.showcaseKatana.visible = false;
      this.weaponShowcaseGroup.add(this.showcaseKatana);

      this.showcaseBat = Models.buildBat(1.22, true);
      this.showcaseBat.rotation.set(0.18, Math.PI / 2, 0.22);
      this.showcaseBat.position.set(0, -0.12, 0.65);
      this.showcaseBat.visible = false;
      this.weaponShowcaseGroup.add(this.showcaseBat);

      this._bindUI();
      this._syncFromEconomy();

      G.Economy.onChange(() => {
        this.updateCreditsUI();
        if (this.active) this._renderCurrentTab();
      });
    },

    _bindUI() {
      const overlay = document.getElementById('armory-overlay');
      if (!overlay) return;

      const btnOpen = document.getElementById('btn-open-armory');
      if (btnOpen) btnOpen.addEventListener('click', () => this.open('hero'));

      const btnClose = document.getElementById('btn-close-armory');
      if (btnClose) btnClose.addEventListener('click', () => this.close());

      // Вкладки Арсенала
      document.querySelectorAll('.armory-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setTab(btn.dataset.tab);
        });
      });

      // Выбор типа оружия в предпросмотре (ПП / Катана / Бита)
      document.querySelectorAll('.wpn-preview-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.previewWeaponType = btn.dataset.wpn || 'smg';
          document.querySelectorAll('.wpn-preview-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.wpn === this.previewWeaponType);
          });
          this._syncShowcaseVisibility();
        });
      });

      // Вращение 3D-модели пальцем/мышью
      const viewport = document.getElementById('armory-viewport');
      if (viewport) {
        const startDrag = (clientX) => {
          this._dragging = true;
          this.autoSpin = false;
          this._lastX = clientX;
        };
        const moveDrag = (clientX) => {
          if (!this._dragging) return;
          const dx = clientX - this._lastX;
          this._lastX = clientX;
          this.yaw += dx * 0.014;
        };
        const endDrag = () => { this._dragging = false; };

        viewport.addEventListener('touchstart', (e) => {
          if (e.touches.length === 1) startDrag(e.touches[0].clientX);
        }, { passive: true });
        viewport.addEventListener('touchmove', (e) => {
          if (this._dragging && e.touches.length === 1) {
            e.preventDefault();
            moveDrag(e.touches[0].clientX);
          }
        }, { passive: false });
        viewport.addEventListener('touchend', endDrag);
        viewport.addEventListener('touchcancel', endDrag);

        viewport.addEventListener('mousedown', (e) => startDrag(e.clientX));
        window.addEventListener('mousemove', (e) => moveDrag(e.clientX));
        window.addEventListener('mouseup', endDrag);
      }

      // Закрытие окна награды и кнопка «ЭКИПИРОВАТЬ СРАЗУ»
      const btnEquipNow = document.getElementById('btn-reward-equip');
      if (btnEquipNow) {
        btnEquipNow.addEventListener('click', () => {
          if (!this._spinData || !this._spinData.winner) return;
          window.PulseGame.Economy.equipItem(this._spinData.winner.id);
          this._hideRoulette();
          this.setTab(this._spinData.winner.kind === 'hero' ? 'hero' : 'weapon');
        });
      }
      const btnRewardClose = document.getElementById('btn-reward-close');
      if (btnRewardClose) {
        btnRewardClose.addEventListener('click', () => this._hideRoulette());
      }
    },

    _syncFromEconomy() {
      const eco = window.PulseGame.Economy;
      this.previewHeroSkinId = eco.equippedHero;
      this.previewWeaponSkinId = eco.equippedWeapon;
      this._applyPreviewSkins();
      this.updateCreditsUI();
    },

    _applyPreviewSkins() {
      const Models = window.PulseGame.Models;
      const eco = window.PulseGame.Economy;
      const heroId = this.previewHeroSkinId || eco.equippedHero;
      const wpnId = this.previewWeaponSkinId || eco.equippedWeapon;

      Models.applyHeroSkin(this.heroRig, heroId);
      Models.applyWeaponSkin(this.heroSMG, wpnId);
      Models.applyWeaponSkin(this.heroKatana, wpnId);
      Models.applyWeaponSkin(this.heroBat, wpnId);
      Models.applyWeaponSkin(this.showcaseSMG, wpnId);
      Models.applyWeaponSkin(this.showcaseKatana, wpnId);
      Models.applyWeaponSkin(this.showcaseBat, wpnId);

      // Подсветка подиума цветом редкости предпросматриваемого скина
      const activeItem = this.tab === 'weapon' ? eco.getItem(wpnId) : eco.getItem(heroId);
      const rInfo = activeItem ? eco.RARITIES[activeItem.rarity] : eco.RARITIES.common;
      if (this.pedestalRing) this.pedestalRing.material.color.set(rInfo.color);
      if (this.pedestalLight) this.pedestalLight.color.set(rInfo.color);
    },

    _syncShowcaseVisibility() {
      const isWeapon = this.tab === 'weapon';
      this.heroRig.root.visible = !isWeapon;
      this.weaponShowcaseGroup.visible = isWeapon;

      this.showcaseSMG.visible = isWeapon && this.previewWeaponType === 'smg';
      this.showcaseKatana.visible = isWeapon && this.previewWeaponType === 'katana';
      this.showcaseBat.visible = isWeapon && this.previewWeaponType === 'bat';

      const wpnPicker = document.getElementById('wpn-type-picker');
      if (wpnPicker) wpnPicker.classList.toggle('hidden', !isWeapon);

      if (isWeapon) {
        this.camera.position.set(0, 1.15, 2.75);
        this.camera.lookAt(0, 1.02, 0);
      } else {
        this.camera.position.set(0, 1.28, 3.65);
        this.camera.lookAt(0, 0.96, 0);
      }
      this._applyPreviewSkins();
    },

    open(startTab = 'hero') {
      const G = window.PulseGame;
      G.AudioSys.init();
      this.active = true;
      this.autoSpin = true;
      this.yaw = 0.25;
      this._syncFromEconomy();
      document.getElementById('menu-overlay').classList.add('hidden');
      document.getElementById('armory-overlay').classList.remove('hidden');
      this.setTab(startTab);
    },

    close() {
      if (this.spinning) return;
      this.active = false;
      document.getElementById('armory-overlay').classList.add('hidden');
      document.getElementById('menu-overlay').classList.remove('hidden');
      this.updateCreditsUI();
    },

    setTab(tab) {
      this.tab = tab || 'hero';
      document.querySelectorAll('.armory-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === this.tab);
      });
      this._syncShowcaseVisibility();
      this._renderCurrentTab();
    },

    updateCreditsUI() {
      const eco = window.PulseGame.Economy;
      if (!eco) return;
      document.querySelectorAll('.credits-val').forEach((el) => {
        el.textContent = `${eco.credits} CR`;
      });
    },

    _renderCurrentTab() {
      const listEl = document.getElementById('armory-items-list');
      const casesEl = document.getElementById('armory-cases-list');
      const eco = window.PulseGame.Economy;
      if (!listEl || !casesEl) return;

      const isCases = this.tab === 'cases';
      listEl.classList.toggle('hidden', isCases);
      casesEl.classList.toggle('hidden', !isCases);

      if (isCases) {
        casesEl.innerHTML = '';
        eco.CASES.forEach((cs) => {
          const canAfford = eco.credits >= cs.price;
          const card = document.createElement('div');
          card.className = 'case-card';
          card.style.setProperty('--c-a', cs.accent);
          card.style.setProperty('--c-b', cs.accent2);
          card.innerHTML = `
            <div class="case-glow-bar"></div>
            <div class="case-info">
              <strong>${cs.nameRu}</strong>
              <div class="case-desc">${cs.desc}</div>
              <div class="case-odds">
                ${cs.odds.common ? `<span class="odd-pill common">Обычн. ${cs.odds.common}%</span>` : ''}
                ${cs.odds.rare ? `<span class="odd-pill rare">Редк. ${cs.odds.rare}%</span>` : ''}
                ${cs.odds.epic ? `<span class="odd-pill epic">Эпик ${cs.odds.epic}%</span>` : ''}
                ${cs.odds.legendary ? `<span class="odd-pill legendary">Лег. ${cs.odds.legendary}%</span>` : ''}
              </div>
            </div>
            <button class="case-open-btn ${canAfford ? '' : 'disabled'}" data-case="${cs.id}" ${canAfford ? '' : 'disabled'}>
              <span class="open-lbl">ОТКРЫТЬ</span>
              <span class="open-price">— ${cs.price} CR</span>
            </button>
          `;
          const btn = card.querySelector('.case-open-btn');
          if (canAfford) {
            btn.addEventListener('click', () => this.startCaseOpen(cs.id));
          }
          casesEl.appendChild(card);
        });
        return;
      }

      const items = this.tab === 'weapon' ? eco.WEAPON_SKINS : eco.HERO_SKINS;
      const equippedId = this.tab === 'weapon' ? eco.equippedWeapon : eco.equippedHero;
      const previewId = this.tab === 'weapon' ? this.previewWeaponSkinId : this.previewHeroSkinId;

      listEl.innerHTML = '';
      items.forEach((item) => {
        const owned = eco.isOwned(item);
        const equipped = item.id === equippedId;
        const selected = item.id === previewId;
        const r = eco.RARITIES[item.rarity];

        const card = document.createElement('div');
        card.className = `skin-card rarity-${item.rarity}${selected ? ' selected' : ''}${owned ? '' : ' locked'}`;
        card.style.setProperty('--r-col', r.color);
        card.style.setProperty('--r-glow', r.glow);
        card.innerHTML = `
          <div class="skin-swatch" style="background: linear-gradient(135deg, ${item.swatchA}, ${item.swatchB});"></div>
          <div class="skin-meta">
            <span class="skin-rarity" style="color:${r.color}">${r.nameRu}</span>
            <strong>${item.nameRu}</strong>
            <small>${item.desc}</small>
          </div>
          <div class="skin-status ${equipped ? 'eq' : (owned ? 'ow' : 'lk')}">
            ${equipped ? 'НАДЕТО' : (owned ? 'ВЫБРАТЬ' : 'В КЕЙСАХ')}
          </div>
        `;
        card.addEventListener('click', () => {
          if (this.tab === 'weapon') this.previewWeaponSkinId = item.id;
          else this.previewHeroSkinId = item.id;
          if (owned) {
            eco.equipItem(item.id);
          } else {
            this._applyPreviewSkins();
            this._renderCurrentTab();
          }
        });
        listEl.appendChild(card);
      });
    },

    // ===== РУЛЕТКА ОТКРЫТИЯ КЕЙСОВ =====
    startCaseOpen(caseId) {
      if (this.spinning) return;
      const G = window.PulseGame;
      const res = G.Economy.openCase(caseId);
      if (!res.ok) return;

      this._spinData = res;
      this.spinning = true;
      this._spinStart = performance.now();
      this._lastTickIdx = -1;

      const modal = document.getElementById('roulette-modal');
      const track = document.getElementById('roulette-track');
      const reveal = document.getElementById('roulette-reveal');
      const spinWrap = document.getElementById('roulette-spinner-wrap');
      if (!modal || !track || !reveal || !spinWrap) return;

      reveal.classList.add('hidden');
      spinWrap.classList.remove('hidden');
      modal.classList.remove('hidden');

      track.innerHTML = '';
      res.strip.forEach((item) => {
        const r = G.Economy.RARITIES[item.rarity];
        const el = document.createElement('div');
        el.className = `r-card rarity-${item.rarity}`;
        el.style.setProperty('--r-col', r.color);
        el.style.setProperty('--r-bg', r.bg);
        el.innerHTML = `
          <div class="r-swatch" style="background: linear-gradient(135deg, ${item.swatchA}, ${item.swatchB});"></div>
          <span class="r-name">${item.nameRu}</span>
          <small class="r-rar" style="color:${r.color}">${r.nameRu}</small>
        `;
        track.appendChild(el);
      });

      track.style.transform = 'translateX(0px)';
    },

    _finishSpin() {
      this.spinning = false;
      const res = this._spinData;
      if (!res) return;
      const G = window.PulseGame;
      const r = G.Economy.RARITIES[res.winner.rarity];

      G.AudioSys.playCaseOpen(res.winner.rarity);

      const spinWrap = document.getElementById('roulette-spinner-wrap');
      const reveal = document.getElementById('roulette-reveal');
      const flash = document.getElementById('reward-flash');
      if (spinWrap) spinWrap.classList.add('hidden');
      if (reveal) {
        reveal.classList.remove('hidden');
        reveal.style.setProperty('--r-col', r.color);
        reveal.style.setProperty('--r-glow', r.glow);
      }
      if (flash) {
        flash.style.background = `radial-gradient(circle, ${r.glow} 0%, transparent 72%)`;
        flash.classList.remove('burst');
        void flash.offsetWidth;
        flash.classList.add('burst');
      }

      document.getElementById('reward-rarity').textContent = r.nameRu;
      document.getElementById('reward-rarity').style.color = r.color;
      document.getElementById('reward-name').textContent = res.winner.nameRu;
      document.getElementById('reward-kind').textContent = res.winner.kind === 'hero' ? 'СКИН ПЕРСОНАЖА' : 'СКИН ОРУЖИЯ';
      document.getElementById('reward-swatch').style.background = `linear-gradient(135deg, ${res.winner.swatchA}, ${res.winner.swatchB})`;

      const dupBadge = document.getElementById('reward-dup-badge');
      const eqBtn = document.getElementById('btn-reward-equip');
      if (res.isDuplicate) {
        dupBadge.textContent = `ДУБЛИКАТ +${res.refund} CR`;
        dupBadge.classList.remove('hidden');
        eqBtn.classList.add('hidden');
      } else {
        dupBadge.classList.add('hidden');
        eqBtn.classList.remove('hidden');
      }

      this.updateCreditsUI();
      this._renderCurrentTab();
    },

    _hideRoulette() {
      const modal = document.getElementById('roulette-modal');
      if (modal) modal.classList.add('hidden');
    },

    onResize(w, h) {
      if (this.camera) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    },

    updateAndRender(renderer, rawDt, totalRawTime) {
      this._idleTime += rawDt;

      if (this.autoSpin && !this._dragging) {
        this.yaw += rawDt * 0.42;
      }

      // Живое дыхание и развевающийся шарф в витрине!
      if (this.heroRig && this.heroRig.root.visible) {
        this.heroRig.root.rotation.y = Math.PI + this.yaw;
        const br = Math.sin(this._idleTime * 2.1);
        this.heroRig.pelvis.position.y = 0.96 + br * 0.015;
        this.heroRig.spine.rotation.x = -0.04 + br * 0.018;
        this.heroRig.rightArm.shoulder.rotation.x = Math.PI / 2 - 0.14;
        this.heroRig.rightArm.shoulder.rotation.y = -0.10;
        this.heroRig.rightArm.elbow.rotation.x = 0.14;
        this.heroRig.leftArm.shoulder.rotation.x = 1.02;
        this.heroRig.leftArm.shoulder.rotation.y = -0.44;
        this.heroRig.leftArm.shoulder.rotation.z = 0.26;
        this.heroRig.leftArm.elbow.rotation.x = 0.46;

        if (this.heroRig.scarfSegments && this.heroRig.activeSkinId === 'blood_ronin') {
          this.heroRig.scarfSegments.forEach((seg, i) => {
            seg.rotation.x = 0.26 + Math.sin(totalRawTime * 3.4 - i * 0.9) * (0.14 + i * 0.03);
            seg.rotation.z = Math.cos(totalRawTime * 2.2 - i * 0.7) * 0.08;
          });
        }
      }

      if (this.weaponShowcaseGroup && this.weaponShowcaseGroup.visible) {
        this.weaponShowcaseGroup.rotation.y = this.yaw;
        this.weaponShowcaseGroup.position.y = 1.04 + Math.sin(totalRawTime * 2.0) * 0.04;
      }

      // Обновление анимации рулетки
      if (this.spinning && this._spinData) {
        const track = document.getElementById('roulette-track');
        const wrap = document.getElementById('roulette-spinner-wrap');
        if (track && wrap) {
          const elapsed = performance.now() - this._spinStart;
          const p = Math.min(1, elapsed / this._spinDur);
          // Плавное кинематографичное замедление (ease-out quart)
          const eased = 1 - Math.pow(1 - p, 4);
          const step = this._cardW + this._cardGap;
          const centerOffset = wrap.clientWidth / 2 - this._cardW / 2;
          const targetX = this._spinData.winIndex * step - centerOffset;
          const curX = targetX * eased;
          track.style.transform = `translateX(${-curX}px)`;

          const centerIdx = Math.floor((curX + wrap.clientWidth / 2) / step);
          if (centerIdx !== this._lastTickIdx && centerIdx >= 0 && centerIdx < this._spinData.strip.length) {
            this._lastTickIdx = centerIdx;
            const passed = this._spinData.strip[centerIdx];
            window.PulseGame.AudioSys.playRouletteTick(passed && passed.rarity === 'legendary');
          }

          if (p >= 1) {
            this._finishSpin();
          }
        }
      }

      const vp = document.getElementById('armory-viewport');
      const fullW = window.innerWidth;
      const fullH = window.innerHeight;
      if (vp && vp.clientWidth > 10 && vp.clientHeight > 10) {
        const rect = vp.getBoundingClientRect();
        const vx = Math.max(0, Math.round(rect.left));
        const vy = Math.max(0, Math.round(fullH - rect.bottom));
        const vw = Math.round(rect.width);
        const vh = Math.round(rect.height);
        this.camera.aspect = vw / vh;
        this.camera.updateProjectionMatrix();
        renderer.setScissorTest(true);
        renderer.setViewport(0, 0, fullW, fullH);
        renderer.setScissor(0, 0, fullW, fullH);
        renderer.setClearColor(0x070d18, 1);
        renderer.clear();
        renderer.setViewport(vx, vy, vw, vh);
        renderer.setScissor(vx, vy, vw, vh);
        renderer.render(this.scene, this.camera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, fullW, fullH);
      } else {
        renderer.render(this.scene, this.camera);
      }
    }
  };

  window.PulseGame.Armory = Armory;
})();
