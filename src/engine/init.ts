import { CITY_STATIC_MAP, COUNTRY_META_MAP, GAME_DATA, GENERAL_BASE_MAP } from './data';
import type {
  CityState,
  CountryState,
  DiplomacyEntry,
  GameState,
  GeneralState,
  GeneralStatus,
  TreatyStatus,
} from './types';

export function createNewGame(scenarioId: number, playerCountryId: number): GameState {
  const scen = GAME_DATA.scenarios[scenarioId] ?? GAME_DATA.scenarios[0];

  const cities: Record<number, CityState> = {};
  for (const c of scen.cities) {
    const initBudget = c.budget ?? Math.max(10, Math.floor(c.gold / 8));
    cities[c.id] = {
      ...c,
      adminMode: c.owner === playerCountryId ? 0 : 1,
      budget: initBudget,
      budgets: {
        support: 4,
        training: 4,
        agriculture: 6,
        commerce: 6,
        flood: 4,
      },
    };
  }

  const generals: Record<number, GeneralState> = {};
  for (const g of scen.generals) {
    const base = GENERAL_BASE_MAP[g.id];
    generals[g.id] = {
      id: g.id,
      name: base.name,
      zhi: base.zhi,
      xin: base.xin,
      ren: base.ren,
      yong: base.yong,
      yan: base.yan,
      appearYearBC: base.appearYearBC,
      lifespan: base.lifespan,
      loyalty: g.loyalty,
      troops: g.troops,
      training: g.training,
      cityId: g.cityId,
      status: g.status as GeneralStatus,
      chariots: g.chariots,
      weaponRate: g.weaponRate,
      formations: [...g.formations],
      power: g.power ?? 0,
      ageYears: Math.max(0, base.appearYearBC - scen.yearBC),
      acted: false,
    };
  }

  const countries: Record<number, CountryState> = {};
  for (const co of scen.countries) {
    countries[co.id] = {
      id: co.id,
      capitalId: co.capitalId,
      pmId: co.pmId,
      officials: [...co.officials] as [number, number, number, number],
      suzerainId: co.suzerainId,
    };
  }

  const diplomacy: Record<number, Record<number, DiplomacyEntry>> = {};
  for (let i = 1; i <= 9; i++) {
    diplomacy[i] = {};
    for (let j = 1; j <= 9; j++) {
      const d = scen.diplomacy[String(i)]?.[String(j)] ?? { relation: 50, status: 0 };
      diplomacy[i][j] = {
        relation: d.relation,
        status: d.status as TreatyStatus,
      };
    }
  }

  const countryMeta = COUNTRY_META_MAP[playerCountryId];
  return {
    scenarioId: scen.id,
    scenarioName: scen.name,
    playerCountryId,
    yearBC: scen.yearBC,
    month: scen.month,
    turnCount: 1,
    cities,
    generals,
    countries,
    diplomacy,
    battle: null,
    winnerCountryId: null,
    logs: [
      {
        id: 1,
        yearBC: scen.yearBC,
        month: scen.month,
        type: 'info',
        text: `西元前 ${scen.yearBC} 年 ${scen.month} 月，${countryMeta.title} 開啟「${scen.name}」征程。`,
      },
    ],
    nextLogId: 2,
    lastEventVisual: null,
    settings: {
      soundEnabled: true,
      animEnabled: true,
      bgmEnabled: true,
    },
  };
}

export function addLog(
  state: GameState,
  type: GameState['logs'][number]['type'],
  text: string
): GameState {
  const entry = {
    id: state.nextLogId,
    yearBC: state.yearBC,
    month: state.month,
    type,
    text,
  };
  return {
    ...state,
    nextLogId: state.nextLogId + 1,
    logs: [entry, ...state.logs].slice(0, 120),
  };
}

export function compareGeneralsByStats(a: GeneralState, b: GeneralState): number {
  return (
    b.zhi - a.zhi ||
    b.yong - a.yong ||
    b.ren - a.ren ||
    b.xin - a.xin ||
    b.yan - a.yan ||
    a.id - b.id
  );
}

export function getCountryCities(state: GameState, countryId: number): CityState[] {
  return Object.values(state.cities).filter((c) => c.owner === countryId);
}

export function getCountryGenerals(state: GameState, countryId: number): GeneralState[] {
  return Object.values(state.generals)
    .filter((g) => g.status <= 2 && state.cities[g.cityId]?.owner === countryId)
    .sort(compareGeneralsByStats);
}

export function getCityGenerals(state: GameState, cityId: number): GeneralState[] {
  return Object.values(state.generals)
    .filter((g) => g.cityId === cityId && g.status <= 2)
    .sort(compareGeneralsByStats);
}

export function getCountrySummary(state: GameState, countryId: number) {
  const cities = getCountryCities(state, countryId);
  const gens = getCountryGenerals(state, countryId);
  const troops = gens.reduce((acc, g) => acc + g.troops, 0);
  const chariots = gens.reduce((acc, g) => acc + g.chariots, 0);
  const gold = cities.reduce((acc, c) => acc + c.gold, 0);
  const grain = cities.reduce((acc, c) => acc + c.grain, 0);
  const population = cities.reduce((acc, c) => acc + c.population, 0);
  const agriculture = cities.reduce((acc, c) => acc + c.agriculture, 0);
  const commerce = cities.reduce((acc, c) => acc + c.commerce, 0);
  return {
    cityCount: cities.length,
    generalCount: gens.length,
    troops,
    chariots,
    gold,
    grain,
    population,
    agriculture,
    commerce,
    powerScore: troops * 10 + chariots * 15 + cities.length * 120 + gens.length * 40,
  };
}

export function checkVictory(state: GameState): GameState {
  if (state.winnerCountryId !== null) return state;
  for (let cid = 1; cid <= 9; cid++) {
    const owned = getCountryCities(state, cid);
    if (owned.length === 40) {
      const name = COUNTRY_META_MAP[cid]?.name ?? '未知';
      const next = addLog(state, 'war', `${name} 統一天下，成就千秋霸業！`);
      return { ...next, winnerCountryId: cid };
    }
  }
  return state;
}

export function reassignCapitalIfLost(state: GameState, countryId: number): GameState {
  const co = state.countries[countryId];
  if (!co) return state;
  const owned = getCountryCities(state, countryId);
  if (owned.length === 0) {
    // Eliminated
    return {
      ...state,
      countries: {
        ...state.countries,
        [countryId]: { ...co, capitalId: 0, pmId: 0, officials: [0, 0, 0, 0], suzerainId: null },
      },
    };
  }
  if (state.cities[co.capitalId]?.owner !== countryId) {
    const newCap = owned.slice().sort((a, b) => b.population - a.population)[0];
    const cities = { ...state.cities };
    const generals = { ...state.generals };
    const pmId = co.pmId;
    if (pmId > 0 && generals[pmId] && generals[pmId].status <= 2) {
      generals[pmId] = { ...generals[pmId], status: 0, cityId: newCap.id };
      const oldGov = newCap.governorId;
      if (oldGov && oldGov !== pmId && generals[oldGov]?.status === 1) {
        generals[oldGov] = { ...generals[oldGov], status: 2 };
      }
      cities[newCap.id] = { ...newCap, governorId: pmId };
    }
    const nextOffs = co.officials.map((oid) => {
      if (!oid || oid === pmId) return 0;
      const og = generals[oid];
      return og && og.status <= 2 && og.cityId === newCap.id ? oid : 0;
    }) as [number, number, number, number];
    return {
      ...state,
      cities,
      generals,
      countries: {
        ...state.countries,
        [countryId]: { ...co, capitalId: newCap.id, officials: nextOffs },
      },
    };
  }
  return state;
}

export function formatCityLabel(cityId: number): string {
  return CITY_STATIC_MAP[cityId]?.name ?? `城#${cityId}`;
}
