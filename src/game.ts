import { GameAssets, SpriteRect } from './assets';
import { ArcadeAudio, BeatInfo } from './audio';
import { InputController, InputState } from './input';
import { PAL } from './palette';
import { drawType5 } from './pixelFont';
import { BossVariant, EnemyKind, PickupKind, STAGES, StageConfig, WaveEvent } from './stages';
import {
  AspectMode,
  DifficultyMode,
  GameSettings,
  HighScoreEntry,
  getTopScore,
  loadHighScores,
  saveHighScore,
  saveSettings,
} from './storage';

type GamePhase = 'TITLE' | 'HI_SCORES' | 'PLAYING' | 'PAUSED' | 'STAGE_CLEAR' | 'CONTINUE' | 'NAME_ENTRY' | 'VICTORY';

interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'main' | 'spread' | 'missile';
  dmg: number;
}

interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: number;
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
  mapY: number;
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

  private credits = 3;
  private score = 0;
  private topScore = getTopScore();
  private highScores: HighScoreEntry[] = loadHighScores();
  private stageIdx = 0;
  private stageTick = 0;
  private mapScrollY = 0;
  private nextWaveIdx = 0;
  private scheduledSpawns: Array<{ atTick: number; fn: () => void }> = [];

  // Player state
  private px = 160;
  private py = 190;
  private pBank: -1 | 0 | 1 = 0;
  private pLives = 3;
  private pBombs = 3;
  private pPower = 1;
  private pInvuln = 0;
  private pFireCd = 0;
  private pMissileCd = 0;
  private pLaserActive = false;
  private overdriveTick = 0;
  private trefoilStrikeTick = 0;
  private manualOpen = false;
  private briefingShown = false;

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

  // Transition timers
  private stageClearTick = 0;
  private continueTimer = 9;
  private continueTick = 0;
  private initials = [15, 0, 1]; // P A B
  private initialCursor = 0;
  private victoryTick = 0;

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

    this.applyViewport();
    this.applyCrtOverlay();
    this.bindManualModal();
    window.addEventListener('resize', () => this.applyViewport());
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
      if (e.target === modal) {
        this.setManualOpen(false);
      }
    });
  }

  private setManualOpen(open: boolean): void {
    this.manualOpen = open;
    const modal = document.getElementById('manual-modal');
    if (modal) modal.classList.toggle('hidden', !open);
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

    const scale = Math.max(1, Math.min(vw / this.logicalW, vh / this.logicalH));
    const sideReserved = vw >= 1020 && vh >= 520 ? 316 : 16;
    const availW = Math.max(240, vw - sideReserved);
    const fitScale = Math.max(1, Math.min(availW / this.logicalW, (vh - 16) / this.logicalH));
    const finalScale = Math.min(scale, fitScale);
    const displayW = Math.floor(this.logicalW * finalScale);
    const displayH = Math.floor(this.logicalH * finalScale);
    this.canvas.width = displayW;
    this.canvas.height = displayH;
    this.canvas.style.width = `${displayW}px`;
    this.canvas.style.height = `${displayH}px`;
    this.ctx.imageSmoothingEnabled = false;

    const touchUi = document.getElementById('touch-ui');
    if (touchUi) {
      const showTouch =
        this.phase === 'PLAYING' &&
        (this.input.isTouchActive() || window.matchMedia('(pointer: coarse)').matches);
      touchUi.classList.toggle('hidden', !showTouch);
    }
  }

  private applyCrtOverlay(): void {
    const el = document.getElementById('crt-overlay');
    if (el) el.classList.toggle('off', !this.settings.crt);
  }

  private updateTouchUiVisibility(): void {
    const touchUi = document.getElementById('touch-ui');
    if (!touchUi) return;
    const show =
      this.phase === 'PLAYING' &&
      (this.input.isTouchActive() || window.matchMedia('(pointer: coarse)').matches);
    touchUi.classList.toggle('hidden', !show);
  }

  public step(): void {
    this.tickCount += 1;
    const inp = this.input.poll(this.settings.autoFire);

    if (inp.coinPressed) {
      this.credits = Math.min(99, this.credits + 1);
      this.audio.coin();
    }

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
      else if (this.phase === 'STAGE_CLEAR') this.renderStageClear();
      else if (this.phase === 'VICTORY') this.renderVictory();
      else this.renderPlaying();
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.drawImage(this.bufCanvas, 0, 0, this.canvas.width, this.canvas.height);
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
      case 'PAUSED':
        this.updatePaused(inp);
        this.renderPlaying();
        this.renderPauseOverlay();
        break;
      case 'STAGE_CLEAR':
        this.updateStageClear(inp);
        this.renderStageClear();
        break;
      case 'CONTINUE':
        this.updateContinue(inp);
        this.renderPlaying();
        this.renderContinueOverlay();
        break;
      case 'NAME_ENTRY':
        this.updateNameEntry(inp);
        this.renderNameEntry();
        break;
      case 'VICTORY':
        this.updateVictory(inp);
        this.renderVictory();
        break;
    }

    this.ctx.imageSmoothingEnabled = false;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const sx = this.shakeTick > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    const sy = this.shakeTick > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    if (this.shakeTick > 0) this.shakeTick -= 1;
    this.ctx.drawImage(this.bufCanvas, sx, sy, this.canvas.width, this.canvas.height);
  }

  // ==================== TITLE ====================
  private updateTitle(inp: InputState): void {
    const MENU_COUNT = 7;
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
      const next = order[(order.indexOf(this.settings.aspect) + 1) % order.length];
      this.settings.aspect = next;
      saveSettings(this.settings);
      this.applyViewport();
    };

    const toggleDiff = () => {
      const next: DifficultyMode = this.settings.difficulty === 'normal' ? 'ace' : 'normal';
      this.settings.difficulty = next;
      saveSettings(this.settings);
    };

    if (inp.leftPressed || inp.rightPressed) {
      if (this.titleMenuIdx === 3) {
        toggleDiff();
        this.audio.tick();
      } else if (this.titleMenuIdx === 4) {
        cycleAspect();
        this.audio.tick();
      } else if (this.titleMenuIdx === 5) {
        this.settings.crt = !this.settings.crt;
        saveSettings(this.settings);
        this.applyCrtOverlay();
        this.audio.tick();
      } else if (this.titleMenuIdx === 6) {
        this.settings.muted = !this.settings.muted;
        saveSettings(this.settings);
        this.audio.setMuted(this.settings.muted);
      }
    }

    if (inp.pointerTap) {
      const tapY = inp.pointerTap.y;
      const menuStart = Math.round(this.logicalH * 0.47);
      const rowH = 12;
      const idx = Math.floor((tapY - menuStart + 4) / rowH);
      if (idx >= 0 && idx < MENU_COUNT) {
        this.titleMenuIdx = idx;
      } else {
        this.startNewCampaign();
        return;
      }
    }

    if (inp.confirmPressed || inp.pointerTap) {
      if (this.titleMenuIdx === 0) {
        this.startNewCampaign();
      } else if (this.titleMenuIdx === 1) {
        this.setManualOpen(true);
        this.audio.tick();
      } else if (this.titleMenuIdx === 2) {
        this.phase = 'HI_SCORES';
        this.audio.tick();
      } else if (this.titleMenuIdx === 3) {
        toggleDiff();
        this.audio.tick();
      } else if (this.titleMenuIdx === 4) {
        cycleAspect();
        this.audio.tick();
      } else if (this.titleMenuIdx === 5) {
        this.settings.crt = !this.settings.crt;
        saveSettings(this.settings);
        this.applyCrtOverlay();
        this.audio.tick();
      } else if (this.titleMenuIdx === 6) {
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

    // Subtle arcade grid + 87.5 BPM Three-Stripes diagonal ribbons
    const beat = this.audio.getBeatInfo();
    ctx.fillStyle = '#0e1229';
    for (let y = (this.tickCount >> 1) % 16; y < h; y += 16) {
      ctx.fillRect(0, y, w, 1);
    }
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

    // Title logo or pixel header
    if (this.assets.titleLogo) {
      const targetW = Math.min(w - 24, 210);
      const targetH = Math.round((targetW / this.assets.titleLogo.width) * this.assets.titleLogo.height);
      ctx.drawImage(this.assets.titleLogo, Math.round((w - targetW) / 2), 20, targetW, targetH);
    } else {
      drawType5(ctx, w / 2, 26, 'PABLOGOT', PAL.goldTitle, { scale: 3, anchor: 'c' });
      drawType5(ctx, w / 2, 52, 'RARDEN', PAL.redTitle, { scale: 3, anchor: 'c' });
    }

    drawType5(ctx, w / 2, Math.round(h * 0.36), 'ORIGINALS // STRIPELIF3', PAL.teal[5], {
      anchor: 'c',
      scale: 1,
    });
    this.drawSprite('trefoil_badge', w / 2 - 46, Math.round(h * 0.43), false);
    this.drawSprite('logo_pmi', 34, h - 46, false);
    this.drawSprite('logo_su', w - 34, h - 46, false);
    this.drawThreeStripesMeter(w / 2 + 72, Math.round(h * 0.36) + 6, beat);

    // Animated falcon preview
    const flame = (this.tickCount >> 2) % 4;
    this.drawSprite(`falcon_0_${flame}`, w / 2, Math.round(h * 0.43), false);

    const items = [
      'START MISSION',
      'SKILLS / MANUAL',
      'HI-SCORE TABLE',
      `MODE: ${this.settings.difficulty.toUpperCase()}`,
      `SCREEN: ${this.settings.aspect.toUpperCase()}`,
      `CRT SCAN: ${this.settings.crt ? 'ON' : 'OFF'}`,
      `AUDIO: ${this.settings.muted ? 'MUTE' : 'ON'}`,
    ];

    const menuY = Math.round(h * 0.47);
    items.forEach((label, i) => {
      const selected = i === this.titleMenuIdx;
      const y = menuY + i * 12;
      if (selected) {
        drawType5(ctx, w / 2 - 72, y, '>', PAL.ochre[5], { anchor: 'l' });
      }
      drawType5(ctx, w / 2, y, label, selected ? PAL.cream : PAL.silver, {
        anchor: 'c',
        bold: selected ? 1 : 0,
      });
    });

    drawType5(ctx, w / 2, h - 28, `CREDIT ${String(this.credits).padStart(2, '0')}  //  5:COIN  V1.4`, PAL.ochre[5], {
      anchor: 'c',
    });
    drawType5(ctx, w / 2, h - 15, 'WASD/DRAG  J:FIRE  K:LASER  L:BOMB', PAL.gray, {
      anchor: 'c',
    });
  }

  // ==================== HI-SCORES ====================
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

    drawType5(ctx, w / 2, 22, 'TOP PILOTS // HI-SCORE', PAL.goldTitle, { anchor: 'c', scale: 1, bold: 1 });
    ctx.fillStyle = '#483181';
    ctx.fillRect(20, 36, w - 40, 1);

    this.highScores.forEach((entry, idx) => {
      const y = 48 + idx * 18;
      const col = idx === 0 ? PAL.ochre[5] : idx < 3 ? PAL.teal[5] : PAL.cream;
      drawType5(ctx, 26, y, `${idx + 1}.`, col);
      drawType5(ctx, 54, y, entry.name, col, { bold: 1 });
      drawType5(ctx, w / 2 + 10, y, String(entry.score).padStart(7, '0'), col, { anchor: 'c' });
      drawType5(ctx, w - 26, y, entry.stage, PAL.silver, { anchor: 'r' });
    });

    drawType5(ctx, w / 2, h - 22, 'PRESS FIRE OR TAP TO RETURN', PAL.ochre[5], { anchor: 'c' });
  }

  // ==================== CAMPAIGN START ====================
  private startNewCampaign(): void {
    if (this.credits <= 0) this.credits = 1;
    this.credits -= 1;
    this.score = 0;
    this.pLives = 3;
    this.pBombs = 3;
    this.pPower = 1;
    this.stageIdx = 0;
    this.audio.coin();
    this.startStage(0);
    if (!this.briefingShown) {
      this.briefingShown = true;
      this.setManualOpen(true);
    }
  }

  private startStage(idx: number): void {
    this.stageIdx = idx;
    const stage = STAGES[idx];
    this.stageTick = 0;
    this.mapScrollY = stage.mapHeight - this.logicalH;
    this.nextWaveIdx = 0;
    this.scheduledSpawns = [];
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
    this.phase = 'PLAYING';
    this.updateTouchUiVisibility();
  }

  // ==================== PLAYING ====================
  private get currentStage(): StageConfig {
    return STAGES[this.stageIdx];
  }

  private updatePlaying(inp: InputState): void {
    if (inp.pausePressed) {
      this.phase = 'PAUSED';
      this.pauseMenuIdx = 0;
      this.updateTouchUiVisibility();
      this.audio.tick();
      return;
    }

    const stage = this.currentStage;
    this.stageTick += 1;

    // Scroll map until boss arena
    if (!this.activeBoss) {
      this.mapScrollY = Math.max(0, this.mapScrollY - stage.scrollSpeed);
    }

    // Player movement
    const moveSpeed = inp.laser ? 1.85 : 2.65;
    let moveX = inp.dx * moveSpeed + inp.dragDeltaX;
    const moveY = inp.dy * moveSpeed + inp.dragDeltaY;

    this.px = Math.max(18, Math.min(this.logicalW - 18, this.px + moveX));
    this.py = Math.max(38, Math.min(this.logicalH - 22, this.py + moveY));

    if (moveX < -0.5) this.pBank = -1;
    else if (moveX > 0.5) this.pBank = 1;
    else this.pBank = 0;

    if (this.pInvuln > 0) this.pInvuln -= 1;
    if (this.screenFlash > 0) this.screenFlash -= 1;
    if (this.bossWarningTick > 0) this.bossWarningTick -= 1;
    if (this.overdriveTick > 0) this.overdriveTick -= 1;
    if (this.trefoilStrikeTick > 0) this.trefoilStrikeTick -= 1;

    const beat = this.audio.getBeatInfo();
    if (beat.justDropped) {
      this.screenFlash = Math.max(this.screenFlash, 4);
    }

    // Weapons
    this.pLaserActive = inp.laser;
    if (this.pFireCd > 0) this.pFireCd -= 1;
    if (this.pMissileCd > 0) this.pMissileCd -= 1;

    if (inp.laser) {
      this.audio.laser();
      if (this.stageTick % 3 === 0) {
        this.applyLaserDamage();
      }
    } else if (inp.fire && this.pFireCd <= 0) {
      this.fireMainWeapon();
      this.pFireCd = this.overdriveTick > 0 ? 4 : 6;
    }

    if (this.pPower >= 3 && (inp.fire || inp.laser) && this.pMissileCd <= 0) {
      this.fireHomingMissiles();
      this.pMissileCd = this.pPower >= 4 ? 20 : 30;
    }

    if (inp.bombPressed && this.pBombs > 0) {
      this.triggerBomb();
    }

    // Spawn waves
    const sec = this.stageTick / 60;
    while (this.nextWaveIdx < stage.waves.length && stage.waves[this.nextWaveIdx].atSec <= sec) {
      this.triggerWave(stage.waves[this.nextWaveIdx]);
      this.nextWaveIdx += 1;
    }

    for (let i = this.scheduledSpawns.length - 1; i >= 0; i--) {
      if (this.scheduledSpawns[i].atTick <= this.stageTick) {
        this.scheduledSpawns[i].fn();
        this.scheduledSpawns.splice(i, 1);
      }
    }

    this.updatePlayerBullets();
    this.updateEnemies();
    this.updateEnemyBullets();
    this.updatePickups();
    this.updateEffects();
  }

  private fireMainWeapon(): void {
    this.audio.shoot();
    const x = this.px;
    const y = this.py;
    // Lv 1: Twin forward
    for (const s of [-1, 1]) {
      this.pBullets.push({ x: x + s * 5, y: y - 13, vx: s * 0.14, vy: -5.2, kind: 'main', dmg: 1 });
    }
    if (this.pPower >= 2) {
      for (const s of [-1, 1]) {
        this.pBullets.push({ x: x + s * 11, y: y - 6, vx: s * 1.15, vy: -4.4, kind: 'spread', dmg: 1 });
      }
    }
    if (this.pPower >= 3) {
      this.pBullets.push({ x, y: y - 16, vx: 0, vy: -5.5, kind: 'main', dmg: 1 });
    }
    if (this.pPower >= 4) {
      for (const s of [-1, 1]) {
        this.pBullets.push({ x: x + s * 14, y: y - 2, vx: s * 2.0, vy: -3.8, kind: 'spread', dmg: 1 });
      }
    }
  }

  private fireHomingMissiles(): void {
    for (const s of [-1, 1]) {
      this.pBullets.push({ x: this.px + s * 12, y: this.py + 2, vx: s * 0.9, vy: -2.8, kind: 'missile', dmg: 2 });
    }
  }

  private applyLaserDamage(): void {
    const beamX1 = this.px - 4;
    const beamX2 = this.px + 4;
    const dmg = this.pPower >= 3 ? 2 : 1;
    for (const e of [...this.enemies]) {
      if (e.dead || e.y < 0 || e.y > this.py - 8) continue;
      const hitW = e.kind === 'boss' ? 48 : e.kind === 'gunship' ? 22 : 14;
      if (Math.abs(e.x - beamX1) < hitW || Math.abs(e.x - beamX2) < hitW) {
        this.damageEnemy(e, dmg, e.x, e.y + 8);
      }
    }
  }

  private triggerBomb(): void {
    this.pBombs -= 1;
    this.pInvuln = Math.max(this.pInvuln, 75);
    this.screenFlash = 7;
    this.shakeTick = 22;
    this.trefoilStrikeTick = 54;
    this.audio.bomb();
    this.bombRings.push({ x: this.px, y: this.py, tick: 0 });
    this.texts.push({ x: this.logicalW / 2, y: Math.round(this.logicalH * 0.28), text: 'STRIPELIF3 // OVERDRIVE', color: PAL.teal[5], tick: 0 });

    // Clear enemy bullets into bonus points
    const cleared = this.eBullets.length;
    if (cleared > 0) {
      this.addScore(cleared * 50);
      this.eBullets = [];
    }

    // 12 radial chain fireballs like bay04.py
    for (let q = 0; q < 12; q++) {
      const dist = 42 + (q % 4) * 26;
      const ang = q * 2.4;
      this.explosions.push({
        x: this.px + Math.cos(ang) * dist,
        y: this.py + Math.sin(ang) * dist * 0.74,
        size: (q % 2 === 0 ? 22 : 16),
        seed: (q % 3) as 0 | 1 | 2,
        tick: 0,
        delay: Math.floor(dist * 0.08),
      });
    }

    for (const e of [...this.enemies]) {
      if (e.y > 4 && e.y < this.logicalH) {
        this.damageEnemy(e, e.kind === 'boss' ? 28 : 999, e.x, e.y);
      }
    }
  }

  private triggerWave(w: WaveEvent): void {
    const count = w.count ?? 1;
    const intervalTicks = Math.round((w.intervalSec ?? 0) * 60);
    for (let i = 0; i < count; i++) {
      const spawnFn = () => this.spawnEnemyFromWave(w, i, count);
      if (i === 0) spawnFn();
      else this.scheduledSpawns.push({ atTick: this.stageTick + i * intervalTicks, fn: spawnFn });
    }
  }

  private spawnEnemyFromWave(w: WaveEvent, idx: number, count: number): void {
    const diffMul = this.settings.difficulty === 'ace' ? 1.35 : 1.0;
    const x = Math.round(w.xNorm * this.logicalW);
    const isLast = idx === count - 1;

    if (w.kind === 'boss') {
      const variant = w.bossVariant ?? this.currentStage.bossVariant;
      const hp = Math.round((w.hp ?? this.currentStage.bossHp) * diffMul);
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
        bossVariant: variant,
        hitFlash: 0,
        fireCd: 70,
        phase: 0,
        dead: false,
      };
      this.enemies.push(boss);
      this.activeBoss = boss;
      this.bossWarningTick = 120;
      this.audio.incoming();
      return;
    }

    const hp = Math.round((w.hp ?? (w.kind === 'gunship' ? 24 : w.kind === 'turret' ? 6 : 2)) * diffMul);
    const enemy: Enemy = {
      id: this.nextEnemyId++,
      kind: w.kind,
      x,
      y: w.kind === 'gunship' ? -28 : -16,
      baseX: x,
      vx: (w.dxNorm ?? 0) * this.logicalW * 0.008,
      vy: w.kind === 'truck' || w.kind === 'turret' ? this.currentStage.scrollSpeed : (w.vy ?? 1.15),
      sway: w.sway ?? 20,
      hp,
      maxHp: hp,
      age: 0,
      palette: w.palette ?? 'slate',
      truckKind: w.truckKind ?? 0,
      drop: isLast ? w.drop : undefined,
      hitFlash: 0,
      fireCd: 40 + (idx % 4) * 18,
      phase: 0,
      dead: false,
    };
    this.enemies.push(enemy);
  }

  private updatePlayerBullets(): void {
    for (let i = this.pBullets.length - 1; i >= 0; i--) {
      const b = this.pBullets[i];
      if (b.kind === 'missile') {
        // Gentle homing toward nearest enemy
        let best: Enemy | null = null;
        let bestDist = 1e9;
        for (const e of this.enemies) {
          if (e.y < 10) continue;
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestDist) {
            bestDist = d;
            best = e;
          }
        }
        if (best) {
          const ang = Math.atan2(best.y - b.y, best.x - b.x);
          b.vx = b.vx * 0.88 + Math.cos(ang) * 3.6 * 0.12;
          b.vy = b.vy * 0.88 + Math.sin(ang) * 3.6 * 0.12;
        }
      }
      b.x += b.vx;
      b.y += b.vy;
      if (b.y < -12 || b.x < -12 || b.x > this.logicalW + 12) {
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

  private damageEnemy(e: Enemy, dmg: number, hitX: number, hitY: number): void {
    if (e.dead) return;
    e.hp -= dmg;
    e.hitFlash = 4;
    if (e.kind === 'boss' && Math.random() < 0.35) {
      this.explosions.push({ x: hitX, y: hitY, size: 8, seed: 0, tick: 0, delay: 0 });
    }
    if (e.hp > 0) {
      if (dmg >= 2) this.audio.hit();
      return;
    }

    // Destroyed!
    e.dead = true;
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);

    if (e.kind === 'boss') {
      this.activeBoss = null;
      this.pInvuln = Math.max(this.pInvuln, 160);
      this.eBullets = [];
      this.enemies = [];
      this.scheduledSpawns = [];
      this.shakeTick = 32;
      this.screenFlash = 8;
      this.audio.bomb();
      const pts = e.bossVariant === 'citadel' ? 30000 : e.bossVariant === 'carrier' ? 20000 : 12500;
      this.addScore(pts);
      this.texts.push({ x: e.x, y: e.y, text: String(pts), color: PAL.cream, tick: 0 });
      for (let q = 0; q < 10; q++) {
        this.explosions.push({
          x: e.x + Math.cos(q * 2.4) * 38,
          y: e.y + Math.sin(q * 2.4) * 16,
          size: q % 2 === 0 ? 34 : 22,
          seed: (q % 3) as 0 | 1 | 2,
          tick: 0,
          delay: q * 4,
        });
      }
      this.explosions.push({ x: e.x, y: e.y, size: 48, seed: 1, tick: 0, delay: 10 });
      this.scheduledSpawns.push({
        atTick: this.stageTick + 95,
        fn: () => {
          this.phase = 'STAGE_CLEAR';
          this.stageClearTick = 0;
          this.updateTouchUiVisibility();
        },
      });
      return;
    }

    this.audio.explode(e.kind === 'gunship');
    const pts = e.kind === 'gunship' ? 1200 : e.kind === 'truck' || e.kind === 'turret' ? 500 : 200;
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
      this.craters.push({ x: e.x, mapY: this.mapScrollY + e.y });
    }

    if (e.drop) {
      this.pickups.push({
        x: e.x,
        y: e.y,
        vy: 0.75,
        kind: e.drop,
        magnetTick: -1,
        startX: e.x,
        startY: e.y,
      });
    }
  }

  private updateEnemies(): void {
    const bulletMul = this.settings.difficulty === 'ace' ? 1.25 : 1.0;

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
        e.y += this.currentStage.scrollSpeed;
        if (e.kind === 'truck') {
          e.x = e.baseX + Math.sin(e.age * 0.012) * 8;
        }
      } else if (e.kind === 'boss') {
        const targetY = this.logicalH > 260 ? 74 : 58;
        e.y = Math.min(targetY, -48 + e.age * 0.85) + Math.sin(e.age * 0.045) * 6;
        e.x = this.logicalW / 2 + Math.sin(e.age * 0.028 - 0.5) * (this.logicalW * 0.14);
      }

      if (e.kind !== 'boss' && e.y > this.logicalH + 28) {
        this.enemies.splice(i, 1);
        continue;
      }

      // Enemy firing
      e.fireCd -= 1;
      if (e.fireCd <= 0 && e.y > 14 && e.y < this.py - 28) {
        if (e.kind === 'manta') {
          this.spawnAimedShot(e.x, e.y + 4, 1.55 * bulletMul, 0);
          e.fireCd = this.settings.difficulty === 'ace' ? 75 : 105;
        } else if (e.kind === 'truck' || e.kind === 'turret') {
          for (const off of [-0.17, 0, 0.17]) {
            this.spawnAimedShot(e.x, e.y + 3, 1.55 * bulletMul, off);
          }
          e.fireCd = this.settings.difficulty === 'ace' ? 75 : 98;
        } else if (e.kind === 'gunship') {
          for (let k = -2; k <= 2; k++) {
            this.spawnAimedShot(e.x, e.y + 8, 1.65 * bulletMul, k * 0.22);
          }
          e.fireCd = 82;
        } else if (e.kind === 'boss') {
          const hpRatio = e.hp / e.maxHp;
          if (hpRatio > 0.5) {
            for (let k = 0; k < 7; k++) {
              const ang = 0.35 + k * 0.4 + 0.14 * Math.sin(e.age * 0.09);
              this.eBullets.push({
                x: e.x,
                y: e.y + 8,
                vx: Math.cos(ang) * 1.65 * bulletMul,
                vy: Math.sin(ang) * 1.65 * bulletMul,
                kind: 1,
              });
            }
            e.fireCd = 34;
          } else {
            // Enraged phase 2: radial ring + aimed twin streams
            const count = e.bossVariant === 'citadel' ? 12 : 9;
            for (let k = 0; k < count; k++) {
              const ang = (k / count) * Math.PI * 2 + e.age * 0.03;
              this.eBullets.push({
                x: e.x,
                y: e.y + 4,
                vx: Math.cos(ang) * 1.55 * bulletMul,
                vy: Math.sin(ang) * 1.55 * bulletMul,
                kind: 1,
              });
            }
            e.fireCd = 42;
          }
        }
      }

      // Airborne collision with player
      if (e.kind !== 'truck' && e.kind !== 'turret' && this.pInvuln <= 0) {
        const hw = e.kind === 'boss' ? 40 : 12;
        const hh = e.kind === 'boss' ? 22 : 10;
        if (Math.abs(e.x - this.px) < hw && Math.abs(e.y - this.py) < hh) {
          this.killPlayer();
        }
      }
    }
  }

  private spawnAimedShot(x: number, y: number, speed: number, angleOffset: number): void {
    const ang = Math.atan2(this.py - y, this.px - x) + angleOffset;
    this.eBullets.push({
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      kind: 0,
    });
  }

  private updateEnemyBullets(): void {
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.x += b.vx;
      b.y += b.vy;
      if (b.x < -6 || b.x > this.logicalW + 6 || b.y < -6 || b.y > this.logicalH + 6) {
        this.eBullets.splice(i, 1);
        continue;
      }
      if (this.pInvuln <= 0 && Math.abs(b.x - this.px) < 4 && Math.abs(b.y - this.py) < 4) {
        this.eBullets.splice(i, 1);
        this.killPlayer();
      }
    }
  }

  private killPlayer(): void {
    this.audio.explode(true);
    this.shakeTick = 16;
    this.explosions.push({ x: this.px, y: this.py, size: 34, seed: 2, tick: 0, delay: 0 });
    this.pLives -= 1;
    this.pPower = Math.max(1, this.pPower - 1);
    this.eBullets = [];

    if (this.pLives > 0) {
      this.px = Math.round(this.logicalW / 2);
      this.py = this.logicalH - 42;
      this.pInvuln = 120;
    } else {
      this.phase = 'CONTINUE';
      this.continueTimer = 9;
      this.continueTick = 0;
      this.updateTouchUiVisibility();
    }
  }

  private updatePickups(): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.magnetTick >= 0) {
        p.magnetTick += 1;
        const q = Math.min(1, p.magnetTick / 20);
        p.x = p.startX + (this.px - p.startX) * q;
        p.y = p.startY + (this.py - p.startY) * q;
      } else {
        p.y += p.vy;
        if (Math.hypot(p.x - this.px, p.y - this.py) < 36) {
          p.magnetTick = 0;
          p.startX = p.x;
          p.startY = p.y;
        }
      }

      if (Math.hypot(p.x - this.px, p.y - this.py) < 12) {
        this.collectPickup(p);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.y > this.logicalH + 16) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private collectPickup(p: Pickup): void {
    this.audio.powerup();
    if (p.kind === 'P') {
      if (this.pPower < 4) {
        this.pPower += 1;
        this.texts.push({ x: this.px, y: this.py - 14, text: 'POWER UP', color: PAL.cream, tick: 0 });
      } else {
        this.addScore(2000);
        this.texts.push({ x: this.px, y: this.py - 14, text: 'MAX 2000', color: PAL.ochre[5], tick: 0 });
      }
    } else if (p.kind === 'B') {
      this.pBombs = Math.min(6, this.pBombs + 1);
      this.texts.push({ x: this.px, y: this.py - 14, text: 'BOMB +1', color: PAL.red[5], tick: 0 });
    } else if (p.kind === 'M') {
      this.addScore(2500);
      this.overdriveTick = 300;
      this.texts.push({ x: this.px, y: this.py - 14, text: 'STRIPELIF3 +2500', color: PAL.teal[5], tick: 0 });
    } else if (p.kind === '1') {
      this.pLives = Math.min(5, this.pLives + 1);
      this.texts.push({ x: this.px, y: this.py - 14, text: '1UP', color: PAL.teal[5], tick: 0 });
    }
  }

  private updateEffects(): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      if (ex.delay > 0) {
        ex.delay -= 1;
        continue;
      }
      ex.tick += 1;
      if (ex.tick >= 36) this.explosions.splice(i, 1);
    }
    for (let i = this.bombRings.length - 1; i >= 0; i--) {
      this.bombRings[i].tick += 1;
      if (this.bombRings[i].tick >= 24) this.bombRings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].tick += 1;
      if (this.texts[i].tick >= 36) this.texts.splice(i, 1);
    }
  }

  private addScore(pts: number): void {
    this.score += pts;
    if (this.score > this.topScore) {
      this.topScore = this.score;
    }
  }

  // ==================== RENDER PLAYING ====================
  private drawSprite(key: string, cx: number, cy: number, shadow = false): void {
    const r: SpriteRect | undefined = this.assets.sprites[key];
    if (!r) return;
    const dx = Math.round(cx) - Math.floor(r.w / 2);
    const dy = Math.round(cy) - Math.floor(r.h / 2);
    if (shadow) {
      this.bufCtx.drawImage(this.assets.shadowImg, r.x, r.y, r.w, r.h, dx + 7, dy + 10, r.w, r.h);
    }
    this.bufCtx.drawImage(this.assets.spritesImg, r.x, r.y, r.w, r.h, dx, dy, r.w, r.h);
  }

  private renderPlaying(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    const stage = this.currentStage;
    const mapImg = this.assets.stageMaps[stage.mapIndex];

    // Background map slice (centered cleanly for both 320w and 240w vertical)
    const maxSrcX = Math.max(0, mapImg.width - w);
    const maxSrcY = Math.max(0, mapImg.height - h);
    const baseCenterX = Math.round((mapImg.width - w) / 2);
    const srcX = Math.max(0, Math.min(maxSrcX, Math.round(baseCenterX + 14 * Math.sin(this.stageTick * 0.013))));
    const srcY = Math.max(0, Math.min(maxSrcY, Math.round(this.mapScrollY)));
    ctx.drawImage(mapImg, srcX, srcY, w, h, 0, 0, w, h);

    // Animated sea sparkle pixels on ocean stages
    if (stage.sparkleOcean) {
      ctx.fillStyle = PAL.sea[5];
      for (let i = 0; i < 24; i++) {
        if ((i + (this.stageTick >> 3)) % 4 === 0) {
          const sx = (i * 53 + (this.stageTick >> 3)) % w;
          const sy = (i * 71 + Math.round(srcY * 0.5)) % h;
          ctx.fillRect(sx, sy, 2 + (i % 3), 1);
        }
      }
    }

    // Ground blast craters
    for (const c of this.craters) {
      const cy = Math.round(c.mapY - this.mapScrollY);
      if (cy < -16 || cy > h + 16) continue;
      ctx.fillStyle = PAL.olive[0];
      ctx.fillRect(c.x - 9, cy - 7, 18, 14);
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(c.x - 6, cy - 5, 12, 10);
      ctx.fillStyle = PAL.red[(this.stageTick >> 3) % 3];
      ctx.fillRect(c.x - 3, cy - 2, 2, 2);
      ctx.fillRect(c.x + 2, cy + 1, 2, 2);
    }

    // Ground enemies first (trucks/turrets)
    for (const e of this.enemies) {
      if (e.kind !== 'truck' && e.kind !== 'turret') continue;
      const angIdx = ((Math.round((Math.atan2(this.py - e.y, this.px - e.x) * 16) / Math.PI) % 32) + 32) % 32;
      if (e.kind === 'truck') {
        this.drawSprite(`truck_${e.truckKind}_${angIdx}`, e.x, e.y, false);
      } else {
        this.drawSprite(`turret_${angIdx}`, e.x, e.y, false);
      }
    }

    // Pickups
    for (const p of this.pickups) {
      this.drawSprite(`pickup_${p.kind}_${(this.stageTick >> 3) % 2}`, p.x, p.y, false);
    }

    // Airborne enemies & Boss
    for (const e of this.enemies) {
      if (e.kind === 'truck' || e.kind === 'turret') continue;
      if (e.kind === 'manta') {
        const b = Math.round(Math.cos(e.age * 0.028) * Math.sign(e.sway || 1));
        this.drawSprite(`manta_${e.palette}_${b}`, e.x, e.y, true);
      } else if (e.kind === 'gunship') {
        const pName = e.palette === 'crimson' ? 'crimson' : 'slate';
        this.drawSprite(`gunship_${pName}_${(this.stageTick >> 3) % 2}`, e.x, e.y, true);
      } else if (e.kind === 'boss') {
        const frame = (this.stageTick >> 2) % 16;
        this.drawSprite(`${e.bossVariant ?? 'cruiser'}_${frame}`, e.x, e.y, true);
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

    // Twin Blue Plasma Laser (bay04.py faithful)
    if (this.pLaserActive) {
      for (const s of [-4, 4]) {
        const lx = Math.round(this.px + s);
        ctx.fillStyle = '#0b73da';
        ctx.fillRect(lx - 2, 0, 4, this.py - 11);
        ctx.fillStyle = '#55dcff';
        ctx.fillRect(lx - 1, 0, 2, this.py - 11);
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(lx, 0, 1, this.py - 11);
        ctx.fillStyle = '#368ad6';
        for (let jy = (this.stageTick * 2) % 10; jy < this.py - 11; jy += 10) {
          ctx.fillRect(lx - 1, jy, 3, 2);
        }
      }
      ctx.fillStyle = PAL.cream;
      ctx.fillRect(Math.round(this.px) - 2, Math.round(this.py) - 14, 5, 2);
    }

    // Player Falcon
    if (this.pInvuln <= 0 || Math.floor(this.pInvuln / 4) % 2 === 0) {
      const flame = (this.stageTick >> 2) % 4;
      this.drawSprite(`falcon_${this.pBank}_${flame}`, this.px, this.py, true);
      if (this.pPower >= 2 && this.stageTick % 8 < 5) {
        ctx.fillStyle = PAL.cream;
        ctx.fillRect(Math.round(this.px) - 16, Math.round(this.py) + 7, 1, 1);
        ctx.fillRect(Math.round(this.px) + 16, Math.round(this.py) + 7, 1, 1);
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
      const frame = Math.min(17, Math.floor(ex.tick / 2));
      this.drawSprite(`fire_${ex.size}_${ex.seed}_${frame}`, ex.x, ex.y - ex.tick * 0.25, false);
    }

    // Trefoil Bomb Overdrive + 3-Stripes Diagonal Laser Sweep
    const beat = this.audio.getBeatInfo();
    if (this.trefoilStrikeTick > 0) {
      const progress = 1 - this.trefoilStrikeTick / 54;
      const sweepX = -60 + progress * (w + 160);
      ctx.save();
      for (let s = 0; s < 3; s++) {
        const ox = sweepX + s * 22;
        ctx.fillStyle = 'rgba(20, 100, 220, 0.55)';
        ctx.beginPath();
        ctx.moveTo(ox, 0);
        ctx.lineTo(ox + 12, 0);
        ctx.lineTo(ox - 58, h);
        ctx.lineTo(ox - 70, h);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#55dcff';
        ctx.beginPath();
        ctx.moveTo(ox + 4, 0);
        ctx.lineTo(ox + 8, 0);
        ctx.lineTo(ox - 62, h);
        ctx.lineTo(ox - 66, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const crestFrame = (this.stageTick >> 2) % 4;
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.trefoilStrikeTick / 16) * (0.78 + beat.pulse * 0.22);
      this.drawSprite(`trefoil_crest_${crestFrame}`, w / 2, Math.round(h * 0.44), false);
      ctx.restore();
    }

    // Expanding triple-ring Tactical Bomb
    for (const ring of this.bombRings) {
      const rad = 14 + ring.tick * 12;
      const colors = [PAL.teal[5], PAL.teal[3], PAL.cream];
      colors.forEach((col, k) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = k === 2 ? 2 : 1;
        ctx.beginPath();
        ctx.arc(Math.round(ring.x), Math.round(ring.y), Math.max(2, rad - k * 4), 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    // Floating score / powerup text
    for (const ft of this.texts) {
      drawType5(ctx, ft.x, Math.max(26, ft.y - ft.tick * 0.5 - 4), ft.text, ft.color, { anchor: 'c' });
    }

    // Screen flash
    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255, 253, 215, ${this.screenFlash / 8})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Stage Intro Banner
    if (this.stageTick < 150) {
      drawType5(ctx, w / 2, Math.round(h * 0.36), stage.title, PAL.goldTitle, { anchor: 'c', bold: 1 });
      drawType5(ctx, w / 2, Math.round(h * 0.43), stage.subtitle, PAL.cream, { anchor: 'c' });
    }

    // Boss Warning
    if (this.bossWarningTick > 0 && Math.floor(this.bossWarningTick / 8) % 2 === 0) {
      drawType5(ctx, w / 2, Math.round(h * 0.42), '>  INCOMING  <', PAL.ochre[5], { anchor: 'c', bold: 1 });
    }

    // Boss HP Bar
    if (this.activeBoss) {
      const barW = Math.min(180, w - 60);
      const bx = Math.round((w - barW) / 2);
      const by = 34;
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      const fillW = Math.max(0, Math.round((this.activeBoss.hp / this.activeBoss.maxHp) * barW));
      ctx.fillStyle = PAL.red[3];
      ctx.fillRect(bx, by, fillW, 3);
      ctx.fillStyle = PAL.ochre[5];
      ctx.fillRect(bx, by, fillW, 1);
    }

    this.renderHud();
  }

  private renderHud(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    const leftX = Math.round(w * 0.14);
    const rightX = Math.round(w * 0.86);

    const cols: Array<[number, string, string]> = [
      [leftX, '1P', String(this.score).padStart(7, '0')],
      [w / 2, 'TOP', String(this.topScore).padStart(7, '0')],
      [rightX, '2P', '0000000'],
    ];

    for (const [cx, title, val] of cols) {
      drawType5(ctx, cx, 6, title, PAL.redTitle, { anchor: 'c', spacing: 2, bold: 1 });
      drawType5(ctx, cx, 15, val, PAL.ochre[5], { anchor: 'c', spacing: 2, bold: 1 });
    }

    if (this.stageTick % 72 < 46) {
      drawType5(ctx, rightX, 26, 'JOIN IN', PAL.teal[5], { anchor: 'c' });
    }

    // 87.5 BPM Trefoil + Three-Stripes Beat Equalizer under TOP
    const beat = this.audio.getBeatInfo();
    this.drawSprite('trefoil_hud', w / 2 - 12, 29, false);
    this.drawThreeStripesMeter(w / 2 + 4, 34, beat);

    // Life mini-jets
    for (let j = 0; j < Math.max(0, this.pLives - 1); j++) {
      const lx = 18 + 10 * j;
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(lx - 4, 24, 8, 7);
      ctx.fillStyle = PAL.slate[5];
      ctx.fillRect(lx - 3, 25, 6, 4);
      ctx.fillStyle = PAL.red[3];
      ctx.fillRect(lx, 24, 1, 5);
    }

    // Originals Blue Three-Stripes Bomb badges at bottom-left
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

    drawType5(ctx, w - 14, h - 17, this.currentStage.code, PAL.cream, { anchor: 'r' });

    if (this.overdriveTick > 0) {
      const barW = 72;
      const bx = Math.round((w - barW) / 2);
      const by = h - 17;
      drawType5(ctx, w / 2, by - 9, '3-STRIPES OVERDRIVE', PAL.teal[5], { anchor: 'c' });
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      ctx.fillStyle = '#55dcff';
      ctx.fillRect(bx, by, Math.round((this.overdriveTick / 300) * barW), 3);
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
    const opts = ['RESUME', `CRT SCAN: ${this.settings.crt ? 'ON' : 'OFF'}`, 'EXIT TO TITLE'];
    opts.forEach((o, i) => {
      const sel = i === this.pauseMenuIdx;
      drawType5(ctx, w / 2, h / 2 - 4 + i * 16, sel ? `> ${o} <` : o, sel ? PAL.cream : PAL.silver, {
        anchor: 'c',
      });
    });
  }

  // ==================== STAGE CLEAR (score.py style) ====================
  private updateStageClear(inp: InputState): void {
    this.stageClearTick += 1;
    if (this.stageClearTick > 240 || (this.stageClearTick > 60 && (inp.confirmPressed || inp.pointerTap))) {
      if (this.stageIdx + 1 < STAGES.length) {
        this.startStage(this.stageIdx + 1);
      } else {
        this.phase = 'VICTORY';
        this.victoryTick = 0;
      }
    }
  }

  private renderStageClear(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#0e1229';
    for (let y = 0; y < h; y += 12) ctx.fillRect(0, y, w, 1);
    for (let x = 6; x < w; x += 12) ctx.fillRect(x, 0, 1, h);

    drawType5(ctx, 18, 14, `${this.currentStage.code} / RESULT`, '#ffd50b');
    drawType5(ctx, w - 18, 14, `1P  ${String(this.score).padStart(7, '0')}`, PAL.cream, { anchor: 'r' });
    ctx.fillStyle = '#483181';
    ctx.fillRect(16, 26, w - 32, 1);
    ctx.fillRect(16, h - 28, w - 32, 1);

    drawType5(ctx, w / 2, Math.round(h * 0.34), 'SECTOR', PAL.cream, { scale: 2, anchor: 'c', italic: true, bold: 1 });
    drawType5(ctx, w / 2, Math.round(h * 0.43), 'CLEAR', '#ffd50b', { scale: 3, anchor: 'c', italic: true, bold: 1 });

    const jetY = h - this.stageClearTick * 2.2;
    const flame = (this.stageClearTick >> 2) % 4;
    if (jetY > -30) {
      this.drawSprite(`falcon_0_${flame}`, 36, jetY, false);
      this.drawSprite(`falcon_0_${flame}`, w - 36, jetY, false);
    }

    drawType5(ctx, w / 2, Math.round(h * 0.72), 'MISSION COMPLETE', PAL.red[4], { anchor: 'c', spacing: 2 });
    this.drawSprite('trefoil_badge', w / 2, Math.round(h * 0.82), false);
    this.drawSprite('logo_pmi', 38, h - 42, false);
    this.drawSprite('logo_su', w - 38, h - 42, false);
    drawType5(ctx, w / 2, h - 18, 'RIOT IV // ARC-X01', PAL.silver, { anchor: 'c' });
  }

  // ==================== CONTINUE ====================
  private updateContinue(inp: InputState): void {
    this.continueTick += 1;
    if (this.continueTick >= 60) {
      this.continueTick = 0;
      this.continueTimer -= 1;
      this.audio.tick();
      if (this.continueTimer < 0) {
        this.phase = 'NAME_ENTRY';
        this.initialCursor = 0;
        return;
      }
    }
    if (inp.confirmPressed || inp.coinPressed || inp.pointerTap) {
      if (this.credits > 0) this.credits -= 1;
      this.audio.coin();
      this.pLives = 3;
      this.pBombs = 3;
      this.pInvuln = 120;
      this.px = Math.round(this.logicalW / 2);
      this.py = this.logicalH - 42;
      this.phase = 'PLAYING';
      this.updateTouchUiVisibility();
    }
  }

  private renderContinueOverlay(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = 'rgba(6, 9, 21, 0.78)';
    ctx.fillRect(0, 0, w, h);
    drawType5(ctx, w / 2, h / 2 - 34, 'CONTINUE?', PAL.redTitle, { anchor: 'c', scale: 2 });
    drawType5(ctx, w / 2, h / 2 - 6, String(Math.max(0, this.continueTimer)), PAL.ochre[5], {
      anchor: 'c',
      scale: 3,
    });
    drawType5(ctx, w / 2, h / 2 + 28, `INSERT COIN / TAP (${this.credits} CR)`, PAL.cream, { anchor: 'c' });
  }

  // ==================== NAME ENTRY ====================
  private updateNameEntry(inp: InputState): void {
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
      if (this.initialCursor < 2 && !inp.pointerTap) {
        this.initialCursor += 1;
        this.audio.tick();
      } else {
        const name = this.initials.map((idx) => LETTERS[idx]).join('');
        const stLabel = this.phase === 'NAME_ENTRY' ? `ST${this.stageIdx + 1}` : 'ALL';
        this.highScores = saveHighScore({ name, score: this.score, stage: stLabel });
        this.topScore = this.highScores[0]?.score ?? this.topScore;
        this.phase = 'HI_SCORES';
        this.audio.powerup();
      }
    }
  }

  private renderNameEntry(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);

    drawType5(ctx, w / 2, 34, 'GAME OVER', PAL.redTitle, { anchor: 'c', scale: 2 });
    drawType5(ctx, w / 2, 62, `FINAL SCORE ${String(this.score).padStart(7, '0')}`, PAL.ochre[5], { anchor: 'c' });
    drawType5(ctx, w / 2, 92, 'ENTER YOUR INITIALS', PAL.cream, { anchor: 'c' });

    for (let i = 0; i < 3; i++) {
      const lx = w / 2 + (i - 1) * 24;
      const sel = i === this.initialCursor;
      drawType5(ctx, lx, 118, LETTERS[this.initials[i]], sel ? PAL.ochre[5] : PAL.silver, {
        anchor: 'c',
        scale: 2,
      });
      if (sel) {
        ctx.fillStyle = PAL.teal[5];
        ctx.fillRect(lx - 6, 136, 12, 2);
      }
    }

    drawType5(ctx, w / 2, h - 30, 'UP/DOWN:CHAR  FIRE/TAP:SAVE', PAL.gray, { anchor: 'c' });
  }

  // ==================== VICTORY ====================
  private updateVictory(inp: InputState): void {
    this.victoryTick += 1;
    if (this.victoryTick > 90 && (inp.confirmPressed || inp.pointerTap)) {
      this.highScores = saveHighScore({
        name: 'PAB',
        score: this.score,
        stage: 'ALL',
      });
      this.topScore = this.highScores[0]?.score ?? this.topScore;
      this.phase = 'NAME_ENTRY';
      this.initialCursor = 0;
    }
  }

  private renderVictory(): void {
    const ctx = this.bufCtx;
    const w = this.logicalW;
    const h = this.logicalH;
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, w, h);
    drawType5(ctx, w / 2, 36, 'ALL SECTORS CLEAR', PAL.goldTitle, { anchor: 'c', scale: 2 });
    drawType5(ctx, w / 2, 68, 'AEGIS FORTRESS DESTROYED', PAL.teal[5], { anchor: 'c' });
    drawType5(ctx, w / 2, 98, `SCORE ${String(this.score).padStart(7, '0')}`, PAL.ochre[5], {
      anchor: 'c',
      scale: 2,
    });
    const flame = (this.victoryTick >> 2) % 4;
    this.drawSprite(`falcon_0_${flame}`, w / 2, Math.round(h * 0.62), false);
    this.drawSprite('logo_pmi', 38, h - 46, false);
    this.drawSprite('logo_su', w - 38, h - 46, false);
    drawType5(ctx, w / 2, h - 28, 'PRESS FIRE OR TAP TO CONTINUE', PAL.cream, { anchor: 'c' });
  }
}
