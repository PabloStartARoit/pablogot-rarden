import { SPRITES_META } from './spritesMeta';

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EmbeddedAssets {
  spritesPng: string;
  spritesJson: Record<string, SpriteRect>;
  stage1: string;
  stage2: string;
  stage3: string;
  titleLogo?: string;
  coverBg?: string;
  bgmMp3?: string;
}

declare global {
  interface Window {
    __EMBEDDED_ASSETS__?: EmbeddedAssets;
  }
}

export interface GameAssets {
  spritesImg: HTMLImageElement;
  shadowImg: HTMLCanvasElement;
  sprites: Record<string, SpriteRect>;
  stageMaps: [HTMLImageElement, HTMLImageElement, HTMLImageElement];
  titleLogo: HTMLImageElement | null;
  coverBg: HTMLImageElement | null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function loadOptionalImage(src: string): Promise<HTMLImageElement | null> {
  return loadImage(src).catch(() => null);
}

function buildShadowAtlas(spritesImg: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = spritesImg.width;
  c.height = spritesImg.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(spritesImg, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(7, 14, 24, 0.56)';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

export async function loadAllAssets(onProgress: (p: number) => void): Promise<GameAssets> {
  const emb = window.__EMBEDDED_ASSETS__;
  const v = '?v=2.1';
  let done = 0;
  const total = 3;
  const step = <T>(p: Promise<T>): Promise<T> =>
    p.then((val) => {
      done += 1;
      onProgress(done / total);
      return val;
    });

  // Critical instant-boot path: only sprite sheet + Stage 1 + title logo
  const [spritesImg, map1, titleLogo] = await Promise.all([
    step(loadImage(emb ? emb.spritesPng : `./assets/sprites.webp${v}`)),
    step(loadImage(emb ? emb.stage1 : `./assets/stage1_bay04.webp${v}`)),
    step(emb ? (emb.titleLogo ? loadOptionalImage(emb.titleLogo) : Promise.resolve(null)) : loadOptionalImage(`./assets/title_logo.webp${v}`)),
  ]);

  const assets: GameAssets = {
    spritesImg,
    shadowImg: buildShadowAtlas(spritesImg),
    sprites: emb ? emb.spritesJson : SPRITES_META,
    stageMaps: [map1, map1, map1],
    titleLogo,
    coverBg: null,
  };

  // Progressive background prefetch (never blocks entering Title or Stage 1!)
  const bgSrc = emb ? emb.coverBg : `./assets/cover_bg.webp${v}`;
  const m2Src = emb ? emb.stage2 : `./assets/stage2_flir07.webp${v}`;
  const m3Src = emb ? emb.stage3 : `./assets/stage3_riot09.webp${v}`;

  if (bgSrc) {
    void loadOptionalImage(bgSrc).then((im) => {
      if (im) assets.coverBg = im;
    });
  }
  void loadOptionalImage(m2Src).then((im) => {
    if (im) assets.stageMaps[1] = im;
  });
  void loadOptionalImage(m3Src).then((im) => {
    if (im) assets.stageMaps[2] = im;
  });

  return assets;
}
