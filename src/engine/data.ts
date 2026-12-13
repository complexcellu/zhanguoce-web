import rawData from '../data/gameData.json';
import type { CityStatic, CountryMeta, FormationMeta, GeneralBase } from './types';

export interface ScenarioRaw {
  id: number;
  name: string;
  subtitle: string;
  description: string;
  yearBC: number;
  month: number;
  cities: Array<{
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
    adminMode: number;
    governorId: number;
    budget?: number;
  }>;
  generals: Array<{
    id: number;
    loyalty: number;
    troops: number;
    training: number;
    cityId: number;
    status: number;
    chariots: number;
    weaponRate: number;
    formations: number[];
    power?: number;
  }>;
  countries: Array<{
    id: number;
    capitalId: number;
    pmId: number;
    officials: [number, number, number, number];
    suzerainId: number | null;
  }>;
  diplomacy: Record<string, Record<string, { relation: number; status: number }>>;
}

export interface GameDataBundle {
  countries: CountryMeta[];
  formations: FormationMeta[];
  citiesStatic: CityStatic[];
  generalsBase: GeneralBase[];
  scenarios: ScenarioRaw[];
}

export const GAME_DATA = rawData as unknown as GameDataBundle;

export const COUNTRY_META_MAP: Record<number, CountryMeta> = Object.fromEntries(
  GAME_DATA.countries.map((c) => [c.id, c])
);

export const CITY_STATIC_MAP: Record<number, CityStatic> = Object.fromEntries(
  GAME_DATA.citiesStatic.map((c) => [c.id, c])
);

export const GENERAL_BASE_MAP: Record<number, GeneralBase> = Object.fromEntries(
  GAME_DATA.generalsBase.map((g) => [g.id, g])
);

export const STATUS_LABELS: Record<number, string> = {
  0: '宰相',
  1: '城守',
  2: '武將',
  3: '在野',
  4: '未出',
  5: '死亡',
  6: '囚犯',
};

export const OFFICIAL_TITLES = ['大將軍', '大司農', '大司商', '大司洪'] as const;

export const TERRAIN_META: Record<
  number,
  { name: string; moveCost: number; defBonus: number; color: string; stroke: string }
> = {
  1: { name: '平原', moveCost: 1, defBonus: 0, color: '#2b3324', stroke: '#3c4732' },
  2: { name: '丘陵', moveCost: 2, defBonus: 15, color: '#3b3725', stroke: '#524c34' },
  3: { name: '林地', moveCost: 2, defBonus: 20, color: '#1d3324', stroke: '#2c4d36' },
  4: { name: '河川', moveCost: 3, defBonus: -10, color: '#1c3242', stroke: '#2b4d66' },
  5: { name: '山地', moveCost: 3, defBonus: 25, color: '#3c3128', stroke: '#57473a' },
  6: { name: '城池', moveCost: 1, defBonus: 35, color: '#4d2b24', stroke: '#b83b2a' },
  7: { name: '荒地', moveCost: 1, defBonus: 0, color: '#352f28', stroke: '#4c4338' },
  8: { name: '峻嶺', moveCost: 4, defBonus: 30, color: '#2d2624', stroke: '#4b403c' },
  9: { name: '險關', moveCost: 2, defBonus: 40, color: '#45352b', stroke: '#d4af37' },
};

export const STANCE_META: Record<
  'hold' | 'advance' | 'attack' | 'skirmish' | 'retreat',
  { label: string; atkMod: number; defMod: number; desc: string }
> = {
  hold: { label: '嚴陣以待', atkMod: 0.9, defMod: 1.25, desc: '防禦強化，適合守陣' },
  advance: { label: '列陣前進', atkMod: 1.0, defMod: 1.0, desc: '攻守平衡，穩定推進' },
  attack: { label: '展開攻擊', atkMod: 1.25, defMod: 0.85, desc: '猛烈強攻，防禦略降' },
  skirmish: { label: '且戰且退', atkMod: 0.85, defMod: 1.15, desc: '保存戰力，降低傷亡' },
  retreat: { label: '撤離戰區', atkMod: 0.6, defMod: 0.9, desc: '準備撤回出發城池' },
};
