export type AspectMode = 'auto' | '4:3' | 'vertical';
export type DifficultyMode = 'normal' | 'ace';

export interface HighScoreEntry {
  name: string;
  score: number;
  wave: number;
  sector: number;
  kills: number;
  maxCombo: number;
  difficulty: DifficultyMode;
  perks: number;
  date: string;
}

export interface CareerStats {
  totalRuns: number;
  totalKills: number;
  bestScore: number;
  bestWave: number;
  bestSector: number;
  bestCombo: number;
  lastCallsign: string;
}

export interface GameSettings {
  crt: boolean;
  muted: boolean;
  aspect: AspectMode;
  difficulty: DifficultyMode;
  autoFire: boolean;
}

const SETTINGS_KEY = 'pablogot_rarden_settings_v1';
const SCORES_KEY = 'pablogot_rarden_scores_v2';
const SCORES_LEGACY_KEY = 'pablogot_rarden_scores_v1';
const CAREER_KEY = 'pablogot_rarden_career_v2';

const DEFAULT_SETTINGS: GameSettings = {
  crt: true,
  muted: false,
  aspect: 'auto',
  difficulty: 'normal',
  autoFire: true,
};

const DEFAULT_CAREER: CareerStats = {
  totalRuns: 0,
  totalKills: 0,
  bestScore: 97600,
  bestWave: 12,
  bestSector: 3,
  bestCombo: 24,
  lastCallsign: 'PAB',
};

const SEED_SCORES: HighScoreEntry[] = [
  { name: 'PAB', score: 97600, wave: 12, sector: 3, kills: 186, maxCombo: 24, difficulty: 'normal', perks: 5, date: '2026-12-30' },
  { name: 'RIO', score: 84200, wave: 10, sector: 3, kills: 152, maxCombo: 19, difficulty: 'normal', perks: 4, date: '2026-12-30' },
  { name: 'ARC', score: 67230, wave: 8, sector: 2, kills: 121, maxCombo: 16, difficulty: 'normal', perks: 3, date: '2026-12-30' },
  { name: 'FLR', score: 52800, wave: 6, sector: 2, kills: 94, maxCombo: 13, difficulty: 'normal', perks: 2, date: '2026-12-30' },
  { name: 'X01', score: 44830, wave: 4, sector: 1, kills: 70, maxCombo: 11, difficulty: 'normal', perks: 1, date: '2026-12-30' },
  { name: 'SU2', score: 31500, wave: 3, sector: 1, kills: 48, maxCombo: 8, difficulty: 'normal', perks: 1, date: '2026-12-30' },
  { name: 'PMI', score: 22400, wave: 2, sector: 1, kills: 31, maxCombo: 6, difficulty: 'normal', perks: 0, date: '2026-12-30' },
  { name: 'ACE', score: 15000, wave: 1, sector: 1, kills: 18, maxCombo: 4, difficulty: 'normal', perks: 0, date: '2026-12-30' },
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

function normalizeEntry(raw: Partial<HighScoreEntry>): HighScoreEntry {
  return {
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name.slice(0, 3).toUpperCase() : 'ACE',
    score: typeof raw.score === 'number' && Number.isFinite(raw.score) ? Math.floor(raw.score) : 0,
    wave: typeof raw.wave === 'number' && raw.wave >= 1 ? Math.floor(raw.wave) : 4,
    sector: typeof raw.sector === 'number' && raw.sector >= 1 ? Math.floor(raw.sector) : 1,
    kills: typeof raw.kills === 'number' && raw.kills >= 0 ? Math.floor(raw.kills) : 0,
    maxCombo: typeof raw.maxCombo === 'number' && raw.maxCombo >= 1 ? Math.floor(raw.maxCombo) : 1,
    difficulty: raw.difficulty === 'ace' ? 'ace' : 'normal',
    perks: typeof raw.perks === 'number' && raw.perks >= 0 ? Math.floor(raw.perks) : 0,
    date: typeof raw.date === 'string' ? raw.date : '',
  };
}

export function loadHighScores(): HighScoreEntry[] {
  try {
    const raw = localStorage.getItem(SCORES_KEY) ?? localStorage.getItem(SCORES_LEGACY_KEY);
    if (!raw) return [...SEED_SCORES];
    const parsed = JSON.parse(raw) as Partial<HighScoreEntry>[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...SEED_SCORES];
    return parsed
      .map(normalizeEntry)
      .sort((a, b) => b.score - a.score || b.wave - a.wave)
      .slice(0, 10);
  } catch {
    return [...SEED_SCORES];
  }
}

export function loadCareerStats(): CareerStats {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (!raw) return { ...DEFAULT_CAREER };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : DEFAULT_CAREER.bestScore,
      bestWave: typeof parsed.bestWave === 'number' ? parsed.bestWave : DEFAULT_CAREER.bestWave,
      bestSector: typeof parsed.bestSector === 'number' ? parsed.bestSector : DEFAULT_CAREER.bestSector,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : DEFAULT_CAREER.bestCombo,
      lastCallsign: typeof parsed.lastCallsign === 'string' && parsed.lastCallsign.length === 3 ? parsed.lastCallsign : 'PAB',
    };
  } catch {
    return { ...DEFAULT_CAREER };
  }
}

export function recordRunStats(entry: Omit<HighScoreEntry, 'date'>): {
  highScores: HighScoreEntry[];
  career: CareerStats;
  rank: number;
} {
  const today = new Date().toISOString().slice(0, 10);
  const full: HighScoreEntry = { ...entry, date: today };
  const merged = [...loadHighScores(), full]
    .sort((a, b) => b.score - a.score || b.wave - a.wave)
    .slice(0, 10);

  const rank = merged.findIndex(
    (e) => e.name === full.name && e.score === full.score && e.wave === full.wave && e.date === full.date
  );

  const prev = loadCareerStats();
  const career: CareerStats = {
    totalRuns: prev.totalRuns + 1,
    totalKills: prev.totalKills + entry.kills,
    bestScore: Math.max(prev.bestScore, entry.score, merged[0]?.score ?? 0),
    bestWave: Math.max(prev.bestWave, entry.wave),
    bestSector: Math.max(prev.bestSector, entry.sector),
    bestCombo: Math.max(prev.bestCombo, entry.maxCombo),
    lastCallsign: entry.name.toUpperCase().slice(0, 3).padEnd(3, 'A'),
  };

  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(merged));
    localStorage.setItem(CAREER_KEY, JSON.stringify(career));
  } catch {
    // ignore storage quota errors
  }

  return { highScores: merged, career, rank };
}

export function getTopScore(): number {
  const list = loadHighScores();
  return list[0]?.score ?? 97600;
}
