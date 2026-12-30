import './style.css';
import { loadAllAssets } from './assets';
import { ArcadeAudio } from './audio';
import { ArcadeGame } from './game';
import { PAL } from './palette';
import { drawType5 } from './pixelFont';
import { loadSettings } from './storage';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  canvas.width = 640;
  canvas.height = 480;
  ctx.imageSmoothingEnabled = false;

  const renderLoading = (progress: number) => {
    ctx.fillStyle = '#060915';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawType5(ctx, 320, 200, 'PABLOGOT RARDEN', PAL.goldTitle, { anchor: 'c', scale: 3 });
    drawType5(ctx, 320, 240, `LOADING ASSETS ${Math.round(progress * 100)}%`, PAL.cream, {
      anchor: 'c',
      scale: 2,
    });
    ctx.fillStyle = PAL.deep[2];
    ctx.fillRect(170, 270, 300, 12);
    ctx.fillStyle = PAL.teal[4];
    ctx.fillRect(172, 272, Math.round(296 * progress), 8);
  };

  renderLoading(0);
  const settings = loadSettings();
  const audio = new ArcadeAudio(settings.muted);
  const assets = await loadAllAssets(renderLoading);

  const game = new ArcadeGame(canvas, assets, audio, settings);

  // Fixed 60 FPS timestep loop
  const STEP_MS = 1000 / 60;
  let lastTime = performance.now();
  let acc = 0;

  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(100, Math.max(0, now - lastTime));
    lastTime = now;
    acc += dt;
    let steps = 0;
    while (acc >= STEP_MS && steps < 4) {
      try {
        game.step();
      } catch (err) {
        console.error('Game step error:', err);
      }
      acc -= STEP_MS;
      steps += 1;
    }
    if (acc > STEP_MS * 4) acc = 0;
  };

  requestAnimationFrame(frame);
}

void bootstrap();
