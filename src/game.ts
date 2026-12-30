import { GameAssets, SpriteRect } from './assets';
import { ArcadeAudio, BeatInfo } from './audio';
import { InputController, InputState } from './input';
import { PAL } from './palette';
import { drawType5 } from './pixelFont';
import { createPerkIconCanvas } from './pixelIcons';
import {
  EndlessWaveSpec,
  PerkDef,
  PerkStacks,
  generateEndlessWave,
  getPerkStack,
  getTotalPerkCount,
  rollPerkChoices,
} from './roguelike';
import { BossVariant, EnemyKind, PickupKind, WaveEvent } from './stages';
import {
  AspectMode,
  CareerStats,
  GameSettings,
  HighScoreEntry,
  getTopScore,
  loadCareerStats,
  loadHighScores,
  recordRunStats,
  saveSettings,
} from './storage';

type GamePhase = 'TITLE' | 'HI_SCORES' | 'PLAYING' | 'PERK_DRAFT' | 'PAUSED' | 'RUN_OVER';

interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'main' | 'spread' | 'missile' | 'drone' | 'shrapnel';
  dmg: number;
}

interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: number;
  grazed: boolean;
}

interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  baseX: number;
  vx: number;
  vy: number;
  sway: number;
  hp: number;
  maxHp: number;
  age: number;
  palette: 'slate' | 'deep' | 'ochre' | 'crimson';
  truckKind: 0 | 1;
  bossVariant?: BossVariant;
  drop?: PickupKind;
  hitFlash: number;
  fireCd: number;
  phase: number;
  dead: boolean;
}

interface Explosion {
  x: number;
  y: number;
  size: 8 | 16 | 22 | 34 | 48;
  seed: 0 | 1 | 2;
  tick: number;
  delay: number;
}

interface Pickup {
  x: number;
  y: number;
  vy: number;
  kind: PickupKind;
  magnetTick: number;
  startX: number;
  startY: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  tick: number;
}

interface Crater {
  x: number;
  worldY: number;
}

interface BombRing {
  x: number;
  y: number;
  tick: number;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export class ArcadeGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bufCanvas: HTMLCanvasElement;
  private bufCtx: CanvasRenderingContext2D;
  private assets: GameAssets;
  private audio: ArcadeAudio;
  private input: InputController;
  private settings: GameSettings;

  private logicalW = 320;
  private logicalH = 240;

  private phase: GamePhase = 'TITLE';
  private tickCount = 0;
  private titleMenuIdx = 0;
  private pauseMenuIdx = 0;

  // Persistent Records
  private topScore = getTopScore();
  private highScores: HighScoreEntry[] = loadHighScores();
  private career: CareerStats = loadCareerStats();

  // Endless Run State
  private score = 0;
  private waveNum = 1;
  private wave: EndlessWaveSpec = generateEndlessWave(1, 'normal');
  private waveTick = 0;
  private waveSpawnComplete = false;
  private waveClearDelay = 0;
  private nextWaveIdx = 0;
  private scheduledSpawns: Array<{ atTick: number; fn: () => void }> = [];
  private scrollDist = 0;
  private runKills = 0;
  private runGraze = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private maxCombo = 1;
  private isNewScoreRecord = false;
  private isNewWaveRecord = false;
  private runSaved = false;

  // Roguelike Perks
  private perks: PerkStacks = {};
  private draftChoices: PerkDef[] = [];
  private draftCursor = 0;
  private shieldReady = false;
  private shieldCooldown = 0;
  private reactorCharge = 0;
  private phoenixUsed = false;

  // Player state
  private px = 160;
  private py = 190;
  private pBank: -1 | 0 | 1 = 0;
  private pLives = 3;
  private pMaxLives = 5;
  private pBombs = 3;
  private pPower = 1;
  private pInvuln = 0;
  private pFireCd = 0;
  private pMissileCd = 0;
  private pDroneCd = 0;
  private pLaserActive = false;
  private laserEnergy = 0;
  private laserDepleted = true;
  private overdriveTick = 0;
  private trefoilStrikeTick = 0;
  private manualOpen = false;

  // Entities
  private nextEnemyId = 1;
  private enemies: Enemy[] = [];
  private pBullets: PlayerBullet[] = [];
  private eBullets: EnemyBullet[] = [];
  private explosions: Explosion[] = [];
  private pickups: Pickup[] = [];
  private texts: FloatingText[] = [];
  private craters: Crater[] = [];
  private bombRings: BombRing[] = [];
  private bossWarningTick = 0;
  private activeBoss: Enemy | null = null;
  private screenFlash = 0;
  private shakeTick = 0;

  // Run Over / Initials
  private initials = [15, 0, 1];
  private initialCursor = 0;

  constructor(
    canvas: HTMLCanvasElement,
    assets: GameAssets,
    audio: ArcadeAudio,
    settings: GameSettings
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.bufCanvas = document.createElement('canvas');
    this.bufCtx = this.bufCanvas.getContext('2d')!;
    this.assets = assets;
    this.audio = audio;
    this.settings = settings;

    this.input = new InputController(
      this.canvas,
      () => ({ w: this.logicalW, h: this.logicalH }),
      () => this.audio.unlock()
    );

    this.syncInitialsFromCareer();
    this.applyViewport();
    this.applyCrtOverlay();
    this.bindManualModal();
    window.addEventListener('resize', () => this.applyViewport());
  }

  private syncInitialsFromCareer(): void {
    const cs = (this.career.lastCallsign || 'PAB').toUpperCase().padEnd(3, 'A');
    this.initials = [0, 1, 2].map((i) => Math.max(0, LETTERS.indexOf(cs[i])));
  }

  private bindManualModal(): void {
    const modal = document.getElementById('manual-modal');
    const openBtn = document.getElementById('btn-manual');
    const closeBtn = document.getElementById('btn-manual-close');
    const xBtn = document.getElementById('btn-manual-x');

    openBtn?.addEventListener('click', () => {
      this.audio.unlock();
      this.setManualOpen(!this.manualOpen);
      this.audio.tick();
    });
    closeBtn?.addEventListener('click', () => {
      this.audio.unlock();
      this.setManualOpen(false);
      this.audio.tick();
    });
    xBtn?.addEventListener('click', () => {
      this.setManualOpen(false);
      this.audio.tick();
    });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) this.setManualOpen(false);
    });
    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'PERK_DRAFT') return;
      if (e.code === 'Digit1') this.applyPerkChoice(0);
      else if (e.code === 'Digit2') this.applyPerkChoice(1);
      else if (e.code === 'Digit3') this.applyPerkChoice(2);
    });
  }

  private setManualOpen(open: boolean): void {
    this.manualOpen = open;
    document.getElementById('manual-modal')?.classList.toggle('hidden', !open);
  }

  public applyViewport(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let useVertical = false;
    if (this.settings.aspect === 'vertical') useVertical = true;
    else if (this.settings.aspect === '4:3') useVertical = false;
    else useVertical = vh > vw * 1.05;

    const newW = useVertical ? 240 : 320;
    const newH = useVertical ? 360 : 240;
    if (newW !== this.logicalW || newH !== this.logicalH) {
      this.logicalW = newW;
      this.logicalH = newH;
      this.px = Math.max(20, Math.min(this.logicalW - 20, this.px));
      this.py = Math.max(40, Math.min(this.logicalH - 26, this.py));
    }

    this.bufCanvas.width = this.logicalW;
    this.bufCanvas.height = this.logicalH;
    this.bufCtx.imageSmoothingEnabled = false;

    const scale = Math.max(1, Math.min((vw - 16) / this.logicalW, (vh - 16) / this.logicalH));
    const displayW = Math.floor(this.logicalW * scale);
    const displayH = Math.floor(this.logicalH * scale);
    this.canvas.width = displayW;
    this.canvas.height = displayH;
    this.canvas.style.width = `${displayW}px`;
    this.canvas.style.height = `${displayH}px`;
    this.ctx.imageSmoothingEnabled = false;

    this.updateTouchUiVisibility();
  }

  private applyCrtOverlay(): void {
    document.getElementById('crt-overlay')?.classList.toggle('off', !this.settings.crt);
  }

  private updateTouchUiVisibility(): void {
    const touchUi = document.getElementById('touch-ui');
    if (!touchUi) return;
    const show =
      this.phase === 'PLAYING' &&
      (this.input.isTouchActive() || window.matchMedia('(pointer: coarse)').matches);
    touchUi.classList.toggle('hidden', !show);
  }

  private getMaxComboBonus(): number {
    return 3.0 + getPerkStack(this.perks, 'bounty') * 2.5;
  }

  private getScoreMultiplier(): number {
    const bountyMul = 1 + getPerkStack(this.perks, 'bounty') * 0.25;
    const comboBonus = Math.min(this.getMaxComboBonus(), this.comboCount * 0.1);
    return (1 + comboBonus) * bountyMul;
  }

  public step(): void {
    this.tickCount += 1;
    const inp = this.input.poll(this.settings.autoFire);

    if (inp.helpPressed) {
      this.setManualOpen(!this.manualOpen);
      this.audio.tick();
    } else if (this.manualOpen && (inp.confirmPressed || inp.pausePressed)) {
      this.setManualOpen(false);
      this.audio.tick();
      return;
    }

    if (this.manualOpen) {
      if (this.phase === 'TITLE') this.renderTitle();
      else if (this.phase === 'HI_SCORES') this.renderHiScores();
      else if (this.phase === 'RUN_OVER') this.renderRunOver();
      else this.renderPlaying();
      this.blitBuffer(0, 0);
      return;
    }

    switch (this.phase) {
      case 'TITLE':
        this.updateTitle(inp);
        this.renderTitle();
        break;
      case 'HI_SCORES':
        this.updateHiScores(inp);
        this.renderHiScores();
        break;
      case 'PLAYING':
        this.updatePlaying(inp);
        this.renderPlaying();
        break;
      case 'PERK_DRAFT':
        this.updatePerkDraft(inp);
        this.renderPlaying();
        break;
      case 'PAUSED':
        this.updatePaused(inp);
        this.renderPlaying();
        this.renderPauseOverlay();
        break;
      case 'RUN_OVER':
        this.updateRunOver(inp);
        this.renderRunOver();
        break;
    }

    const sx = this.shakeTick > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const sy = this.shakeTick > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    if (this.shakeTick > 0) this.shakeTick -= 1;
    this.blitBuffer(sx, sy);
  }

  private blitBuffer(sx: number, sy: number): void {
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(this.bufCanvas, sx, sy, this.canvas.width, this.canvas.height);
  }

  // ==================== TITLE ====================
  private updateTitle(inp: InputState): void {
    const MENU_COUNT = 6;
    if (inp.upPressed) {
      this.titleMenuIdx = (this.titleMenuIdx + MENU_COUNT - 1) % MENU_COUNT;
      this.audio.tick();
    }
    if (inp.downPressed) {
      this.titleMenuIdx = (this.titleMenuIdx + 1) % MENU_COUNT;
      this.audio.tick();
    }

    const cycleAspect = () => {
      const order: AspectMode[] = ['auto', '4:3', 'vertical'];
      this.settings.aspect = order[(order.indexOf(this.settings.aspect) + 1) % order.length];
      saveSettings(this.settings);
      this.applyViewport();
    };
    const toggleDiff = () => {
      this.settings.difficulty = this.settings.difficulty === 'normal' ? 'ace' : 'normal';
      saveSettings(this.settings);
    };

    if (inp.leftPressed || inp.rightPressed) {
      if (this.titleMenuIdx === 2) {
        toggleDiff();
        this.audio.tick();
      } else if (this.titleMenuIdx === 3) {
        cycleAspect();
        this.audio.tick();
      } else if (this.titleMenuIdx === 4) {
        this.settings.crt = !this.settings.crt;
        saveSettings(this.settings);
        this.applyCrtOverlay();
        this.audio.tick();
      } else if (this.titleMenuIdx === 5) {
        this.settings.muted = !this.settings.muted;
        saveSettings(this.settings);
        this.audio.setMuted(this.settings.muted);
      }
    }

    if (inp.pointerTap) {
      const menuStart = Math.round(this.logicalH * 0.49);
      const idx = Math.floor((inp.pointerTap.y - menuStart + 4) / 13);
      if (idx >= 0 && idx < MENU_COUNT) this.titleMenuIdx = idx;
      else {
        this.startNewRun();
        return;
      }
    }

    if (inp.confirmPressed || inp.pointerTap) {
      if (this.titleMenuIdx === 0) this.startNewRun();
      else if (this.titleMenuIdx === 1) {
        this.phase = 'HI_SCORES';
        this.audio.tick();
      } else if (this.titleMenuIdx === 2) {
        toggleDiff();
        this.audio.tick();
      } else if (this.titleMenuIdx === 3) {
        cycleAspect();
        this.audio.tick();
      } else if (this.titleMenuIdx === 4) {
        this.settings.crt = !this.settings.crt;
        saveSettings(this.settings);
        this.applyCrtOverlay();
        this.audio.tick();
      } else if (this.titleMenuIdx === 5) {
        this.settings.muted = !this.settings.muted;
        saveSettings(this.settings);
        this.audio.setMuted(this.settings.muted);
      }
    }
  }

  private renderTitle(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);

    if (this.assets.coverBg) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      const scale = Math.max(w / this.assets.coverBg.width, h / this.assets.coverBg.height);
      const dw = this.assets.coverBg.width * scale;
      const dh = this.assets.coverBg.height * scale;
      ctx.drawImage(this.assets.coverBg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
    }

    const beat = this.audio.getBeatInfo();
    ctx.fillStyle = '#0e1229';
    for (let y = (this.tickCount >> 1) % 16; y < h; y += 16) ctx.fillRect(0, y, w, 1);
    const stripeAlpha = 0.14 + beat.pulse * 0.22;
    ctx.save();
    ctx.fillStyle = `rgba(20, 100, 220, ${stripeAlpha.toFixed(2)})`;
    for (let s = 0; s < 3; s++) {
      const sx = w - 65 + s * 16;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + 9, 0);
      ctx.lineTo(sx - 55, h);
      ctx.lineTo(sx - 64, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (this.assets.titleLogo) {
      const targetW = Math.min(w - 24, 210);
      const targetH = Math.round((targetW / this.assets.titleLogo.width) * this.assets.titleLogo.height);
      ctx.drawImage(this.assets.titleLogo, Math.round((w - targetW) / 2), 18, targetW, targetH);
    } else {
      drawType5(ctx, w / 2, 24, 'PABLOGOT', PAL.goldTitle, { scale: 3, anchor: 'c' });
      drawType5(ctx, w / 2, 50, 'RARDEN', PAL.redTitle, { scale: 3, anchor: 'c' });
    }

    drawType5(ctx, w / 2, Math.round(h * 0.35), 'ENDLESS ROGUE // V2.1', PAL.teal[5], { anchor: 'c' });
    this.drawSprite('trefoil_badge', w / 2 - 46, Math.round(h * 0.42), false);
    this.drawSprite('logo_pmi', 34, h - 46, false);
    this.drawSprite('logo_su', w - 34, h - 46, false);
    this.drawThreeStripesMeter(w / 2 + 72, Math.round(h * 0.35) + 6, beat);
    this.drawSprite(`falcon_0_${(this.tickCount >> 2) % 4}`, w / 2, Math.round(h * 0.42), false);

    const items = [
      'START ENDLESS RUN',
      'RECORDS / RANKING',
      `MODE: ${this.settings.difficulty.toUpperCase()}`,
      `SCREEN: ${this.settings.aspect.toUpperCase()}`,
      `CRT SCAN: ${this.settings.crt ? 'ON' : 'OFF'}`,
      `AUDIO: ${this.settings.muted ? 'MUTE' : 'ON'}`,
    ];

    const menuY = Math.round(h * 0.49);
    items.forEach((label, i) => {
      const selected = i === this.titleMenuIdx;
      const y = menuY + i * 13;
      if (selected) drawType5(ctx, w / 2 - 74, y, '>', PAL.ochre[5], { anchor: 'l' });
      drawType5(ctx, w / 2, y, label, selected ? PAL.cream : PAL.silver, { anchor: 'c', bold: selected ? 1 : 0 });
    });

    drawType5(
      ctx,
      w / 2,
      h - 28,
      `BEST ${String(this.topScore).padStart(7, '0')}  W${this.career.bestWave}  //  V2.1`,
      PAL.ochre[5],
      { anchor: 'c' }
    );
    drawType5(ctx, w / 2, h - 15, 'WASD/ARROWS   K:LASER   L:BOMB', PAL.gray, { anchor: 'c' });
  }

  // ==================== RECORDS / HI-SCORES ====================
  private updateHiScores(inp: InputState): void {
    if (inp.confirmPressed || inp.pausePressed || inp.pointerTap) {
      this.phase = 'TITLE';
      this.audio.tick();
    }
  }

  private renderHiScores(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);

    drawType5(ctx, w / 2, 14, 'RECORDS // ENDLESS TOP', PAL.goldTitle, { anchor: 'c', bold: 1 });
    drawType5(
      ctx,
      w / 2,
      26,
      `RUNS ${this.career.totalRuns}  BEST W${this.career.bestWave}  KILLS ${this.career.totalKills}`,
      PAL.teal[5],
      { anchor: 'c' }
    );
    ctx.fillStyle = '#483181';
    ctx.fillRect(16, 36, w - 32, 1);

    this.highScores.slice(0, 8).forEach((entry, idx) => {
      const y = 44 + idx * 17;
      const col = idx === 0 ? PAL.ochre[5] : idx < 3 ? PAL.teal[5] : PAL.cream;
      drawType5(ctx, 18, y, `${idx + 1}.`, col);
      drawType5(ctx, 36, y, entry.name, col, { bold: 1 });
      drawType5(ctx, w / 2 + 8, y, String(entry.score).padStart(7, '0'), col, { anchor: 'c' });
      drawType5(ctx, w - 18, y, `W${String(entry.wave).padStart(2, '0')} ${entry.difficulty === 'ace' ? 'A' : 'N'}`, PAL.silver, { anchor: 'r' });
    });

    drawType5(ctx, w / 2, h - 18, 'PRESS FIRE OR TAP TO RETURN', PAL.ochre[5], { anchor: 'c' });
  }

  // ==================== START ENDLESS RUN ====================
  private startNewRun(): void {
    this.score = 0;
    this.waveNum = 1;
    this.runKills = 0;
    this.runGraze = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.isNewScoreRecord = false;
    this.isNewWaveRecord = false;
    this.runSaved = false;

    this.perks = {};
    this.draftChoices = [];
    this.shieldReady = false;
    this.shieldCooldown = 0;
    this.reactorCharge = 0;
    this.phoenixUsed = false;

    this.pLives = 3;
    this.pMaxLives = 5;
    this.pBombs = 3;
    this.pPower = 1;
    this.laserEnergy = 0;
    this.laserDepleted = true;
    this.overdriveTick = 0;
    this.trefoilStrikeTick = 0;
    this.scrollDist = 0;

    this.enemies = [];
    this.pBullets = [];
    this.eBullets = [];
    this.explosions = [];
    this.pickups = [];
    this.texts = [];
    this.craters = [];
    this.bombRings = [];
    this.activeBoss = null;
    this.bossWarningTick = 0;

    this.px = Math.round(this.logicalW / 2);
    this.py = this.logicalH - 44;
    this.pBank = 0;
    this.pInvuln = 90;

    this.audio.coin();
    this.input.resetTouchLaser();
    this.closeDraftModal();
    this.beginWave(1);
    this.phase = 'PLAYING';
    this.updateTouchUiVisibility();
  }

  private beginWave(num: number): void {
    this.waveNum = num;
    this.wave = generateEndlessWave(num, this.settings.difficulty);
    this.waveTick = 0;
    this.waveSpawnComplete = false;
    this.waveClearDelay = 0;
    this.nextWaveIdx = 0;
    this.scheduledSpawns = [];
    this.activeBoss = null;
  }

  // ==================== ROGUELIKE DRAFT MODAL ====================
  private openPerkDraft(): void {
    const choices = rollPerkChoices(this.perks, this.pLives, this.pMaxLives);
    if (choices.length === 0) {
      this.beginWave(this.waveNum + 1);
      return;
    }
    this.draftChoices = choices;
    this.draftCursor = 0;
    this.phase = 'PERK_DRAFT';
    this.input.resetTouchLaser();
    this.updateTouchUiVisibility();

    const modal = document.getElementById('rogue-modal');
    const label = document.getElementById('rogue-wave-label');
    const container = document.getElementById('rogue-cards');
    if (label) label.textContent = `WAVE ${this.waveNum} CLEAR · 强化三选一`;
    if (container) {
      container.innerHTML = '';
      const rarityLabel: Record<string, string> = {
        common: 'COMMON',
        rare: 'RARE',
        epic: 'EPIC',
        legendary: 'LEGEND',
      };
      choices.forEach((p, idx) => {
        const cur = getPerkStack(this.perks, p.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `rogue-card rogue-card-${p.rarity}${idx === 0 ? ' selected' : ''}`;

        const top = document.createElement('div');
        top.className = 'rogue-card-top';
        const iconFrame = document.createElement('div');
        iconFrame.className = 'rogue-icon-frame';
        iconFrame.appendChild(createPerkIconCanvas(p.id));
        top.appendChild(iconFrame);

        const meta = document.createElement('div');
        meta.className = 'rogue-meta';
        const rar = document.createElement('div');
        rar.className = 'rogue-rarity';
        rar.textContent = `[${idx + 1}] ${rarityLabel[p.rarity] ?? 'COMMON'}`;
        meta.appendChild(rar);

        if (p.maxStacks > 0) {
          const pips = document.createElement('div');
          pips.className = 'rogue-pips';
          for (let s = 0; s < p.maxStacks; s++) {
            const pip = document.createElement('span');
            pip.className = s < cur ? 'rogue-pip filled' : s === cur ? 'rogue-pip next' : 'rogue-pip';
            pips.appendChild(pip);
          }
          meta.appendChild(pips);
        } else {
          const sup = document.createElement('div');
          sup.className = 'rogue-rarity';
          sup.style.color = '#83e4da';
          sup.textContent = 'SUPPLY';
          meta.appendChild(sup);
        }
        top.appendChild(meta);

        const nameEl = document.createElement('div');
        nameEl.className = 'rogue-name';
        nameEl.textContent = p.name;

        const descEl = document.createElement('div');
        descEl.className = 'rogue-desc';
        descEl.textContent = p.desc;

        btn.appendChild(top);
        btn.appendChild(nameEl);
        btn.appendChild(descEl);
        btn.addEventListener('click', () => {
          this.audio.unlock();
          this.applyPerkChoice(idx);
        });
        container.appendChild(btn);
      });
    }
    modal?.classList.remove('hidden');
    this.audio.powerup();
  }

  private closeDraftModal(): void {
    document.getElementById('rogue-modal')?.classList.add('hidden');
  }

  private updatePerkDraft(inp: InputState): void {
    const cards = document.querySelectorAll('#rogue-cards .rogue-card');
    if (inp.leftPressed) {
      this.draftCursor = (this.draftCursor + this.draftChoices.length - 1) % this.draftChoices.length;
      this.audio.tick();
    }
    if (inp.rightPressed) {
      this.draftCursor = (this.draftCursor + 1) % this.draftChoices.length;
      this.audio.tick();
    }
    cards.forEach((el, i) => el.classList.toggle('selected', i === this.draftCursor));

    if (inp.confirmPressed) {
      this.applyPerkChoice(this.draftCursor);
    }
  }

  private applyPerkChoice(idx: number): void {
    const chosen = this.draftChoices[idx];
    if (!chosen) return;
    if (chosen.id === 'repair') {
      if (this.pLives < this.pMaxLives) this.pLives += 1;
      else if (this.pMaxLives < 6) {
        this.pMaxLives += 1;
        this.pLives += 1;
      }
      this.pBombs = Math.min(6, this.pBombs + 1);
    } else {
      this.perks[chosen.id] = (this.perks[chosen.id] ?? 0) + 1;
      if (chosen.id === 'vulcan') this.pPower = Math.min(4, this.pPower + 1);
      if (chosen.id === 'shield') {
        this.shieldReady = true;
        this.shieldCooldown = 0;
      }
    }
    this.texts.push({ x: this.px, y: this.py - 18, text: chosen.name, color: chosen.color, tick: 0 });
    this.closeDraftModal();
    this.pInvuln = Math.max(this.pInvuln, 90);
    this.beginWave(this.waveNum + 1);
    this.phase = 'PLAYING';
    this.updateTouchUiVisibility();
    this.audio.powerup();
  }

  // ==================== PLAYING ====================
  private updatePlaying(inp: InputState): void {
    if (inp.pausePressed) {
      this.phase = 'PAUSED';
      this.pauseMenuIdx = 0;
      this.updateTouchUiVisibility();
      this.audio.tick();
      return;
    }

    this.waveTick += 1;
    this.scrollDist += this.wave.scrollSpeed;

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= 1;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    // Regenerating Quantum Shield
    const shieldLv = getPerkStack(this.perks, 'shield');
    if (shieldLv > 0 && !this.shieldReady) {
      this.shieldCooldown -= 1;
      if (this.shieldCooldown <= 0) {
        this.shieldReady = true;
        this.texts.push({ x: this.px, y: this.py - 16, text: 'SHIELD READY', color: PAL.teal[5], tick: 0 });
        this.audio.powerup();
      }
    }

    // Movement with thruster & plasma focus perks
    const thrusterMul = 1 + getPerkStack(this.perks, 'thruster') * 0.14;
    const plasmaLv = getPerkStack(this.perks, 'plasma');
    const laserSlow = inp.laser ? (plasmaLv >= 2 ? 0.85 : 0.7) : 1.0;
    const moveSpeed = 2.65 * thrusterMul * laserSlow;
    const moveX = inp.dx * moveSpeed + inp.dragDeltaX;
    const moveY = inp.dy * moveSpeed + inp.dragDeltaY;

    this.px = Math.max(18, Math.min(this.logicalW - 18, this.px + moveX));
    this.py = Math.max(38, Math.min(this.logicalH - 22, this.py + moveY));
    this.pBank = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;

    if (this.pInvuln > 0) this.pInvuln -= 1;
    if (this.screenFlash > 0) this.screenFlash -= 1;
    if (this.bossWarningTick > 0) this.bossWarningTick -= 1;
    if (this.overdriveTick > 0) this.overdriveTick -= 1;
    if (this.trefoilStrikeTick > 0) this.trefoilStrikeTick -= 1;

    if (this.audio.getBeatInfo().justDropped) {
      this.screenFlash = Math.max(this.screenFlash, 4);
    }

    // Weapons (Laser requires charged energy bar; empty locks until recharged to 50% via attacks)
    if (this.pFireCd > 0) this.pFireCd -= 1;
    if (this.pMissileCd > 0) this.pMissileCd -= 1;
    if (this.pDroneCd > 0) this.pDroneCd -= 1;

    const canFireLaser = !this.laserDepleted && this.laserEnergy > 0;
    if (inp.laser && !canFireLaser) {
      this.input.resetTouchLaser();
    }
    this.pLaserActive = inp.laser && canFireLaser;
    document.getElementById('btn-laser')?.classList.toggle('depleted', this.laserDepleted);

    if (this.pLaserActive) {
      this.audio.laser();
      const drain = Math.max(0.24, 0.46 - plasmaLv * 0.055);
      this.laserEnergy = Math.max(0, this.laserEnergy - drain);
      if (this.waveTick % 3 === 0) this.applyLaserDamage();
      if (this.laserEnergy <= 0) {
        this.laserEnergy = 0;
        this.pLaserActive = false;
        this.laserDepleted = true;
        this.input.resetTouchLaser();
        this.texts.push({ x: this.px, y: this.py - 18, text: 'LASER EMPTY', color: PAL.red[4], tick: 0 });
      }
    } else if ((inp.fire || inp.laser) && this.pFireCd <= 0) {
      this.fireMainWeapon();
      this.pFireCd = this.overdriveTick > 0 ? 4 : 6;
    }

    const missileLv = getPerkStack(this.perks, 'missile');
    if ((this.pPower >= 3 || missileLv > 0) && (inp.fire || inp.laser) && this.pMissileCd <= 0) {
      this.fireHomingMissiles(missileLv);
      this.pMissileCd = Math.max(12, (this.pPower >= 4 ? 22 : 30) - missileLv * 4);
    }

    const droneLv = getPerkStack(this.perks, 'drones');
    if (droneLv > 0 && (inp.fire || inp.laser) && this.pDroneCd <= 0) {
      this.fireDrones(droneLv);
      this.pDroneCd = this.overdriveTick > 0 ? 8 : 11;
    }

    if (inp.bombPressed && this.pBombs > 0) this.triggerBomb();

    // Wave spawning
    const sec = this.waveTick / 60;
    while (this.nextWaveIdx < this.wave.events.length && this.wave.events[this.nextWaveIdx].atSec <= sec) {
      this.triggerWaveEvent(this.wave.events[this.nextWaveIdx]);
      this.nextWaveIdx += 1;
    }
    for (let i = this.scheduledSpawns.length - 1; i >= 0; i--) {
      if (this.scheduledSpawns[i].atTick <= this.waveTick) {
        this.scheduledSpawns[i].fn();
        this.scheduledSpawns.splice(i, 1);
      }
    }
    if (this.nextWaveIdx >= this.wave.events.length && this.scheduledSpawns.length === 0) {
      this.waveSpawnComplete = true;
    }

    this.updatePlayerBullets();
    this.updateEnemies();
    this.updateEnemyBullets();
    this.updatePickups();
    this.updateEffects();

    // Wave clear detection -> next wave or Roguelike 3-card draft!
    if (this.waveSpawnComplete && this.enemies.length === 0 && !this.activeBoss) {
      this.waveClearDelay += 1;
      if (this.waveClearDelay === 1) {
        this.addScore(1000 * this.wave.sector);
        this.texts.push({ x: this.logicalW / 2, y: Math.round(this.logicalH * 0.34), text: `WAVE ${this.waveNum} CLEAR`, color: PAL.ochre[5], tick: 0 });
      }
      if (this.waveClearDelay >= 65) {
        if (this.wave.grantDraftAfter) this.openPerkDraft();
        else this.beginWave(this.waveNum + 1);
      }
    }
  }

  private fireMainWeapon(): void {
    this.audio.shoot();
    const x = this.px;
    const y = this.py;
    const dmg = 1 + getPerkStack(this.perks, 'vulcan') * 0.2;
    for (const s of [-1, 1]) {
      this.pBullets.push({ x: x + s * 5, y: y - 13, vx: s * 0.14, vy: -5.2, kind: 'main', dmg });
    }
    if (this.pPower >= 2) {
      for (const s of [-1, 1]) {
        this.pBullets.push({ x: x + s * 11, y: y - 6, vx: s * 1.15, vy: -4.4, kind: 'spread', dmg });
      }
    }
    if (this.pPower >= 3) {
      this.pBullets.push({ x, y: y - 16, vx: 0, vy: -5.5, kind: 'main', dmg });
    }
    if (this.pPower >= 4) {
      for (const s of [-1, 1]) {
        this.pBullets.push({ x: x + s * 14, y: y - 2, vx: s * 2.0, vy: -3.8, kind: 'spread', dmg });
      }
    }
  }

  private fireHomingMissiles(missileLv: number): void {
    const pairs = Math.max(1, Math.min(3, Math.floor((missileLv + 1) / 2)));
    const dmg = 2 + missileLv * 0.6;
    for (let k = 0; k < pairs; k++) {
      for (const s of [-1, 1]) {
        this.pBullets.push({
          x: this.px + s * (12 + k * 4),
          y: this.py + 2 + k * 3,
          vx: s * (0.9 + k * 0.45),
          vy: -2.8,
          kind: 'missile',
          dmg,
        });
      }
    }
  }

  private fireDrones(droneLv: number): void {
    const dmg = 0.8 + droneLv * 0.35;
    for (const s of [-1, 1]) {
      const dx = this.px + s * 21;
      const dy = this.py + 5 + Math.sin(this.tickCount * 0.1 + s) * 2;
      this.pBullets.push({ x: dx, y: dy - 4, vx: 0, vy: -5.0, kind: 'drone', dmg });
      if (droneLv >= 3) {
        this.pBullets.push({ x: dx, y: dy - 2, vx: s * 0.7, vy: -4.6, kind: 'drone', dmg: dmg * 0.8 });
      }
    }
  }

  private applyLaserDamage(): void {
    const plasmaLv = getPerkStack(this.perks, 'plasma');
    const halfBeam = 4 + plasmaLv * 2.2;
    const dmg = (this.pPower >= 3 ? 2 : 1) * (1 + plasmaLv * 0.3);
    for (const e of [...this.enemies]) {
      if (e.dead || e.y < 0 || e.y > this.py - 8) continue;
      const hitW = (e.kind === 'boss' ? 48 : e.kind === 'gunship' ? 22 : 14) + halfBeam;
      if (Math.abs(e.x - this.px) < hitW) {
        this.damageEnemy(e, dmg, e.x, e.y + 8);
      }
    }
  }

  private triggerBomb(): void {
    this.pBombs -= 1;
    this.pInvuln = Math.max(this.pInvuln, 85);
    this.screenFlash = 7;
    this.shakeTick = 22;
    this.trefoilStrikeTick = 54;
    this.audio.bomb();
    this.bombRings.push({ x: this.px, y: this.py, tick: 0 });
    this.texts.push({ x: this.logicalW / 2, y: Math.round(this.logicalH * 0.28), text: 'STRIPELIF3 // OVERDRIVE', color: PAL.teal[5], tick: 0 });

    const cleared = this.eBullets.length;
    if (cleared > 0) {
      this.addScore(cleared * 60);
      this.eBullets = [];
    }

    for (let q = 0; q < 12; q++) {
      const dist = 42 + (q % 4) * 26;
      const ang = q * 2.4;
      this.explosions.push({
        x: this.px + Math.cos(ang) * dist,
        y: this.py + Math.sin(ang) * dist * 0.74,
        size: q % 2 === 0 ? 22 : 16,
        seed: (q % 3) as 0 | 1 | 2,
        tick: 0,
        delay: Math.floor(dist * 0.08),
      });
    }

    const reactorMul = 1 + getPerkStack(this.perks, 'reactor') * 0.35;
    for (const e of [...this.enemies]) {
      if (e.y > 4 && e.y < this.logicalH) {
        this.damageEnemy(e, e.kind === 'boss' ? 32 * this.wave.hpScale * 0.35 * reactorMul : 9999, e.x, e.y);
      }
    }
  }

  private triggerWaveEvent(w: WaveEvent): void {
    const count = w.count ?? 1;
    const intervalTicks = Math.round((w.intervalSec ?? 0) * 60);
    for (let i = 0; i < count; i++) {
      const spawnFn = () => this.spawnEnemyFromWave(w, i, count);
      if (i === 0) spawnFn();
      else this.scheduledSpawns.push({ atTick: this.waveTick + i * intervalTicks, fn: spawnFn });
    }
  }

  private spawnEnemyFromWave(w: WaveEvent, idx: number, count: number): void {
    const x = Math.round(w.xNorm * this.logicalW);
    const isLast = idx === count - 1;

    if (w.kind === 'boss') {
      const hp = Math.round(w.hp ?? 180 * this.wave.hpScale);
      const boss: Enemy = {
        id: this.nextEnemyId++,
        kind: 'boss',
        x: Math.round(this.logicalW / 2),
        y: -48,
        baseX: Math.round(this.logicalW / 2),
        vx: 0,
        vy: 0.7,
        sway: 36,
        hp,
        maxHp: hp,
        age: 0,
        palette: 'deep',
        truckKind: 0,
        bossVariant: w.bossVariant ?? this.wave.bossVariant,
        hitFlash: 0,
        fireCd: 70,
        phase: 0,
        dead: false,
      };
      this.enemies.push(boss);
      this.activeBoss = boss;
      this.bossWarningTick = 110;
      this.audio.incoming();
      return;
    }

    const baseHp = w.hp ?? (w.kind === 'gunship' ? 22 : w.kind === 'turret' ? 5 : 2);
    const hp = Math.max(1, Math.round(baseHp * this.wave.hpScale));
    this.enemies.push({
      id: this.nextEnemyId++,
      kind: w.kind,
      x,
      y: w.kind === 'gunship' ? -28 : -16,
      baseX: x,
      vx: (w.dxNorm ?? 0) * this.logicalW * 0.008,
      vy: w.kind === 'truck' || w.kind === 'turret' ? this.wave.scrollSpeed : (w.vy ?? 1.15),
      sway: w.sway ?? 20,
      hp,
      maxHp: hp,
      age: 0,
      palette: w.palette ?? 'slate',
      truckKind: w.truckKind ?? 0,
      drop: isLast ? w.drop : undefined,
      hitFlash: 0,
      fireCd: Math.max(24, 48 + (idx % 4) * 16 - this.wave.loop * 4),
      phase: 0,
      dead: false,
    });
  }

  private updatePlayerBullets(): void {
    for (let i = this.pBullets.length - 1; i >= 0; i--) {
      const b = this.pBullets[i];
      if (b.kind === 'missile') {
        let best: Enemy | null = null;
        let bestDist = 1e9;
        for (const e of this.enemies) {
          if (e.dead || e.y < 10) continue;
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestDist) {
            bestDist = d;
            best = e;
          }
        }
        if (best) {
          const ang = Math.atan2(best.y - b.y, best.x - b.x);
          b.vx = b.vx * 0.86 + Math.cos(ang) * 3.9 * 0.14;
          b.vy = b.vy * 0.86 + Math.sin(ang) * 3.9 * 0.14;
        }
      }
      b.x += b.vx;
      b.y += b.vy;
      if (b.y < -14 || b.x < -14 || b.x > this.logicalW + 14 || b.y > this.logicalH + 14) {
        this.pBullets.splice(i, 1);
        continue;
      }

      for (const e of [...this.enemies]) {
        if (e.dead) continue;
        const hw = e.kind === 'boss' ? 48 : e.kind === 'gunship' ? 22 : 13;
        const hh = e.kind === 'boss' ? 26 : e.kind === 'gunship' ? 16 : 11;
        if (Math.abs(b.x - e.x) < hw && Math.abs(b.y - e.y) < hh) {
          this.damageEnemy(e, b.dmg, b.x, b.y);
          this.pBullets.splice(i, 1);
          break;
        }
      }
    }
  }

  private chargeLaser(amount: number): void {
    if (this.pLaserActive) return;
    const bonus = 1 + getPerkStack(this.perks, 'plasma') * 0.25;
    this.laserEnergy = Math.min(100, this.laserEnergy + amount * bonus);
    if (this.laserDepleted && this.laserEnergy >= 50) {
      this.laserDepleted = false;
      this.texts.push({ x: this.px, y: this.py - 18, text: 'LASER READY', color: '#55dcff', tick: 0 });
      this.audio.laserReady();
    }
  }

  private damageEnemy(e: Enemy, dmg: number, hitX: number, hitY: number): void {
    if (e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 4;
    if (!this.pLaserActive) {
      this.chargeLaser(1.7);
    }
    if (e.kind === 'boss' && Math.random() < 0.35) {
      this.explosions.push({ x: hitX, y: hitY, size: 8, seed: 0, tick: 0, delay: 0 });
    }
    if (e.hp > 0) {
      if (dmg >= 2) this.audio.hit();
      return;
    }

    e.dead = true;
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);

    this.runKills += 1;
    this.comboCount += 1;
    this.comboTimer = 240;
    if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;
    this.chargeReactor(e.kind === 'boss' ? 12 : e.kind === 'gunship' ? 3 : 1);
    this.chargeLaser(3.5);

    // Chain Napalm perk shrapnel burst
    const napalmLv = getPerkStack(this.perks, 'napalm');
    if (napalmLv > 0 && e.kind !== 'boss') {
      const bolts = 3 + napalmLv * 2;
      for (let k = 0; k < bolts; k++) {
        const ang = (k / bolts) * Math.PI * 2 + e.id * 0.4;
        this.pBullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 3.1, vy: Math.sin(ang) * 3.1, kind: 'shrapnel', dmg: 1.5 * napalmLv });
      }
    }

    if (e.kind === 'boss') {
      this.activeBoss = null;
      this.pInvuln = Math.max(this.pInvuln, 150);
      this.eBullets = [];
      this.enemies = [];
      this.scheduledSpawns = [];
      this.shakeTick = 32;
      this.screenFlash = 8;
      this.audio.bomb();
      const basePts = (e.bossVariant === 'citadel' ? 28000 : e.bossVariant === 'carrier' ? 18000 : 12500) * this.wave.loop;
      const pts = Math.round(basePts * this.getScoreMultiplier());
      this.addScore(pts);
      this.texts.push({ x: e.x, y: e.y, text: `+${pts}`, color: PAL.cream, tick: 0 });
      for (let q = 0; q < 10; q++) {
        this.explosions.push({ x: e.x + Math.cos(q * 2.4) * 38, y: e.y + Math.sin(q * 2.4) * 16, size: q % 2 === 0 ? 34 : 22, seed: (q % 3) as 0 | 1 | 2, tick: 0, delay: q * 4 });
      }
      this.explosions.push({ x: e.x, y: e.y, size: 48, seed: 1, tick: 0, delay: 10 });
      this.waveSpawnComplete = true;
      return;
    }

    this.audio.explode(e.kind === 'gunship');
    const basePts = e.kind === 'gunship' ? 1200 : e.kind === 'truck' || e.kind === 'turret' ? 500 : 200;
    const pts = Math.round(basePts * this.getScoreMultiplier());
    this.addScore(pts);
    this.texts.push({ x: e.x, y: e.y, text: String(pts), color: PAL.cream, tick: 0 });
    this.explosions.push({
      x: e.x,
      y: e.y,
      size: e.kind === 'gunship' ? 34 : e.kind === 'truck' || e.kind === 'turret' ? 22 : 16,
      seed: (e.id % 3) as 0 | 1 | 2,
      tick: 0,
      delay: 0,
    });

    if (e.kind === 'truck' || e.kind === 'turret') {
      this.craters.push({ x: e.x, worldY: this.scrollDist + (this.logicalH - e.y) });
      if (this.craters.length > 18) this.craters.shift();
    }

    if (e.drop) {
      this.pickups.push({ x: e.x, y: e.y, vy: 0.78, kind: e.drop, magnetTick: -1, startX: e.x, startY: e.y });
    }
  }

  private chargeReactor(amount: number): void {
    const lv = getPerkStack(this.perks, 'reactor');
    if (lv <= 0) return;
    const needed = lv >= 3 ? 22 : lv === 2 ? 28 : 36;
    this.reactorCharge += amount;
    if (this.reactorCharge >= needed) {
      this.reactorCharge -= needed;
      if (this.pBombs < 6) {
        this.pBombs += 1;
        this.texts.push({ x: this.px, y: this.py - 18, text: 'REACTOR BOMB +1', color: PAL.teal[5], tick: 0 });
        this.audio.powerup();
      } else {
        this.addScore(1500);
      }
    }
  }

  private updateEnemies(): void {
    const bSpd = this.wave.bulletSpeedScale;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += 1;
      if (e.hitFlash > 0) e.hitFlash -= 1;

      if (e.kind === 'manta') {
        e.baseX += e.vx;
        e.x = e.baseX + e.sway * Math.sin(e.age * 0.028);
        e.y += e.vy;
      } else if (e.kind === 'gunship') {
        e.y = Math.min(62, -28 + e.age * 0.85) + Math.sin(e.age * 0.04) * 5;
        e.x = e.baseX + Math.sin(e.age * 0.025) * 32;
      } else if (e.kind === 'truck' || e.kind === 'turret') {
        e.y += this.wave.scrollSpeed;
        if (e.kind === 'truck') e.x = e.baseX + Math.sin(e.age * 0.012) * 8;
      } else if (e.kind === 'boss') {
        const targetY = this.logicalH > 260 ? 74 : 58;
        e.y = Math.min(targetY, -48 + e.age * 0.85) + Math.sin(e.age * 0.045) * 6;
        e.x = this.logicalW / 2 + Math.sin(e.age * 0.028 - 0.5) * (this.logicalW * 0.15);
      }

      if (e.kind !== 'boss' && e.y > this.logicalH + 28) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.fireCd -= 1;
      if (e.fireCd <= 0 && e.y > 14 && e.y < this.py - 28) {
        if (e.kind === 'manta') {
          this.spawnAimedShot(e.x, e.y + 4, 1.52 * bSpd, 0);
          e.fireCd = Math.max(52, 102 - this.wave.loop * 10);
        } else if (e.kind === 'truck' || e.kind === 'turret') {
          for (const off of [-0.18, 0, 0.18]) this.spawnAimedShot(e.x, e.y + 3, 1.52 * bSpd, off);
          e.fireCd = Math.max(55, 96 - this.wave.loop * 8);
        } else if (e.kind === 'gunship') {
          const half = Math.min(3, 1 + Math.floor(this.wave.loop / 2));
          for (let k = -half; k <= half; k++) this.spawnAimedShot(e.x, e.y + 8, 1.6 * bSpd, k * 0.22);
          e.fireCd = Math.max(48, 80 - this.wave.loop * 8);
        } else if (e.kind === 'boss') {
          const hpRatio = e.hp / e.maxHp;
          if (hpRatio > 0.55) {
            const count = 6 + Math.min(5, this.wave.loop);
            for (let k = 0; k < count; k++) {
              const ang = 0.28 + k * (2.58 / (count - 1)) + 0.14 * Math.sin(e.age * 0.09);
              this.eBullets.push({ x: e.x, y: e.y + 8, vx: Math.cos(ang) * 1.58 * bSpd, vy: Math.sin(ang) * 1.58 * bSpd, kind: 1, grazed: false });
            }
            e.fireCd = Math.max(24, 34 - this.wave.loop * 2);
          } else {
            const count = Math.min(18, (e.bossVariant === 'citadel' ? 12 : 9) + this.wave.loop * 2);
            for (let k = 0; k < count; k++) {
              const ang = (k / count) * Math.PI * 2 + e.age * 0.032;
              this.eBullets.push({ x: e.x, y: e.y + 4, vx: Math.cos(ang) * 1.48 * bSpd, vy: Math.sin(ang) * 1.48 * bSpd, kind: 1, grazed: false });
            }
            e.fireCd = Math.max(26, 42 - this.wave.loop * 3);
          }
        }
      }

      if (e.kind !== 'truck' && e.kind !== 'turret' && this.pInvuln <= 0) {
        const hw = e.kind === 'boss' ? 40 : 12;
        const hh = e.kind === 'boss' ? 22 : 10;
        if (Math.abs(e.x - this.px) < hw && Math.abs(e.y - this.py) < hh) this.hitPlayer();
      }
    }
  }

  private spawnAimedShot(x: number, y: number, speed: number, angleOffset: number): void {
    const ang = Math.atan2(this.py - y, this.px - x) + angleOffset;
    this.eBullets.push({ x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, kind: 0, grazed: false });
  }

  private updateEnemyBullets(): void {
    const thrusterLv = getPerkStack(this.perks, 'thruster');
    const grazeRad = 13 + thrusterLv * 4;
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.x += b.vx;
      b.y += b.vy;
      if (b.x < -8 || b.x > this.logicalW + 8 || b.y < -8 || b.y > this.logicalH + 8) {
        this.eBullets.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(b.x - this.px, b.y - this.py);
      if (dist < 4 && this.pInvuln <= 0) {
        this.eBullets.splice(i, 1);
        this.hitPlayer();
      } else if (!b.grazed && dist < grazeRad && this.pInvuln <= 0) {
        b.grazed = true;
        this.runGraze += 1;
        this.comboTimer = Math.max(this.comboTimer, 180);
        this.addScore(Math.round((100 + thrusterLv * 35) * this.getScoreMultiplier()));
        this.chargeReactor(1);
        this.chargeLaser(2.5);
        this.explosions.push({ x: b.x, y: b.y, size: 8, seed: 2, tick: 0, delay: 0 });
      }
    }
  }

  private hitPlayer(): void {
    // 1. Check Quantum Shield absorb
    if (this.shieldReady) {
      this.shieldReady = false;
      const lv = getPerkStack(this.perks, 'shield');
      this.shieldCooldown = Math.max(840, 1800 - (lv - 1) * 420);
      this.pInvuln = 90;
      this.eBullets = [];
      this.shakeTick = 12;
      this.bombRings.push({ x: this.px, y: this.py, tick: 0 });
      this.texts.push({ x: this.px, y: this.py - 16, text: 'SHIELD BREAK', color: PAL.teal[5], tick: 0 });
      this.audio.bomb();
      return;
    }

    // 2. Normal hit
    this.audio.explode(true);
    this.shakeTick = 18;
    this.explosions.push({ x: this.px, y: this.py, size: 34, seed: 2, tick: 0, delay: 0 });
    this.pLives -= 1;
    this.comboCount = Math.floor(this.comboCount * 0.5);
    this.eBullets = [];

    if (this.pLives > 0) {
      this.px = Math.round(this.logicalW / 2);
      this.py = this.logicalH - 42;
      this.pInvuln = 120;
      return;
    }

    // 3. Check Phoenix Core legendary revive!
    if (getPerkStack(this.perks, 'phoenix') > 0 && !this.phoenixUsed) {
      this.phoenixUsed = true;
      this.pLives = Math.max(2, Math.floor(this.pMaxLives * 0.6));
      this.pBombs = Math.max(this.pBombs, 2);
      this.pInvuln = 180;
      this.trefoilStrikeTick = 54;
      this.screenFlash = 8;
      this.bombRings.push({ x: this.px, y: this.py, tick: 0 });
      this.texts.push({ x: this.logicalW / 2, y: Math.round(this.logicalH * 0.36), text: 'PHOENIX REBIRTH', color: PAL.ochre[5], tick: 0 });
      this.audio.bomb();
      return;
    }

    // 4. Permadeath -> Run Over & Record Entry
    this.isNewScoreRecord = this.score > this.career.bestScore;
    this.isNewWaveRecord = this.waveNum > this.career.bestWave;
    this.runSaved = false;
    this.initialCursor = 0;
    this.phase = 'RUN_OVER';
    this.input.resetTouchLaser();
    this.updateTouchUiVisibility();
  }

  private updatePickups(): void {
    const magnetLv = getPerkStack(this.perks, 'magnet');
    const pullDist = 42 + magnetLv * 45;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.magnetTick >= 0) {
        p.magnetTick += 1;
        const q = Math.min(1, p.magnetTick / 16);
        p.x = p.startX + (this.px - p.startX) * q;
        p.y = p.startY + (this.py - p.startY) * q;
      } else {
        p.y += p.vy;
        if (Math.hypot(p.x - this.px, p.y - this.py) < pullDist) {
          p.magnetTick = 0;
          p.startX = p.x;
          p.startY = p.y;
        }
      }

      if (Math.hypot(p.x - this.px, p.y - this.py) < 13) {
        this.collectPickup(p);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.y > this.logicalH + 16) this.pickups.splice(i, 1);
    }
  }

  private collectPickup(p: Pickup): void {
    this.audio.powerup();
    if (p.kind === 'P') {
      if (this.pPower < 4) {
        this.pPower += 1;
        this.texts.push({ x: this.px, y: this.py - 14, text: 'POWER UP', color: PAL.cream, tick: 0 });
      } else {
        this.addScore(Math.round(2000 * this.getScoreMultiplier()));
        this.texts.push({ x: this.px, y: this.py - 14, text: 'MAX +2000', color: PAL.ochre[5], tick: 0 });
      }
    } else if (p.kind === 'B') {
      this.pBombs = Math.min(6, this.pBombs + 1);
      this.texts.push({ x: this.px, y: this.py - 14, text: 'BOMB +1', color: PAL.red[5], tick: 0 });
    } else if (p.kind === 'M') {
      const bonus = Math.round(2500 * this.getScoreMultiplier());
      this.addScore(bonus);
      this.overdriveTick = 300 + getPerkStack(this.perks, 'magnet') * 180;
      this.texts.push({ x: this.px, y: this.py - 14, text: `STRIPELIF3 +${bonus}`, color: PAL.teal[5], tick: 0 });
    } else if (p.kind === '1') {
      this.pLives = Math.min(this.pMaxLives, this.pLives + 1);
      this.texts.push({ x: this.px, y: this.py - 14, text: '1UP', color: PAL.teal[5], tick: 0 });
    }
  }

  private updateEffects(): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      if (ex.delay > 0) ex.delay -= 1;
      else if (++ex.tick >= 36) this.explosions.splice(i, 1);
    }
    for (let i = this.bombRings.length - 1; i >= 0; i--) {
      if (++this.bombRings[i].tick >= 24) this.bombRings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      if (++this.texts[i].tick >= 36) this.texts.splice(i, 1);
    }
  }

  private addScore(pts: number): void {
    this.score += pts;
    if (this.score > this.topScore) this.topScore = this.score;
  }

  // ==================== RENDERING ====================
  private drawSprite(key: string, cx: number, cy: number, shadow = false): void {
    const r: SpriteRect | undefined = this.assets.sprites[key];
    if (!r) return;
    const dx = Math.round(cx) - Math.floor(r.w / 2);
    const dy = Math.round(cy) - Math.floor(r.h / 2);
    if (shadow) this.bufCtx.drawImage(this.assets.shadowImg, r.x, r.y, r.w, r.h, dx + 7, dy + 10, r.w, r.h);
    this.bufCtx.drawImage(this.assets.spritesImg, r.x, r.y, r.w, r.h, dx, dy, r.w, r.h);
  }

  private renderPlaying(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    const mapImg = this.assets.stageMaps[this.wave.biomeIdx];
    const mh = mapImg.height;

    // Seamless infinite vertical wrapping across map height!
    const maxSrcX = Math.max(0, mapImg.width - w);
    const baseCenterX = Math.round((mapImg.width - w) / 2);
    const srcX = Math.max(0, Math.min(maxSrcX, Math.round(baseCenterX + 14 * Math.sin(this.scrollDist * 0.008))));
    const modScroll = ((Math.floor(this.scrollDist) % mh) + mh) % mh;
    const topSrcY = ((mh - modScroll - h) % mh + mh) % mh;

    if (topSrcY + h <= mh) {
      ctx.drawImage(mapImg, srcX, topSrcY, w, h, 0, 0, w, h);
    } else {
      const part1 = mh - topSrcY;
      const part2 = h - part1;
      ctx.drawImage(mapImg, srcX, topSrcY, w, part1, 0, 0, w, part1);
      ctx.drawImage(mapImg, srcX, 0, w, part2, 0, part1, w, part2);
    }

    // Subtle loop-tier atmosphere tint on Loop 2+
    if (this.wave.loop === 2) {
      ctx.fillStyle = 'rgba(180, 42, 64, 0.11)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.wave.loop >= 3) {
      ctx.fillStyle = this.wave.loop % 2 === 1 ? 'rgba(10, 140, 195, 0.12)' : 'rgba(195, 110, 20, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }

    if (this.wave.sparkleOcean) {
      ctx.fillStyle = PAL.sea[5];
      for (let i = 0; i < 24; i++) {
        if ((i + (this.tickCount >> 3)) % 4 === 0) {
          ctx.fillRect((i * 53 + (this.tickCount >> 3)) % w, (i * 71 + Math.floor(this.scrollDist * 0.6)) % h, 2 + (i % 3), 1);
        }
      }
    }

    // Persistent scrolling blast craters
    for (const c of this.craters) {
      const cy = Math.round(h - (c.worldY - this.scrollDist));
      if (cy < -16 || cy > h + 16) continue;
      ctx.fillStyle = PAL.olive[0];
      ctx.fillRect(c.x - 9, cy - 7, 18, 14);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(c.x - 6, cy - 5, 12, 10);
      ctx.fillStyle = PAL.red[(this.tickCount >> 3) % 3];
      ctx.fillRect(c.x - 3, cy - 2, 2, 2);
      ctx.fillRect(c.x + 2, cy + 1, 2, 2);
    }

    // Ground enemies
    for (const e of this.enemies) {
      if (e.kind !== 'truck' && e.kind !== 'turret') continue;
      const angIdx = ((Math.round((Math.atan2(this.py - e.y, this.px - e.x) * 16) / Math.PI) % 32) + 32) % 32;
      this.drawSprite(e.kind === 'truck' ? `truck_${e.truckKind}_${angIdx}` : `turret_${angIdx}`, e.x, e.y, false);
    }

    // Pickups
    for (const p of this.pickups) {
      this.drawSprite(`pickup_${p.kind}_${(this.tickCount >> 3) % 2}`, p.x, p.y, false);
    }

    // Air enemies & Boss
    for (const e of this.enemies) {
      if (e.kind === 'truck' || e.kind === 'turret') continue;
      if (e.kind === 'manta') {
        const b = Math.round(Math.cos(e.age * 0.028) * Math.sign(e.sway || 1));
        this.drawSprite(`manta_${e.palette}_${b}`, e.x, e.y, true);
      } else if (e.kind === 'gunship') {
        this.drawSprite(`gunship_${e.palette === 'crimson' ? 'crimson' : 'slate'}_${(this.tickCount >> 3) % 2}`, e.x, e.y, true);
      } else if (e.kind === 'boss') {
        this.drawSprite(`${e.bossVariant ?? 'cruiser'}_${(this.tickCount >> 2) % 16}`, e.x, e.y, true);
      }
      if (e.hitFlash > 0) {
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(Math.round(e.x) - 2, Math.round(e.y), 5, 1);
        ctx.fillRect(Math.round(e.x), Math.round(e.y) - 2, 1, 5);
      }
    }

    // Player bullets
    for (const b of this.pBullets) {
      const u = Math.round(b.x);
      const v = Math.round(b.y);
      if (b.kind === 'missile') {
        ctx.fillStyle = PAL.teal[4];
        ctx.fillRect(u - 1, v - 3, 3, 6);
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(u, v - 3, 1, 2);
      } else if (b.kind === 'drone') {
        ctx.fillStyle = '#55dcff';
        ctx.fillRect(u - 1, v - 3, 2, 6);
      } else if (b.kind === 'shrapnel') {
        ctx.fillStyle = PAL.ochre[5];
        ctx.fillRect(u - 1, v - 1, 3, 3);
      } else {
        const col = this.overdriveTick > 0 ? PAL.teal : b.kind === 'main' ? PAL.red : PAL.ochre;
        ctx.fillStyle = col[2];
        ctx.fillRect(u - 1, v - 2, 3, 7);
        ctx.fillStyle = col[5];
        ctx.fillRect(u, v - 2, 2, 5);
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(u, v - 2, 1, 2);
      }
    }

    // Twin Blue Plasma Laser
    if (this.pLaserActive) {
      const extraW = getPerkStack(this.perks, 'plasma') * 2;
      for (const s of [-4, 4]) {
        const lx = Math.round(this.px + s);
        ctx.fillStyle = '#0b73da';
        ctx.fillRect(lx - 2 - extraW, 0, 4 + extraW * 2, this.py - 11);
        ctx.fillStyle = '#55dcff';
        ctx.fillRect(lx - 1 - Math.floor(extraW / 2), 0, 2 + extraW, this.py - 11);
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(lx, 0, 1, this.py - 11);
      }
    }

    // Orbiting Wingman Drones
    if (getPerkStack(this.perks, 'drones') > 0) {
      for (const s of [-1, 1]) {
        const dx = Math.round(this.px + s * 21);
        const dy = Math.round(this.py + 5 + Math.sin(this.tickCount * 0.1 + s) * 2);
        ctx.fillStyle = PAL.ink;
        ctx.fillRect(dx - 4, dy - 3, 8, 6);
        ctx.fillStyle = s < 0 ? '#e6ead6' : '#55dcff';
        ctx.fillRect(dx - 3, dy - 2, 6, 4);
        ctx.fillStyle = '#1464dc';
        ctx.fillRect(dx - 1, dy - 3, 2, 2);
      }
    }

    // Player Falcon & Quantum Shield
    if (this.pInvuln <= 0 || Math.floor(this.pInvuln / 4) % 2 === 0) {
      this.drawSprite(`falcon_${this.pBank}_${(this.tickCount >> 2) % 4}`, this.px, this.py, true);
      if (this.shieldReady) {
        ctx.strokeStyle = this.tickCount % 16 < 8 ? '#55dcff' : '#d6ffeb';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(Math.round(this.px), Math.round(this.py), 19, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Enemy bullets
    for (const b of this.eBullets) {
      const u = Math.round(b.x);
      const v = Math.round(b.y);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(u - 3, v - 3, 6, 6);
      ctx.fillStyle = b.kind === 1 ? PAL.ochre[4] : PAL.red[3];
      ctx.fillRect(u - 2, v - 2, 4, 4);
      ctx.fillStyle = PAL.ochre[5];
      ctx.fillRect(u - 1, v - 1, 2, 2);
      ctx.fillStyle = PAL.cream;
      ctx.fillRect(u - 1, v - 1, 1, 1);
    }

    // Explosions
    for (const ex of this.explosions) {
      if (ex.delay > 0) continue;
      this.drawSprite(`fire_${ex.size}_${ex.seed}_${Math.min(17, Math.floor(ex.tick / 2))}`, ex.x, ex.y - ex.tick * 0.25, false);
    }

    // Trefoil Bomb Overdrive + 3-Stripes Sweep
    const beat = this.audio.getBeatInfo();
    if (this.trefoilStrikeTick > 0) {
      const sweepX = -60 + (1 - this.trefoilStrikeTick / 54) * (w + 160);
      ctx.save();
      for (let s = 0; s < 3; s++) {
        const ox = sweepX + s * 22;
        ctx.fillStyle = 'rgba(20, 100, 220, 0.55)';
        ctx.beginPath();
        ctx.moveTo(ox, 0); ctx.lineTo(ox + 12, 0); ctx.lineTo(ox - 58, h); ctx.lineTo(ox - 70, h);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#55dcff';
        ctx.beginPath();
        ctx.moveTo(ox + 4, 0); ctx.lineTo(ox + 8, 0); ctx.lineTo(ox - 62, h); ctx.lineTo(ox - 66, h);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = Math.min(1, this.trefoilStrikeTick / 16) * (0.78 + beat.pulse * 0.22);
      this.drawSprite(`trefoil_crest_${(this.tickCount >> 2) % 4}`, w / 2, Math.round(h * 0.44), false);
      ctx.restore();
    }

    // Expanding triple rings
    for (const ring of this.bombRings) {
      const rad = 14 + ring.tick * 12;
      [PAL.teal[5], PAL.teal[3], PAL.cream].forEach((col, k) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = k === 2 ? 2 : 1;
        ctx.beginPath();
        ctx.arc(Math.round(ring.x), Math.round(ring.y), Math.max(2, rad - k * 4), 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    // Floating texts
    for (const ft of this.texts) {
      drawType5(ctx, ft.x, Math.max(26, ft.y - ft.tick * 0.5 - 4), ft.text, ft.color, { anchor: 'c' });
    }

    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 253, 215, ${this.screenFlash / 8})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.waveTick < 110) {
      drawType5(ctx, w / 2, Math.round(h * 0.34), this.wave.title, PAL.goldTitle, { anchor: 'c', bold: 1 });
      drawType5(ctx, w / 2, Math.round(h * 0.41), this.wave.subtitle, PAL.cream, { anchor: 'c' });
    }

    if (this.bossWarningTick > 0 && Math.floor(this.bossWarningTick / 8) % 2 === 0) {
      drawType5(ctx, w / 2, Math.round(h * 0.42), '>  INCOMING  <', PAL.ochre[5], { anchor: 'c', bold: 1 });
    }

    if (this.activeBoss) {
      const barW = Math.min(180, w - 60);
      const bx = Math.round((w - barW) / 2);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx - 1, 35, barW + 2, 5);
      const fillW = Math.max(0, Math.round((this.activeBoss.hp / this.activeBoss.maxHp) * barW));
      ctx.fillStyle = PAL.red[3];
      ctx.fillRect(bx, 36, fillW, 3);
      ctx.fillStyle = PAL.ochre[5];
      ctx.fillRect(bx, 36, fillW, 1);
    }

    this.renderHud(beat);
  }

  private renderHud(beat: BeatInfo): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    const leftX = Math.round(w * 0.16);
    const rightX = Math.round(w * 0.84);

    drawType5(ctx, leftX, 6, '1P', PAL.redTitle, { anchor: 'c', spacing: 2, bold: 1 });
    drawType5(ctx, leftX, 15, String(this.score).padStart(7, '0'), PAL.ochre[5], { anchor: 'c', spacing: 1, bold: 1 });

    drawType5(ctx, w / 2, 6, 'TOP', PAL.redTitle, { anchor: 'c', spacing: 2, bold: 1 });
    drawType5(ctx, w / 2, 15, String(this.topScore).padStart(7, '0'), PAL.ochre[5], { anchor: 'c', spacing: 1, bold: 1 });

    drawType5(ctx, rightX, 6, `WAVE`, PAL.teal[5], { anchor: 'c', spacing: 1, bold: 1 });
    drawType5(ctx, rightX, 15, `${String(this.waveNum).padStart(2, '0')} L${this.wave.loop}`, PAL.cream, { anchor: 'c', bold: 1 });

    this.drawSprite('trefoil_hud', w / 2 - 12, 29, false);
    this.drawThreeStripesMeter(w / 2 + 4, 34, beat);

    // Combo badge
    if (this.comboCount >= 2) {
      drawType5(ctx, leftX, 34, `X${(1 + Math.min(this.getMaxComboBonus(), this.comboCount * 0.1)).toFixed(1)}`, PAL.teal[5], { anchor: 'c' });
    }

    // Lives mini-jets
    for (let j = 0; j < Math.max(0, this.pLives - 1); j++) {
      const lx = 16 + 10 * j;
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(lx - 4, 24, 8, 7);
      ctx.fillStyle = PAL.slate[5];
      ctx.fillRect(lx - 3, 25, 6, 4);
      ctx.fillStyle = PAL.red[3];
      ctx.fillRect(lx, 24, 1, 5);
    }

    // Originals Blue Bomb badges
    const bombY = h - 20;
    const pulseOn = beat.pulse > 0.55;
    for (let j = 0; j < this.pBombs; j++) {
      const bx = 14 + 13 * j;
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx, bombY, 12, 13);
      ctx.fillStyle = pulseOn ? '#55dcff' : '#1464dc';
      ctx.fillRect(bx, bombY, 11, 12);
      ctx.fillStyle = '#0b3d91';
      ctx.fillRect(bx + 1, bombY + 1, 9, 10);
      ctx.fillStyle = PAL.cream;
      ctx.fillRect(bx + 2, bombY + 2, 1, 2);
      ctx.fillRect(bx + 4, bombY + 2, 1, 2);
      ctx.fillRect(bx + 6, bombY + 2, 1, 2);
      drawType5(ctx, bx + 6, bombY + 4, 'B', PAL.cream, { anchor: 'c' });
    }

    drawType5(ctx, w - 12, h - 17, this.wave.sectorCode, PAL.cream, { anchor: 'r' });

    // Segmented Pixel Laser Energy Bar (bottom-center)
    const barW = 68;
    const bx = Math.round((w - barW) / 2);
    const by = h - 14;
    const fillW = Math.round((this.laserEnergy / 100) * barW);
    const lbl = this.laserDepleted ? 'CHARGE' : 'LSR';
    const lblCol = this.laserDepleted ? (this.tickCount % 20 < 10 ? '#ff6530' : '#fff19c') : '#55dcff';
    drawType5(ctx, w / 2, by - 9, lbl, lblCol, { anchor: 'c' });
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
    ctx.fillStyle = '#1e2935';
    ctx.fillRect(bx, by, barW, 5);
    if (fillW > 0) {
      const barCol = this.laserDepleted
        ? this.tickCount % 16 < 8 ? '#ff6530' : '#a21e25'
        : this.laserEnergy >= 99
          ? '#fffdd7'
          : '#55dcff';
      ctx.fillStyle = barCol;
      ctx.fillRect(bx, by, fillW, 5);
      ctx.fillStyle = this.laserDepleted ? '#ffa050' : '#1464dc';
      ctx.fillRect(bx, by + 3, fillW, 2);
    }
    // 50% unlock notch + segment ticks
    ctx.fillStyle = PAL.ink;
    for (let sx = 1; sx < 4; sx++) {
      ctx.fillRect(bx + Math.round((barW * sx) / 4), by, 1, 5);
    }
    ctx.fillStyle = PAL.cream;
    ctx.fillRect(bx + Math.round(barW / 2), by - 1, 1, 1);

    if (this.overdriveTick > 0) {
      const obY = h - 30;
      drawType5(ctx, w / 2, obY - 9, 'OVERDRIVE', PAL.teal[5], { anchor: 'c' });
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx - 1, obY - 1, barW + 2, 5);
      ctx.fillStyle = '#55dcff';
      ctx.fillRect(bx, obY, Math.min(barW, Math.round((this.overdriveTick / 300) * barW)), 3);
    }
  }

  private drawThreeStripesMeter(x: number, baseY: number, beat: BeatInfo): void {
    const ctx = this.bufCtx;
    const heights = [
      Math.max(2, Math.round(3 + beat.pulse * 7)),
      Math.max(2, Math.round(3 + beat.subPulse * 7)),
      Math.max(2, Math.round(3 + (beat.barBeat === 0 ? beat.pulse : beat.subPulse * 0.7) * 7)),
    ];
    for (let i = 0; i < 3; i++) {
      const bh = heights[i];
      ctx.fillStyle = beat.barBeat === 0 && beat.pulse > 0.5 ? PAL.ochre[5] : i === 1 ? '#55dcff' : '#1464dc';
      ctx.fillRect(Math.round(x + i * 4), Math.round(baseY - bh), 3, bh);
    }
  }

  // ==================== PAUSED ====================
  private updatePaused(inp: InputState): void {
    if (inp.pausePressed) {
      this.phase = 'PLAYING';
      this.updateTouchUiVisibility();
      this.audio.tick();
      return;
    }
    if (inp.upPressed || inp.downPressed) {
      this.pauseMenuIdx = (this.pauseMenuIdx + 1) % 3;
      this.audio.tick();
    }
    if (inp.confirmPressed || inp.pointerTap) {
      if (this.pauseMenuIdx === 0) {
        this.phase = 'PLAYING';
        this.updateTouchUiVisibility();
      } else if (this.pauseMenuIdx === 1) {
        this.settings.crt = !this.settings.crt;
        saveSettings(this.settings);
        this.applyCrtOverlay();
      } else {
        this.input.resetTouchLaser();
        this.phase = 'TITLE';
        this.updateTouchUiVisibility();
      }
      this.audio.tick();
    }
  }

  private renderPauseOverlay(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = 'rgba(6, 9, 21, 0.72)';
    ctx.fillRect(0, 0, w, h);
    drawType5(ctx, w / 2, h / 2 - 36, 'PAUSED', PAL.ochre[5], { anchor: 'c', scale: 2 });
    ['RESUME', `CRT SCAN: ${this.settings.crt ? 'ON' : 'OFF'}`, 'EXIT TO TITLE'].forEach((o, i) => {
      const sel = i === this.pauseMenuIdx;
      drawType5(ctx, w / 2, h / 2 - 4 + i * 16, sel ? `> ${o} <` : o, sel ? PAL.cream : PAL.silver, { anchor: 'c' });
    });
  }

  // ==================== RUN OVER & RECORD SAVE ====================
  private updateRunOver(inp: InputState): void {
    if (inp.upPressed) {
      this.initials[this.initialCursor] = (this.initials[this.initialCursor] + 1) % LETTERS.length;
      this.audio.tick();
    }
    if (inp.downPressed) {
      this.initials[this.initialCursor] = (this.initials[this.initialCursor] + LETTERS.length - 1) % LETTERS.length;
      this.audio.tick();
    }
    if (inp.rightPressed) {
      this.initialCursor = (this.initialCursor + 1) % 3;
      this.audio.tick();
    }
    if (inp.leftPressed) {
      this.initialCursor = (this.initialCursor + 2) % 3;
      this.audio.tick();
    }
    if (inp.confirmPressed || inp.pointerTap) {
      if (!this.runSaved) {
        const name = this.initials.map((i) => LETTERS[i]).join('');
        const res = recordRunStats({
          name,
          score: this.score,
          wave: this.waveNum,
          sector: this.wave.sector,
          kills: this.runKills,
          maxCombo: this.maxCombo,
          difficulty: this.settings.difficulty,
          perks: getTotalPerkCount(this.perks),
        });
        this.highScores = res.highScores;
        this.career = res.career;
        this.topScore = this.highScores[0]?.score ?? this.topScore;
        this.runSaved = true;
      }
      this.phase = 'HI_SCORES';
      this.audio.powerup();
    }
  }

  private renderRunOver(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);

    drawType5(ctx, w / 2, 18, 'RUN OVER', PAL.redTitle, { anchor: 'c', scale: 2 });
    if (this.isNewScoreRecord || this.isNewWaveRecord) {
      drawType5(ctx, w / 2, 38, 'NEW RECORD!', PAL.ochre[5], { anchor: 'c', bold: 1 });
    }
    drawType5(ctx, w / 2, 54, `SCORE  ${String(this.score).padStart(7, '0')}`, PAL.ochre[5], { anchor: 'c' });
    drawType5(ctx, w / 2, 68, `WAVE ${this.waveNum}  S${this.wave.sector}  L${this.wave.loop}`, PAL.teal[5], { anchor: 'c' });
    drawType5(ctx, w / 2, 82, `KILLS ${this.runKills}  COMBO ${this.maxCombo}  GRZ ${this.runGraze}`, PAL.cream, { anchor: 'c' });
    drawType5(ctx, w / 2, 102, 'CALLSIGN', PAL.silver, { anchor: 'c' });

    for (let i = 0; i < 3; i++) {
      const lx = w / 2 + (i - 1) * 24;
      const sel = i === this.initialCursor;
      drawType5(ctx, lx, 116, LETTERS[this.initials[i]], sel ? PAL.ochre[5] : PAL.silver, { anchor: 'c', scale: 2 });
      if (sel) {
        ctx.fillStyle = PAL.teal[5];
        ctx.fillRect(lx - 6, 134, 12, 2);
      }
    }

    this.drawSprite('logo_pmi', 38, h - 42, false);
    this.drawSprite('logo_su', w - 38, h - 42, false);
    drawType5(ctx, w / 2, h - 20, 'FIRE / TAP TO SAVE RECORD', PAL.cream, { anchor: 'c' });
  }
}
