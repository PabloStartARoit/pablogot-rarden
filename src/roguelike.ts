import { BossVariant, PickupKind, WaveEvent } from './stages';
import { DifficultyMode } from './storage';

export type PerkId =
  | 'vulcan'
  | 'missile'
  | 'drones'
  | 'plasma'
  | 'reactor'
  | 'shield'
  | 'thruster'
  | 'napalm'
  | 'magnet'
  | 'bounty'
  | 'repair'
  | 'phoenix';

export type PerkRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface PerkDef {
  id: PerkId;
  name: string;
  desc: string;
  rarity: PerkRarity;
  maxStacks: number; // 0 = unlimited consumable
  color: string;
  icon: string;
  weight: number;
}

export const PERK_DEFS: PerkDef[] = [
  { id: 'vulcan', name: '火神增幅', desc: '主炮弹幕等级 +1，伤害 +20%', rarity: 'common', maxStacks: 4, color: '#ff6530', icon: 'V', weight: 10 },
  { id: 'missile', name: '追踪蜂群', desc: '自动发射索敌导弹，每层 +1 枚', rarity: 'rare', maxStacks: 4, color: '#36c2c2', icon: 'M', weight: 9 },
  { id: 'drones', name: '双子僚机', desc: '部署 PMI / S/U 浮游僚机协同火力', rarity: 'epic', maxStacks: 3, color: '#55dcff', icon: 'D', weight: 7 },
  { id: 'plasma', name: '高压镭射', desc: '激光更宽、伤害+30%、能耗降低且蓄力更快', rarity: 'rare', maxStacks: 4, color: '#1464dc', icon: 'K', weight: 8 },
  { id: 'reactor', name: '三叶草反应堆', desc: '擦弹/击杀自动充能炸弹，大招 +35%', rarity: 'epic', maxStacks: 3, color: '#83e4da', icon: 'R', weight: 7 },
  { id: 'shield', name: '量子护盾', desc: '抵挡 1 次致命伤害并自动再生', rarity: 'epic', maxStacks: 3, color: '#55dcff', icon: 'S', weight: 7 },
  { id: 'thruster', name: '极速推进', desc: '移速 +14%，擦弹范围与得分 +35%', rarity: 'common', maxStacks: 3, color: '#fadc75', icon: 'T', weight: 8 },
  { id: 'napalm', name: '连锁爆破', desc: '击毁敌机迸发破片溅射周围敌人', rarity: 'rare', maxStacks: 3, color: '#ffa050', icon: 'N', weight: 8 },
  { id: 'magnet', name: '引力磁暴', desc: '超大吸附范围，超载延长 +3 秒', rarity: 'common', maxStacks: 3, color: '#c7bf75', icon: 'G', weight: 8 },
  { id: 'bounty', name: '赏金协议', desc: '连杀倍率上限 +2.5x，得分 +25%', rarity: 'rare', maxStacks: 3, color: '#fadc75', icon: '$', weight: 7 },
  { id: 'repair', name: '紧急维修', desc: '恢复 +1 生命并 +1 战术炸弹', rarity: 'common', maxStacks: 0, color: '#83e4da', icon: '+', weight: 8 },
  { id: 'phoenix', name: '涅槃核心', desc: '坠毁时全屏三叶草核爆复活一次', rarity: 'legendary', maxStacks: 1, color: '#fff19c', icon: '★', weight: 3 },
];

export type PerkStacks = Partial<Record<PerkId, number>>;

export function getPerkStack(stacks: PerkStacks, id: PerkId): number {
  return stacks[id] ?? 0;
}

export function getTotalPerkCount(stacks: PerkStacks): number {
  return Object.values(stacks).reduce((sum, n) => sum + (n ?? 0), 0);
}

export function rollPerkChoices(stacks: PerkStacks, lives: number, maxLives: number): PerkDef[] {
  const pool = PERK_DEFS.filter((def) => {
    if (def.maxStacks > 0 && getPerkStack(stacks, def.id) >= def.maxStacks) return false;
    if (def.id === 'repair' && lives >= maxLives && maxLives >= 6) return false;
    return true;
  });

  const choices: PerkDef[] = [];
  const available = [...pool];
  while (choices.length < 3 && available.length > 0) {
    const totalW = available.reduce((s, p) => s + p.weight, 0);
    let r = Math.random() * totalW;
    let pickIdx = 0;
    for (let i = 0; i < available.length; i++) {
      r -= available[i].weight;
      if (r <= 0) {
        pickIdx = i;
        break;
      }
    }
    choices.push(available[pickIdx]);
    available.splice(pickIdx, 1);
  }
  return choices;
}

export interface EndlessWaveSpec {
  waveNum: number;
  sector: number;
  biomeIdx: 0 | 1 | 2;
  loop: number;
  sectorCode: string;
  title: string;
  subtitle: string;
  sparkleOcean: boolean;
  isBossWave: boolean;
  isEliteWave: boolean;
  grantDraftAfter: boolean;
  bossVariant: BossVariant;
  bossName: string;
  hpScale: number;
  bulletSpeedScale: number;
  scrollSpeed: number;
  events: WaveEvent[];
}

const BIOMES: Array<{
  codePrefix: string;
  sub: string;
  sparkle: boolean;
  bossVariant: BossVariant;
  bossName: string;
}> = [
  { codePrefix: 'BAY', sub: 'COASTAL RUNWAY 04', sparkle: true, bossVariant: 'cruiser', bossName: 'CRUISER X-04' },
  { codePrefix: 'FLIR', sub: 'THERMAL CANYON', sparkle: false, bossVariant: 'carrier', bossName: 'CARRIER MK-II' },
  { codePrefix: 'RIOT', sub: 'STORM CITADEL', sparkle: true, bossVariant: 'citadel', bossName: 'FORTRESS RIOT-IV' },
];

export function generateEndlessWave(waveNum: number, difficulty: DifficultyMode): EndlessWaveSpec {
  const sector = Math.floor((waveNum - 1) / 4) + 1;
  const subWave = ((waveNum - 1) % 4) + 1; // 1..4
  const biomeIdx = ((sector - 1) % 3) as 0 | 1 | 2;
  const loop = Math.floor((sector - 1) / 3) + 1;
  const biome = BIOMES[biomeIdx];
  const isBossWave = subWave === 4;
  const isEliteWave = subWave === 3;
  const grantDraftAfter = waveNum === 2 || isBossWave || (waveNum >= 6 && subWave === 2);

  const diffMul = difficulty === 'ace' ? 1.35 : 1.0;
  const hpScale = (1 + 0.22 * (waveNum - 1) + 0.016 * (waveNum - 1) * (waveNum - 1)) * diffMul;
  const bulletSpeedScale = Math.min(1.85, 1 + 0.032 * (waveNum - 1)) * (difficulty === 'ace' ? 1.15 : 1.0);
  const scrollSpeed = Math.min(0.68, 0.48 + (loop - 1) * 0.04 + subWave * 0.015);
  const sectorCode = `${biome.codePrefix} ${String(sector).padStart(2, '0')}-W${subWave}`;

  const palCycle: Array<'slate' | 'deep' | 'ochre' | 'crimson'> = ['slate', 'deep', 'ochre', 'crimson'];
  const pickPal = (offset: number) => palCycle[(waveNum + offset) % palCycle.length];

  const events: WaveEvent[] = [];

  if (isBossWave) {
    // Escort wave followed by Sector Boss
    events.push({
      atSec: 0.8,
      kind: 'manta',
      xNorm: 0.2,
      count: Math.min(6, 3 + loop),
      intervalSec: 0.28,
      dxNorm: 0.14,
      sway: 24,
      vy: 1.2 + Math.min(0.4, loop * 0.08),
      hp: 2,
      palette: pickPal(0),
      drop: 'P',
    });
    events.push({
      atSec: 3.0,
      kind: 'boss',
      xNorm: 0.5,
      hp: Math.round((biomeIdx === 2 ? 290 : biomeIdx === 1 ? 225 : 165) * hpScale),
      bossVariant: biome.bossVariant,
    });
  } else {
    const squadSize = Math.min(8, 4 + Math.floor(waveNum / 3));
    const speedY = 1.08 + Math.min(0.55, waveNum * 0.032);
    const pattern = (waveNum + sector) % 3;

    // Opening squadron
    events.push({
      atSec: 0.6,
      kind: 'manta',
      xNorm: pattern === 0 ? 0.18 : 0.82,
      count: squadSize,
      intervalSec: Math.max(0.18, 0.34 - loop * 0.03),
      dxNorm: pattern === 0 ? 0.14 : -0.14,
      sway: 22 + (waveNum % 3) * 6,
      vy: speedY,
      hp: 2,
      palette: pickPal(0),
      drop: subWave === 1 ? 'P' : 'M',
    });

    // Ground defense pair
    events.push({
      atSec: 3.2,
      kind: subWave % 2 === 1 ? 'turret' : 'truck',
      xNorm: 0.26,
      hp: 5,
      truckKind: (waveNum % 2) as 0 | 1,
    });
    events.push({
      atSec: 3.6,
      kind: subWave % 2 === 1 ? 'turret' : 'truck',
      xNorm: 0.74,
      hp: 5,
      truckKind: ((waveNum + 1) % 2) as 0 | 1,
      drop: waveNum % 3 === 0 ? 'B' : undefined,
    });

    // Counter squadron
    events.push({
      atSec: 5.5,
      kind: 'manta',
      xNorm: 0.5,
      count: squadSize,
      intervalSec: Math.max(0.18, 0.30 - loop * 0.025),
      dxNorm: 0,
      sway: 30,
      vy: speedY + 0.08,
      hp: 3,
      palette: pickPal(2),
      drop: subWave === 2 ? 'M' : undefined,
    });

    // Mid-wave heavy gunships / elite encounter
    if (isEliteWave || waveNum >= 2) {
      const gunCount = isEliteWave ? Math.min(3, 1 + Math.floor((loop + 1) / 2)) : 1;
      for (let g = 0; g < gunCount; g++) {
        const dropKind: PickupKind | undefined =
          g === gunCount - 1 ? (isEliteWave ? 'M' : 'P') : undefined;
        events.push({
          atSec: 7.4 + g * 1.1,
          kind: 'gunship',
          xNorm: gunCount === 1 ? 0.5 : gunCount === 2 ? (g === 0 ? 0.3 : 0.7) : 0.25 + g * 0.25,
          hp: isEliteWave ? 28 : 22,
          palette: g % 2 === 0 ? 'crimson' : 'slate',
          drop: dropKind,
        });
      }
    }

    // Closing blitz
    events.push({
      atSec: 10.2,
      kind: 'manta',
      xNorm: pattern === 0 ? 0.8 : 0.2,
      count: Math.min(8, 3 + Math.floor(waveNum / 2)),
      intervalSec: Math.max(0.16, 0.28 - loop * 0.02),
      dxNorm: pattern === 0 ? -0.15 : 0.15,
      sway: 26,
      vy: speedY + 0.14,
      hp: 3,
      palette: 'crimson',
      drop: subWave === 3 && waveNum % 8 === 3 ? '1' : undefined,
    });
  }

  return {
    waveNum,
    sector,
    biomeIdx,
    loop,
    sectorCode,
    title: isBossWave ? `BOSS // ${biome.bossName}` : `WAVE ${waveNum} // ${biome.codePrefix} ${String(sector).padStart(2, '0')}`,
    subtitle: isBossWave ? `SECTOR ${sector} LOOP ${loop}` : isEliteWave ? 'ELITE SQUADRON DETECTED' : biome.sub,
    sparkleOcean: biome.sparkle,
    isBossWave,
    isEliteWave,
    grantDraftAfter,
    bossVariant: biome.bossVariant,
    bossName: biome.bossName,
    hpScale,
    bulletSpeedScale,
    scrollSpeed,
    events,
  };
}
