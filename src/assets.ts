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
  let done = 0;
  const total = 7;
  const step = <T>(p: Promise<T>): Promise<T> =>
    p.then((v) => {
      done += 1;
      onProgress(done / total);
      return v;
    });

  const emb = window.__EMBEDDED_ASSETS__;
  const [spritesImg, spritesJson, map1, map2, map3, titleLogo, coverBg] = await Promise.all([
    step(loadImage(emb ? emb.spritesPng : './assets/sprites.png')),
    step(
      emb
        ? Promise.resolve(emb.spritesJson)
        : fetch('./assets/sprites.json').then((r) => r.json() as Promise<Record<string, SpriteRect>>)
    ),
    step(loadImage(emb ? emb.stage1 : './assets/stage1_bay04.png')),
    step(loadImage(emb ? emb.stage2 : './assets/stage2_flir07.png')),
    step(loadImage(emb ? emb.stage3 : './assets/stage3_riot09.png')),
    step(emb ? (emb.titleLogo ? loadOptionalImage(emb.titleLogo) : Promise.resolve(null)) : loadOptionalImage('./assets/title_logo.png')),
    step(emb ? (emb.coverBg ? loadOptionalImage(emb.coverBg) : Promise.resolve(null)) : loadOptionalImage('./assets/cover_bg.webp')),
  ]);

  const shadowImg = buildShadowAtlas(spritesImg);
  return {
    spritesImg,
    shadowImg,
    sprites: spritesJson,
    stageMaps: [map1, map2, map3],
    titleLogo,
    coverBg,
  };
}
