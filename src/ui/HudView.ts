export class HudView {
  private readonly hudContainer: HTMLDivElement;
  private readonly districtBadge: HTMLSpanElement;
  private readonly wantedPanel: HTMLDivElement;
  private readonly wantedStars: HTMLSpanElement[];
  private readonly wantedStatusEl: HTMLDivElement;
  private readonly apbBadgeEl: HTMLDivElement;
  private readonly bustedWrap: HTMLDivElement;
  private readonly bustedFill: HTMLDivElement;
  private readonly healthFill: HTMLDivElement;
  private readonly healthText: HTMLSpanElement;
  private readonly moneyText: HTMLDivElement;
  private readonly speedoCard: HTMLDivElement;
  private readonly speedValueEl: HTMLSpanElement;
  private readonly vehicleNameEl: HTMLDivElement;
  private readonly vehicleDamageFill: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;
  private readonly controlsHintEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly pauseOverlay: HTMLDivElement;
  private readonly pauseSubtitle: HTMLParagraphElement;
  private readonly resumeBtn: HTMLButtonElement;
  private toastTimer = 0;

  constructor(
    parent: HTMLElement,
    onResume: () => void,
  ) {
    this.hudContainer = document.createElement('div');
    this.hudContainer.className = 'nh-hud';
    this.hudContainer.innerHTML = `
      <div class="nh-top-left">
        <div class="nh-brand-row">
          <span class="nh-brand">NEON HARBOUR</span>
          <span class="nh-district-badge" id="nh-district">Downtown</span>
        </div>
        <div class="nh-stat-card">
          <div class="nh-health-row">
            <span class="nh-label">HEALTH</span>
            <span class="nh-health-val" id="nh-health-val">100 / 100</span>
          </div>
          <div class="nh-health-track">
            <div class="nh-health-fill" id="nh-health-fill"></div>
          </div>
          <div class="nh-money" id="nh-money">$250</div>
        </div>
      </div>

      <div class="nh-top-right-wanted" id="nh-wanted-panel">
        <div class="nh-wanted-stars">
          <span class="nh-star" data-idx="1">★</span>
          <span class="nh-star" data-idx="2">★</span>
          <span class="nh-star" data-idx="3">★</span>
        </div>
        <div class="nh-wanted-status" id="nh-wanted-status">WANTED</div>
        <div class="nh-apb-badge" id="nh-apb-badge"></div>
      </div>

      <div class="nh-busted-wrap" id="nh-busted-wrap">
        <div class="nh-busted-label">BUSTED — STAY MOVING!</div>
        <div class="nh-busted-track"><div class="nh-busted-fill" id="nh-busted-fill"></div></div>
      </div>

      <div class="nh-reticle" aria-hidden="true"></div>
      <div class="nh-toast" id="nh-toast"></div>
      <div class="nh-interact-prompt" id="nh-prompt"></div>

      <div class="nh-speedo-card" id="nh-speedo-card">
        <div class="nh-speed-readout">
          <span class="nh-speed-num" id="nh-speed-num">0</span>
          <span class="nh-speed-unit">KM/H</span>
        </div>
        <div class="nh-vehicle-name" id="nh-vehicle-name">Vehicle</div>
        <div class="nh-veh-dmg-track">
          <div class="nh-veh-dmg-fill" id="nh-veh-dmg-fill"></div>
        </div>
      </div>

      <div class="nh-controls-hint" id="nh-controls-hint"></div>

      <div class="nh-pause-overlay" id="nh-pause-overlay">
        <div class="nh-pause-card">
          <h2>GAME PAUSED</h2>
          <p id="nh-pause-subtitle">Click Resume to explore Neon Harbour.</p>
          <button class="nh-btn-primary" id="nh-resume-btn" type="button">Resume</button>
        </div>
      </div>
    `;

    parent.appendChild(this.hudContainer);

    this.districtBadge = this.hudContainer.querySelector('#nh-district')!;
    this.wantedPanel = this.hudContainer.querySelector('#nh-wanted-panel')!;
    this.wantedStars = Array.from(this.hudContainer.querySelectorAll('.nh-star'));
    this.wantedStatusEl = this.hudContainer.querySelector('#nh-wanted-status')!;
    this.apbBadgeEl = this.hudContainer.querySelector('#nh-apb-badge')!;
    this.bustedWrap = this.hudContainer.querySelector('#nh-busted-wrap')!;
    this.bustedFill = this.hudContainer.querySelector('#nh-busted-fill')!;
    this.healthFill = this.hudContainer.querySelector('#nh-health-fill')!;
    this.healthText = this.hudContainer.querySelector('#nh-health-val')!;
    this.moneyText = this.hudContainer.querySelector('#nh-money')!;
    this.speedoCard = this.hudContainer.querySelector('#nh-speedo-card')!;
    this.speedValueEl = this.hudContainer.querySelector('#nh-speed-num')!;
    this.vehicleNameEl = this.hudContainer.querySelector('#nh-vehicle-name')!;
    this.vehicleDamageFill = this.hudContainer.querySelector('#nh-veh-dmg-fill')!;
    this.promptEl = this.hudContainer.querySelector('#nh-prompt')!;
    this.controlsHintEl = this.hudContainer.querySelector('#nh-controls-hint')!;
    this.toastEl = this.hudContainer.querySelector('#nh-toast')!;
    this.pauseOverlay = this.hudContainer.querySelector('#nh-pause-overlay')!;
    this.pauseSubtitle = this.hudContainer.querySelector('#nh-pause-subtitle')!;
    this.resumeBtn = this.hudContainer.querySelector('#nh-resume-btn')!;

    this.resumeBtn.addEventListener('click', onResume);
    this.setDrivingMode(false);
  }

  setDistrict(label: string): void {
    this.districtBadge.textContent = label;
  }

  updateWanted(opts: {
    level: number;
    inSight: boolean;
    disguised: boolean;
    reporting: boolean;
    bustedProgress: number;
    knownVehicleLabel: string | null;
    knownClothingColor: string | null;
  }): void {
    const visible = opts.level > 0 || opts.reporting;
    this.wantedPanel.classList.toggle('visible', visible);
    this.wantedPanel.classList.toggle('evading', opts.level > 0 && !opts.inSight);

    for (let i = 0; i < this.wantedStars.length; i++) {
      this.wantedStars[i].classList.toggle('active', i < opts.level);
    }

    if (opts.level === 0 && opts.reporting) {
      this.wantedStatusEl.textContent = 'WITNESS REPORTING...';
      this.apbBadgeEl.textContent = '';
    } else if (opts.disguised) {
      this.wantedStatusEl.textContent = 'DISGUISED · EVADING 2.6×';
      this.apbBadgeEl.textContent = `APB outdated (${opts.knownVehicleLabel ?? 'On foot'})`;
    } else if (!opts.inSight) {
      this.wantedStatusEl.textContent = 'OUT OF SIGHT · EVADING';
      this.apbBadgeEl.textContent = opts.knownVehicleLabel
        ? `APB: ${opts.knownVehicleLabel}`
        : `APB: Clothing ${opts.knownClothingColor ?? ''}`;
    } else {
      this.wantedStatusEl.textContent = `POLICE PURSUIT · LVL ${opts.level}`;
      this.apbBadgeEl.textContent = opts.knownVehicleLabel
        ? `APB: ${opts.knownVehicleLabel}`
        : `APB: Clothing ${opts.knownClothingColor ?? ''}`;
    }

    const showBust = opts.bustedProgress > 0.02;
    this.bustedWrap.classList.toggle('visible', showBust);
    this.bustedFill.style.width = `${Math.min(100, opts.bustedProgress * 100)}%`;
  }

  setDrivingMode(inVehicle: boolean): void {
    this.speedoCard.classList.toggle('visible', inVehicle);
    this.controlsHintEl.innerHTML = inVehicle
      ? `<span><b>W/S</b> Drive/Reverse</span><span><b>A/D</b> Steer</span><span><b>Space</b> Handbrake</span><span><b>R</b> Reset Flip</span><span><b>E</b> Exit</span><span><b>F3</b> Debug</span>`
      : `<span><b>WASD</b> Move</span><span><b>Shift</b> Sprint</span><span><b>Space</b> Jump</span><span><b>E</b> Enter Car</span><span><b>Mouse</b> Camera</span><span><b>F3</b> Debug</span>`;
  }

  updateSpeedometer(speedKmh: number, vehicleLabel: string, healthRatio: number): void {
    this.speedValueEl.textContent = String(Math.round(Math.abs(speedKmh)));
    this.vehicleNameEl.textContent = vehicleLabel;
    const pct = Math.max(0, Math.min(100, healthRatio * 100));
    this.vehicleDamageFill.style.width = `${pct}%`;
    this.vehicleDamageFill.style.background =
      pct > 55 ? '#5cf2a8' : pct > 28 ? '#fbbf24' : '#ff4769';
  }

  setPrompt(text: string | null): void {
    if (!text) {
      this.promptEl.classList.remove('visible');
      return;
    }
    this.promptEl.textContent = text;
    this.promptEl.classList.add('visible');
  }

  updateStats(health: number, maxHealth: number, money: number): void {
    const pct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
    this.healthFill.style.width = `${pct}%`;
    this.healthFill.style.background =
      pct > 45 ? 'linear-gradient(90deg, #19d4b8, #4cf2c6)' : 'linear-gradient(90deg, #ff4769, #ff8552)';
    this.healthText.textContent = `${Math.ceil(health)} / ${maxHealth}`;
    this.moneyText.textContent = `$${money.toLocaleString()}`;
  }

  showToast(message: string, duration = 2.8): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    this.toastTimer = duration;
  }

  tick(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.classList.remove('visible');
      }
    }
  }

  setPaused(paused: boolean, reason: 'manual' | 'pointer-lock-lost' | 'menu'): void {
    this.pauseOverlay.classList.toggle('visible', paused);
    if (!paused) return;

    if (reason === 'pointer-lock-lost') {
      this.pauseSubtitle.textContent = 'Mouse look unlocked — paused automatically. Click Resume to continue.';
    } else if (reason === 'menu') {
      this.pauseSubtitle.textContent = 'Click Resume to explore and drive across Neon Harbour.';
    } else {
      this.pauseSubtitle.textContent = 'Paused. Click Resume to return to Neon Harbour.';
    }
  }
}
