import { PAL } from './palette';

const CHAR_HEX: Record<string, string> = {
  A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1e11111111111e',
  E: '1f10101e10101f', F: '1f10101e101010', G: '0e11101711110e', H: '1111111f111111',
  I: '0e04040404040e', J: '0702020212120c', K: '11121418141211', L: '1010101010101f',
  M: '111b1515111111', N: '11191915131311', O: '0e11111111110e', P: '1e11111e101010',
  Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404',
  U: '1111111111110e', V: '111111110a0a04', W: '1111111515150a', X: '11110a040a1111',
  Y: '11110a04040404', Z: '1f01020408101f', '0': '0e11131519110e', '1': '040c040404040e',
  '2': '0e11010204081f', '3': '1e01010e01011e', '4': '02060a121f0202', '5': '1f10101e01011e',
  '6': '0e10101e11110e', '7': '1f010204080808', '8': '0e11110e11110e', '9': '0e11110f01010e',
  '+': '0004041f040400', '-': '0000001f000000', '?': '0e110102040004', '/': '01010204081010',
  ':': '00040000000400', '!': '04040404040004', '.': '00000000000c0c', ' ': '00000000000000',
  '*': '00150e1f0e1500', '>': '10080402040810', '<': '01020408040201', '=': '00001f001f0000',
  '%': '18190204081303', ',': '00000000000408',
};

const CHAR_ROWS: Record<string, number[]> = {};
for (const [ch, hex] of Object.entries(CHAR_HEX)) {
  const rows: number[] = [];
  for (let i = 0; i < 7; i++) {
    rows.push(parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  }
  CHAR_ROWS[ch] = rows;
}

export interface Type5Options {
  bg?: string | null;
  scale?: number;
  anchor?: 'l' | 'c' | 'r';
  spacing?: number;
  italic?: boolean;
  bold?: number;
}

export function drawType5(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string | readonly string[],
  opts: Type5Options = {}
): void {
  const s = opts.scale ?? 1;
  const anchor = opts.anchor ?? 'l';
  const spacing = opts.spacing ?? 1;
  const italic = opts.italic ?? false;
  const bold = opts.bold ?? 0;
  const bg = opts.bg === undefined ? PAL.ink : opts.bg;
  const upper = text.toUpperCase();

  let startX = Math.round(x);
  const totalW = ((5 + spacing) * upper.length - spacing) * s;
  if (anchor === 'c') startX -= Math.floor(totalW / 2);
  else if (anchor === 'r') startX -= Math.floor(totalW);

  const startY = Math.round(y);
  const passes: Array<[number, number, boolean]> = bg
    ? [
        [s, s, true],
        [0, s, true],
        [0, 0, false],
      ]
    : [[0, 0, false]];

  for (const [dx, dy, isShadow] of passes) {
    if (isShadow && bg) ctx.fillStyle = bg;
    for (let i = 0; i < upper.length; i++) {
      const ch = upper[i];
      if (ch === ' ') continue;
      const rows = CHAR_ROWS[ch] ?? CHAR_ROWS[' '];
      const charBaseX = startX + dx + (5 + spacing) * i * s;
      for (let j = 0; j < 7; j++) {
        const bits = rows[j];
        if (bits === 0) continue;
        if (!isShadow) {
          ctx.fillStyle = typeof color === 'string' ? color : color[Math.min(j, color.length - 1)];
        }
        const shear = italic ? Math.floor(((6 - j) * s) / 3) : 0;
        const py = startY + dy + j * s;
        for (let k = 0; k < 5; k++) {
          if (bits & (16 >> k)) {
            ctx.fillRect(charBaseX + k * s + shear, py, s + bold, s);
          }
        }
      }
    }
  }
}
