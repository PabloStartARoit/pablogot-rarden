import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(rootDir, 'public', 'assets');

function toDataUri(filePath, mime) {
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

const distIndex = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
const distAssetsDir = path.join(distDir, 'assets');
const assetFiles = fs.readdirSync(distAssetsDir);
const cssFile = assetFiles.find((f) => f.endsWith('.css'));
const jsFile = assetFiles.find((f) => f.endsWith('.js'));

if (!cssFile || !jsFile) {
  throw new Error('Could not find compiled CSS or JS bundle in dist/assets');
}

const cssContent = fs.readFileSync(path.join(distAssetsDir, cssFile), 'utf-8');
const jsContent = fs.readFileSync(path.join(distAssetsDir, jsFile), 'utf-8').replace(/<\/script>/gi, '<\\/script>');

const embeddedAssets = {
  spritesPng: toDataUri(path.join(assetsDir, 'sprites.webp'), 'image/webp'),
  spritesJson: JSON.parse(
    fs
      .readFileSync(path.join(rootDir, 'src', 'spritesMeta.ts'), 'utf-8')
      .replace(/^[\s\S]*?SPRITES_META[^=]*=\s*/, '')
      .replace(/;\s*$/, '')
  ),
  stage1: toDataUri(path.join(assetsDir, 'stage1_bay04.webp'), 'image/webp'),
  stage2: toDataUri(path.join(assetsDir, 'stage2_flir07.webp'), 'image/webp'),
  stage3: toDataUri(path.join(assetsDir, 'stage3_riot09.webp'), 'image/webp'),
  titleLogo: fs.existsSync(path.join(assetsDir, 'title_logo.webp'))
    ? toDataUri(path.join(assetsDir, 'title_logo.webp'), 'image/webp')
    : undefined,
  coverBg: fs.existsSync(path.join(assetsDir, 'cover_bg.webp'))
    ? toDataUri(path.join(assetsDir, 'cover_bg.webp'), 'image/webp')
    : undefined,
  bgmMp3: fs.existsSync(path.join(assetsDir, 'bgm.mp3'))
    ? toDataUri(path.join(assetsDir, 'bgm.mp3'), 'audio/mpeg')
    : undefined,
};

let html = distIndex.replace(/\s+crossorigin/gi, '');
if (fs.existsSync(path.join(assetsDir, 'pmi_logo.png'))) {
  html = html.replace(/\.\/assets\/pmi_logo\.png(\?v=[\d.]+)?/g, toDataUri(path.join(assetsDir, 'pmi_logo.png'), 'image/png'));
}
if (fs.existsSync(path.join(assetsDir, 'su_logo.png'))) {
  html = html.replace(/\.\/assets\/su_logo\.png(\?v=[\d.]+)?/g, toDataUri(path.join(assetsDir, 'su_logo.png'), 'image/png'));
}
html = html.replace(/<link[^>]+rel="stylesheet"[^>]*>/i, `<style>\n${cssContent}\n</style>`);
html = html.replace(
  /<script[^>]+type="module"[^>]*><\/script>/i,
  `<script>window.__EMBEDDED_ASSETS__=${JSON.stringify(embeddedAssets)};</script>\n<script type="module">\n${jsContent}\n</script>`
);

const outPaths = [
  path.join(rootDir, 'PABLOGOT_RARDEN.html'),
  path.join(rootDir, '..', 'PABLOGOT_RARDEN.html'),
];

for (const outPath of outPaths) {
  fs.writeFileSync(outPath, html, 'utf-8');
  const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
  console.log(`Written ${outPath} (${sizeMb} MB)`);
}
