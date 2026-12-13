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

/** 1992 WS.EXE DS:0x0d40 / DS:0x0edc 八陣基礎戰力權重（魚鱗/鶴翼/雁行/長蛇=1, 偃月=2, 弓矢=3, 衡軛=4, 八方=5） */
export const FORMATION_POWER = [1, 1, 1, 1, 2, 3, 4, 5] as const;

/** 1992 WS.EXE DS:0x0AEA 十種地形防禦加權與移動消耗（255 = 不可通行） */
export const TERRAIN_META: Record<
  number,
  { name: string; moveCost: number; defBonus: number; defVal: number; impassable: boolean; color: string; stroke: string }
> = {
  0: { name: '邊界', moveCost: 255, defBonus: 0, defVal: 255, impassable: true, color: '#141210', stroke: '#221e1a' },
  1: { name: '平原', moveCost: 1, defBonus: 2, defVal: 2, impassable: false, color: '#2b3324', stroke: '#3c4732' },
  2: { name: '丘陵', moveCost: 2, defBonus: 3, defVal: 3, impassable: false, color: '#3b3725', stroke: '#524c34' },
  3: { name: '荒原', moveCost: 2, defBonus: 1, defVal: 1, impassable: false, color: '#352f28', stroke: '#4c4338' },
  4: { name: '山地', moveCost: 3, defBonus: 3, defVal: 3, impassable: false, color: '#3c3128', stroke: '#57473a' },
  5: { name: '峻嶺', moveCost: 255, defBonus: 0, defVal: 255, impassable: true, color: '#241e1c', stroke: '#3b322e' },
  6: { name: '城池', moveCost: 3, defBonus: 4, defVal: 4, impassable: false, color: '#4d2b24', stroke: '#b83b2a' },
  7: { name: '沼澤', moveCost: 2, defBonus: 1, defVal: 1, impassable: false, color: '#1f332c', stroke: '#2e4d42' },
  8: { name: '河川', moveCost: 3, defBonus: 1, defVal: 1, impassable: false, color: '#1c3242', stroke: '#2b4d66' },
  9: { name: '深潭', moveCost: 255, defBonus: 0, defVal: 255, impassable: true, color: '#132230', stroke: '#1f3a52' },
};

export const STANCE_META: Record<
  'hold' | 'advance' | 'attack' | 'skirmish' | 'retreat',
  { label: string; atkMod: number; defMod: number; desc: string }
> = {
  hold: { label: '嚴陣以待', atkMod: 1.0, defMod: 1.0, desc: '固守原地不主動移動，僅迎擊鄰格敵軍' },
  advance: { label: '列陣前進', atkMod: 1.0, defMod: 1.0, desc: '穩步推進接敵，遇敵立即交戰' },
  attack: { label: '展開攻擊', atkMod: 1.0, defMod: 1.0, desc: '全軍猛進，優先搶攻敵軍與城池' },
  skirmish: { label: '且戰且退', atkMod: 1.0, defMod: 1.0, desc: '善用計策牽制，兵少時拉開距離保存實力' },
  retreat: { label: '撤離戰區', atkMod: 1.0, defMod: 1.0, desc: '往後方邊界移動，抵邊緣即安全撤離戰區' },
};
