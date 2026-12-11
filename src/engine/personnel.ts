import { CITY_STATIC_MAP, OFFICIAL_TITLES } from './data';
import { addLog } from './init';
import type { GameState } from './types';

export function appointPM(state: GameState, generalId: number): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const co = state.countries[playerId];
  const gen = state.generals[generalId];
  if (!gen || gen.status > 2 || state.cities[gen.cityId]?.owner !== playerId) {
    return { state, message: '僅可任命本國在朝武將為相國。' };
  }
  const generals = { ...state.generals };
  if (co.pmId && generals[co.pmId]) {
    const oldPm = generals[co.pmId];
    generals[co.pmId] = { ...oldPm, status: state.cities[oldPm.cityId]?.governorId === oldPm.id ? 1 : 2 };
  }
  // Move new PM to capital & clear any governor role if moved
  const cities = { ...state.cities };
  if (gen.cityId !== co.capitalId && cities[gen.cityId]?.governorId === gen.id) {
    cities[gen.cityId] = { ...cities[gen.cityId], governorId: 0 };
  }
  generals[generalId] = { ...gen, status: 0, cityId: co.capitalId };
  const next: GameState = {
    ...state,
    cities,
    generals,
    countries: {
      ...state.countries,
      [playerId]: { ...co, pmId: generalId },
    },
  };
  return {
    state: addLog(next, 'info', `任 ${gen.name} 為宰相！`),
    message: `已任命 ${gen.name} 為宰相。`,
  };
}

export function appointOfficial(
  state: GameState,
  slotIndex: 0 | 1 | 2 | 3,
  generalId: number
): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const co = state.countries[playerId];
  const gen = state.generals[generalId];
  if (!gen || gen.status > 2 || state.cities[gen.cityId]?.owner !== playerId) {
    return { state, message: '僅可委任本國在朝武將。' };
  }
  const officials = [...co.officials] as [number, number, number, number];
  officials[slotIndex] = generalId;
  const next: GameState = {
    ...state,
    countries: {
      ...state.countries,
      [playerId]: { ...co, officials },
    },
  };
  const title = OFFICIAL_TITLES[slotIndex];
  return {
    state: addLog(next, 'info', `任 ${gen.name} 為 ${title}！`),
    message: `已委任 ${gen.name} 為 ${title}。`,
  };
}

export function appointGovernor(
  state: GameState,
  cityId: number,
  generalId: number
): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const city = state.cities[cityId];
  const gen = state.generals[generalId];
  if (!city || city.owner !== playerId) {
    return { state, message: '非我國領地。' };
  }
  if (!gen || gen.cityId !== cityId || gen.status > 2) {
    return { state, message: '僅可委任駐守該城的武將為城守。' };
  }
  const generals = { ...state.generals };
  if (city.governorId && generals[city.governorId] && generals[city.governorId].status === 1) {
    generals[city.governorId] = { ...generals[city.governorId], status: 2 };
  }
  generals[generalId] = { ...gen, status: gen.status === 0 ? 0 : 1 };
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, governorId: generalId },
    },
    generals,
  };
  return {
    state: addLog(next, 'info', `任 ${gen.name} 為 ${CITY_STATIC_MAP[cityId].name} 城守。`),
    message: `已委任 ${gen.name} 為 ${CITY_STATIC_MAP[cityId].name} 城守。`,
  };
}

export function recruitFreeGeneral(
  state: GameState,
  cityId: number,
  targetGenId: number,
  recruiterId: number
): { state: GameState; message: string; success: boolean } {
  const playerId = state.playerCountryId;
  const city = state.cities[cityId];
  const target = state.generals[targetGenId];
  const recruiter = state.generals[recruiterId];
  if (!city || city.owner !== playerId) return { state, message: '非我國領地。', success: false };
  if (!target || target.cityId !== cityId || target.status !== 3) {
    return { state, message: '該名賢才不在本城在野名單中。', success: false };
  }
  if (!recruiter || recruiter.cityId !== cityId || recruiter.status > 2) {
    return { state, message: '請指派同城武將前往禮聘。', success: false };
  }
  if (city.gold < 20) return { state, message: '禮聘需城池黃金 20。', success: false };

  // 王詡(鬼谷子) 極難常規禮聘（仍留些微機會或秘技）
  const baseChance = target.id === 92 ? 12 : 45 + (recruiter.ren + recruiter.xin) / 4 - target.zhi / 4;
  const success = Math.random() * 100 < Math.max(15, baseChance);
  const cities = { ...state.cities, [cityId]: { ...city, gold: city.gold - 20 } };

  if (success) {
    const next: GameState = {
      ...state,
      cities,
      generals: {
        ...state.generals,
        [targetGenId]: { ...target, status: 2, loyalty: 75, troops: Math.max(target.troops, 10) },
      },
    };
    const msg = `${target.name} 在 ${CITY_STATIC_MAP[cityId].name} 投奔我國!!`;
    return { state: addLog(next, 'info', msg), message: msg, success: true };
  }
  const msg = `${recruiter.name} 禮聘 ${target.name} 未果。`;
  return { state: addLog({ ...state, cities }, 'info', msg), message: msg, success: false };
}

export function handlePrisoner(
  state: GameState,
  cityId: number,
  prisonerId: number,
  action: 'recruit' | 'release'
): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const city = state.cities[cityId];
  const p = state.generals[prisonerId];
  if (!city || city.owner !== playerId || !p || p.cityId !== cityId || p.status !== 6) {
    return { state, message: '找不到該城囚犯。' };
  }
  if (action === 'release') {
    const next: GameState = {
      ...state,
      generals: {
        ...state.generals,
        [prisonerId]: { ...p, status: 3, troops: 0, chariots: 0 },
      },
    };
    const msg = `釋放囚犯 ${p.name}，流落 ${CITY_STATIC_MAP[cityId].name} 在野。`;
    return { state: addLog(next, 'info', msg), message: msg };
  }
  // 招降
  const gov = state.generals[city.governorId];
  const chance = 45 + ((gov?.ren ?? 60) + (gov?.xin ?? 60)) / 5 - p.loyalty / 3;
  if (Math.random() * 100 < Math.max(20, chance)) {
    const next: GameState = {
      ...state,
      generals: {
        ...state.generals,
        [prisonerId]: { ...p, status: 2, loyalty: 68, troops: 0, chariots: 0 },
      },
    };
    const msg = `成功招降 ${p.name} 歸順我國!!`;
    return { state: addLog(next, 'info', msg), message: msg };
  }
  const msg = `${p.name} 寧死不屈，拒絕歸降！`;
  return { state: addLog(state, 'info', msg), message: msg };
}

export function exileGeneral(
  state: GameState,
  generalId: number
): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const co = state.countries[playerId];
  const g = state.generals[generalId];
  if (!g || g.status > 2 || state.cities[g.cityId]?.owner !== playerId) {
    return { state, message: '該武將非我國在朝人員。' };
  }
  if (g.id === co.pmId || g.status === 0) {
    return { state, message: '不可驅逐宰相!!' };
  }
  const cities = { ...state.cities };
  if (cities[g.cityId]?.governorId === g.id) {
    cities[g.cityId] = { ...cities[g.cityId], governorId: 0 };
  }
  const officials = co.officials.map((o) => (o === g.id ? 0 : o)) as [number, number, number, number];
  const next: GameState = {
    ...state,
    cities,
    countries: { ...state.countries, [playerId]: { ...co, officials } },
    generals: {
      ...state.generals,
      [generalId]: { ...g, status: 3, troops: 0, chariots: 0, weaponRate: 0 },
    },
  };
  const msg = `將 ${g.name} 放逐出境（轉為在野）。`;
  return { state: addLog(next, 'info', msg), message: msg };
}
