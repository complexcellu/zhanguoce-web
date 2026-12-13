export type GeneralStatus = 0 | 1 | 2 | 3 | 4 | 5 | 6;
// 0=宰相, 1=城守, 2=武將, 3=在野, 4=未出, 5=死亡, 6=囚犯

export type TreatyStatus = 0 | 1 | 2;
// 0=中立, 1=同盟國, 2=交戰國

export type TacticStance = 'hold' | 'advance' | 'attack' | 'skirmish' | 'retreat';

export interface CountryMeta {
  id: number;
  name: string;
  short: string;
  title: string;
  color: string;
  accent: string;
  egaColor: string;
  poem: string[];
}

export interface FormationMeta {
  id: number;
  name: string;
  short: string;
  grid: number[][];
}

export interface CityStatic {
  id: number;
  name: string;
  x: number;
  y: number;
  seedX: number;
  seedY: number;
  maxWall: number;
  neighbors: number[];
  battleMap: number[][]; // 14 rows x 15 cols (terrain 1..9)
}

export interface GeneralBase {
  id: number;
  name: string;
  zhi: number; // 智
  xin: number; // 信
  ren: number; // 仁
  yong: number; // 勇
  yan: number; // 嚴
  appearYearBC: number;
  lifespan: number;
}

export interface CityBudgets {
  support: number;     // 民心
  training: number;    // 訓練
  agriculture: number; // 農業
  commerce: number;    // 市鎮/商業
  flood: number;       // 防洪
}

export interface CityState {
  id: number;
  owner: number;
  gold: number;
  grain: number;
  support: number;
  population: number;
  agriculture: number;
  commerce: number;
  floodControl: number;
  wall: number;
  adminMode: number; // 0=中央接管, 1=地方自治
  governorId: number;
  budget?: number;
  budgets: CityBudgets;
}

export interface GeneralState {
  id: number;
  name: string;
  zhi: number;
  xin: number;
  ren: number;
  yong: number;
  yan: number;
  appearYearBC: number;
  lifespan: number;
  loyalty: number;
  troops: number;      // unit: 100 men (0..100 => 0..10,000)
  training: number;    // 0..100
  cityId: number;
  status: GeneralStatus;
  chariots: number;    // 0..100
  weaponRate: number;  // 0..100
  formations: number[]; // length 8
  power?: number;
  ageYears: number;
  acted?: boolean;
}

export interface CountryState {
  id: number;
  capitalId: number;   // 0 if eliminated
  pmId: number;        // 宰相
  officials: [number, number, number, number]; // [大將軍, 大司農, 大司商, 大司洪]
  suzerainId: number | null;
}

export interface DiplomacyEntry {
  relation: number;
  status: TreatyStatus;
}

export interface BattleUnit {
  uid: string;
  generalId: number;
  name: string;
  side: 'atk' | 'def';
  roleIndex: number; // 0..4 (右翼, 右副, 中陣, 左副, 左翼)
  row: number;
  col: number;
  troops: number;     // 0..100 (×100 men)
  chariots: number;   // 0..100
  training: number;   // 0..100
  weaponRate: number; // 0..100
  morale: number;     // 0..100
  stance: TacticStance;
  acted: boolean;
  isCityGarrison: boolean;
}

export interface BattleState {
  fromCityId: number;
  targetCityId: number;
  attackerCountryId: number;
  defenderCountryId: number;
  attackerFormationId: number;
  defenderFormationId: number;
  turn: number;
  maxTurns: number;
  activeSide: 'atk' | 'def';
  map: number[][]; // 14 x 15
  wallHp: number;
  units: BattleUnit[];
  logs: string[];
  result: 'ongoing' | 'atk_win' | 'def_win';
}

export interface LogEntry {
  id: number;
  yearBC: number;
  month: number;
  type: 'info' | 'war' | 'diplo' | 'disaster' | 'cheat';
  text: string;
}

export interface GameState {
  scenarioId: number;
  scenarioName: string;
  playerCountryId: number;
  yearBC: number;
  month: number;
  turnCount: number;
  cities: Record<number, CityState>;
  generals: Record<number, GeneralState>;
  countries: Record<number, CountryState>;
  diplomacy: Record<number, Record<number, DiplomacyEntry>>;
  battle: BattleState | null;
  winnerCountryId: number | null;
  logs: LogEntry[];
  nextLogId: number;
  lastEventVisual?: { frame: number; title: string; detail: string; imageUrl?: string } | null;
  settings: {
    soundEnabled: boolean;
    animEnabled: boolean;
    bgmEnabled?: boolean;
  };
}

export type CheatId =
  | 'fast_unify'
  | 'rich_granary'
  | 'strong_army'
  | 'develop_city'
  | 'overlord'
  | 'summon_guiguzi';

export interface SaveSlotMeta {
  slot: number;
  occupied: boolean;
  savedAt?: string;
  scenarioName?: string;
  countryId?: number;
  countryName?: string;
  yearBC?: number;
  month?: number;
  cityCount?: number;
}
