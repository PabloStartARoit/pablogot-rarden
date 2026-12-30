export type EnemyKind = 'manta' | 'gunship' | 'truck' | 'turret' | 'boss';
export type PickupKind = 'P' | 'B' | 'M' | '1';
export type BossVariant = 'cruiser' | 'carrier' | 'citadel';

export interface WaveEvent {
  atSec: number;
  kind: EnemyKind;
  xNorm: number; // 0..1 across playfield width
  mapY?: number; // for ground units anchored to map coordinates
  count?: number;
  intervalSec?: number;
  dxNorm?: number;
  sway?: number;
  vy?: number;
  hp?: number;
  palette?: 'slate' | 'deep' | 'ochre' | 'crimson';
  truckKind?: 0 | 1;
  drop?: PickupKind;
  bossVariant?: BossVariant;
}

export interface StageConfig {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  mapIndex: 0 | 1 | 2;
  mapHeight: number;
  scrollSpeed: number; // px per 60Hz tick
  sparkleOcean: boolean;
  bossVariant: BossVariant;
  bossName: string;
  bossHp: number;
  durationSec: number;
  waves: WaveEvent[];
}

export const STAGES: StageConfig[] = [
  {
    id: 1,
    code: 'BAY 04',
    title: 'SECTOR 01 // BAY 04',
    subtitle: 'COASTAL JETTY & RUNWAY 04',
    mapIndex: 0,
    mapHeight: 2200,
    scrollSpeed: 0.42,
    sparkleOcean: true,
    bossVariant: 'cruiser',
    bossName: 'CRUISER X-04',
    bossHp: 170,
    durationSec: 76,
    waves: [
      { atSec: 1.5, kind: 'manta', xNorm: 0.18, count: 4, intervalSec: 0.35, dxNorm: 0.14, sway: 22, vy: 1.05, hp: 2, palette: 'slate' },
      { atSec: 5.5, kind: 'manta', xNorm: 0.82, count: 4, intervalSec: 0.35, dxNorm: -0.14, sway: -22, vy: 1.05, hp: 2, palette: 'deep', drop: 'P' },
      { atSec: 9.0, kind: 'turret', xNorm: 0.26, hp: 5 },
      { atSec: 9.5, kind: 'turret', xNorm: 0.74, hp: 5 },
      { atSec: 12.0, kind: 'manta', xNorm: 0.5, count: 5, intervalSec: 0.28, dxNorm: 0.0, sway: 28, vy: 1.15, hp: 2, palette: 'ochre', drop: 'M' },
      { atSec: 17.0, kind: 'truck', xNorm: 0.32, hp: 4, truckKind: 0 },
      { atSec: 18.0, kind: 'truck', xNorm: 0.68, hp: 4, truckKind: 1, drop: 'B' },
      { atSec: 21.0, kind: 'gunship', xNorm: 0.5, hp: 24, palette: 'slate', drop: 'P' },
      { atSec: 27.0, kind: 'manta', xNorm: 0.15, count: 5, intervalSec: 0.26, dxNorm: 0.16, sway: 24, vy: 1.12, hp: 2, palette: 'deep' },
      { atSec: 32.0, kind: 'manta', xNorm: 0.85, count: 5, intervalSec: 0.26, dxNorm: -0.16, sway: -24, vy: 1.12, hp: 2, palette: 'ochre', drop: 'M' },
      { atSec: 36.0, kind: 'truck', xNorm: 0.79, hp: 4, truckKind: 0 },
      { atSec: 38.0, kind: 'truck', xNorm: 0.47, hp: 4, truckKind: 1 },
      { atSec: 40.0, kind: 'turret', xNorm: 0.19, hp: 6, drop: 'P' },
      { atSec: 44.0, kind: 'gunship', xNorm: 0.32, hp: 26, palette: 'crimson' },
      { atSec: 45.0, kind: 'gunship', xNorm: 0.68, hp: 26, palette: 'slate', drop: 'B' },
      { atSec: 51.0, kind: 'manta', xNorm: 0.2, count: 6, intervalSec: 0.24, dxNorm: 0.11, sway: 28, vy: 1.22, hp: 3, palette: 'crimson' },
      { atSec: 56.0, kind: 'truck', xNorm: 0.75, hp: 5, truckKind: 0 },
      { atSec: 58.0, kind: 'turret', xNorm: 0.22, hp: 6, drop: 'M' },
      { atSec: 61.0, kind: 'manta', xNorm: 0.78, count: 5, intervalSec: 0.25, dxNorm: -0.12, sway: -25, vy: 1.25, hp: 3, palette: 'ochre', drop: 'P' },
      { atSec: 68.0, kind: 'boss', xNorm: 0.5, hp: 170, bossVariant: 'cruiser' },
    ],
  },
  {
    id: 2,
    code: 'FLIR 07',
    title: 'SECTOR 02 // FLIR 07',
    subtitle: 'THERMAL CANYON & RADAR ARRAY',
    mapIndex: 1,
    mapHeight: 2400,
    scrollSpeed: 0.44,
    sparkleOcean: false,
    bossVariant: 'carrier',
    bossName: 'THERMAL CARRIER MK-II',
    bossHp: 240,
    durationSec: 84,
    waves: [
      { atSec: 1.5, kind: 'manta', xNorm: 0.22, count: 5, intervalSec: 0.28, dxNorm: 0.12, sway: 25, vy: 1.15, hp: 2, palette: 'ochre' },
      { atSec: 5.0, kind: 'turret', xNorm: 0.2, hp: 6 },
      { atSec: 5.2, kind: 'turret', xNorm: 0.8, hp: 6, drop: 'P' },
      { atSec: 9.0, kind: 'manta', xNorm: 0.8, count: 5, intervalSec: 0.28, dxNorm: -0.12, sway: -25, vy: 1.18, hp: 3, palette: 'crimson' },
      { atSec: 14.0, kind: 'truck', xNorm: 0.35, hp: 5, truckKind: 1 },
      { atSec: 15.0, kind: 'truck', xNorm: 0.65, hp: 5, truckKind: 1, drop: 'M' },
      { atSec: 19.0, kind: 'gunship', xNorm: 0.5, hp: 30, palette: 'crimson', drop: 'P' },
      { atSec: 25.0, kind: 'manta', xNorm: 0.15, count: 6, intervalSec: 0.24, dxNorm: 0.14, sway: 26, vy: 1.24, hp: 3, palette: 'deep' },
      { atSec: 30.0, kind: 'turret', xNorm: 0.18, hp: 7 },
      { atSec: 31.0, kind: 'turret', xNorm: 0.82, hp: 7, drop: 'B' },
      { atSec: 35.0, kind: 'manta', xNorm: 0.5, count: 6, intervalSec: 0.22, dxNorm: 0, sway: 32, vy: 1.28, hp: 3, palette: 'crimson' },
      { atSec: 41.0, kind: 'gunship', xNorm: 0.28, hp: 32, palette: 'slate' },
      { atSec: 42.0, kind: 'gunship', xNorm: 0.72, hp: 32, palette: 'crimson', drop: 'P' },
      { atSec: 48.0, kind: 'truck', xNorm: 0.25, hp: 6, truckKind: 0 },
      { atSec: 49.0, kind: 'truck', xNorm: 0.75, hp: 6, truckKind: 0, drop: 'M' },
      { atSec: 53.0, kind: 'manta', xNorm: 0.18, count: 6, intervalSec: 0.22, dxNorm: 0.12, sway: 28, vy: 1.3, hp: 3, palette: 'ochre' },
      { atSec: 59.0, kind: 'turret', xNorm: 0.5, hp: 8, drop: '1' },
      { atSec: 63.0, kind: 'gunship', xNorm: 0.5, hp: 36, palette: 'crimson', drop: 'B' },
      { atSec: 70.0, kind: 'manta', xNorm: 0.82, count: 5, intervalSec: 0.22, dxNorm: -0.14, sway: -26, vy: 1.3, hp: 3, palette: 'crimson' },
      { atSec: 76.0, kind: 'boss', xNorm: 0.5, hp: 240, bossVariant: 'carrier' },
    ],
  },
  {
    id: 3,
    code: 'RIOT 09',
    title: 'SECTOR 03 // RIOT 09',
    subtitle: 'STORM FLEET & CITADEL DECK',
    mapIndex: 2,
    mapHeight: 2600,
    scrollSpeed: 0.46,
    sparkleOcean: true,
    bossVariant: 'citadel',
    bossName: 'AEGIS FORTRESS RIOT-IV',
    bossHp: 340,
    durationSec: 92,
    waves: [
      { atSec: 1.5, kind: 'manta', xNorm: 0.2, count: 6, intervalSec: 0.24, dxNorm: 0.12, sway: 26, vy: 1.25, hp: 3, palette: 'deep' },
      { atSec: 5.5, kind: 'manta', xNorm: 0.8, count: 6, intervalSec: 0.24, dxNorm: -0.12, sway: -26, vy: 1.25, hp: 3, palette: 'crimson', drop: 'P' },
      { atSec: 10.0, kind: 'turret', xNorm: 0.28, hp: 7 },
      { atSec: 10.5, kind: 'turret', xNorm: 0.72, hp: 7, drop: 'M' },
      { atSec: 15.0, kind: 'gunship', xNorm: 0.35, hp: 34, palette: 'crimson' },
      { atSec: 16.0, kind: 'gunship', xNorm: 0.65, hp: 34, palette: 'slate', drop: 'B' },
      { atSec: 23.0, kind: 'manta', xNorm: 0.5, count: 7, intervalSec: 0.2, dxNorm: 0, sway: 35, vy: 1.32, hp: 3, palette: 'ochre', drop: 'P' },
      { atSec: 29.0, kind: 'truck', xNorm: 0.25, hp: 6, truckKind: 0 },
      { atSec: 30.0, kind: 'truck', xNorm: 0.75, hp: 6, truckKind: 0 },
      { atSec: 34.0, kind: 'turret', xNorm: 0.5, hp: 9, drop: 'M' },
      { atSec: 39.0, kind: 'gunship', xNorm: 0.5, hp: 42, palette: 'crimson', drop: 'P' },
      { atSec: 46.0, kind: 'manta', xNorm: 0.15, count: 6, intervalSec: 0.2, dxNorm: 0.14, sway: 28, vy: 1.36, hp: 4, palette: 'crimson' },
      { atSec: 51.0, kind: 'manta', xNorm: 0.85, count: 6, intervalSec: 0.2, dxNorm: -0.14, sway: -28, vy: 1.36, hp: 4, palette: 'deep', drop: 'B' },
      { atSec: 57.0, kind: 'turret', xNorm: 0.2, hp: 8 },
      { atSec: 57.5, kind: 'turret', xNorm: 0.8, hp: 8, drop: '1' },
      { atSec: 63.0, kind: 'gunship', xNorm: 0.28, hp: 38, palette: 'crimson' },
      { atSec: 64.0, kind: 'gunship', xNorm: 0.72, hp: 38, palette: 'crimson', drop: 'M' },
      { atSec: 71.0, kind: 'manta', xNorm: 0.5, count: 7, intervalSec: 0.19, dxNorm: 0, sway: 36, vy: 1.4, hp: 4, palette: 'crimson' },
      { atSec: 79.0, kind: 'boss', xNorm: 0.5, hp: 340, bossVariant: 'citadel' },
    ],
  },
];
