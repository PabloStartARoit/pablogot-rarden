export type AspectMode = 'auto' | '4:3' | 'vertical';
export type DifficultyMode = 'normal' | 'ace';

export interface HighScoreEntry {
  name: string;
  score: number;
  stage: string;
}

export interface GameSettings {
  crt: boolean;
  muted: boolean;
  aspect: AspectMode;
  difficulty: DifficultyMode;
  autoFire: boolean;
}

const SETTINGS_KEY = 'pablogot_rarden_settings_v1';
const SCORES_KEY = 'pablogot_rarden_scores_v1';

const DEFAULT_SETTINGS: GameSettings = {
  crt: true,
  muted: false,
  aspect: 'auto',
  difficulty: 'normal',
  autoFire: true,
};

const SEED_SCORES: HighScoreEntry[] = [
  { name: 'PAB', score: 97600, stage: 'ALL' },
  { name: 'RIO', score: 84200, stage: 'ST3' },
  { name: 'ARC', score: 67230, stage: 'ST1' },
  { name: 'FLR', score: 52800, stage: 'ST2' },
  { name: 'X01', score: 44830, stage: 'ST1' },
  { name: 'SU2', score: 31500, stage: 'ST1' },
  { name: 'PMI', score: 22400, stage: 'ST1' },
  { name: 'ACE', score: 15000, stage: 'ST1' },
];

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage quota errors
  }
}

export function loadHighScores(): HighScoreEntry[] {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return [...SEED_SCORES];
    const parsed = JSON.parse(raw) as HighScoreEntry[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...SEED_SCORES];
    return parsed.slice(0, 8);
  } catch {
    return [...SEED_SCORES];
  }
}

export function saveHighScore(entry: HighScoreEntry): HighScoreEntry[] {
  const list = [...loadHighScores(), entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  return list;
}

export function getTopScore(): number {
  const list = loadHighScores();
  return list[0]?.score ?? 97600;
}
