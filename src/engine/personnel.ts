import { CITY_STATIC_MAP, OFFICIAL_TITLES } from './data';
import { addLog, getCityGenerals } from './init';
import type { GameState } from './types';

export function appointPM(state: GameState, generalId: number): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const co = state.countries[playerId];
  const gen = state.generals[generalId];
  if (!gen || gen.status > 2 || state.cities[gen.cityId]?.owner !== playerId) {
    return { state, message: '僅可任命本國在朝武將為相國。' };
  }
  if (gen.cityId !== co.capitalId) {
    return { state, message: '僅可任命駐守國都的在朝武將為宰相（請先將外城將領移防回國都）。' };
  }
  const generals = { ...state.generals };
  if (co.pmId && co.pmId !== generalId && generals[co.pmId]) {
    const oldPm = generals[co.pmId];
    generals[co.pmId] = { ...oldPm, status: 2 };
  }
  const cities = { ...state.cities };
  const cap = cities[co.capitalId];
  if (cap) {
    if (cap.governorId && cap.governorId !== generalId && cap.governorId !== co.pmId && generals[cap.governorId]) {
      const oldGov = generals[cap.governorId];
      if (oldGov.status === 1) {
        generals[cap.governorId] = { ...oldGov, status: 2 };
      }
    }
    cities[co.capitalId] = { ...cap, governorId: generalId };
  }
  generals[generalId] = { ...gen, status: 0, cityId: co.capitalId };
  // WS.EXE 0x28373..0x283bc: clear any central official slots previously held by the new PM
  const officials = co.officials.map((o) => (o === generalId ? 0 : o)) as [number, number, number, number];
  const next: GameState = {
    ...state,
    cities,
    generals,
    countries: {
      ...state.countries,
      [playerId]: { ...co, pmId: generalId, officials },
    },
  };
  return {
    state: addLog(next, 'info', `任 ${gen.name} 為宰相（兼任國都城守）！`),
    message: `已任命 ${gen.name} 為宰相（兼任國都城守）。`,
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
  if (gen.cityId !== co.capitalId) {
    return { state, message: '僅可委任駐守國都的在朝武將為中央大官（請先將外城將領移防回國都）。' };
  }
  if (generalId === co.pmId || gen.status === 0) {
    return { state, message: '宰相不可兼任四大官（依 1992 原版規則）。' };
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
  const co = state.countries[playerId];
  const city = state.cities[cityId];
  const gen = state.generals[generalId];
  if (!city || city.owner !== playerId) {
    return { state, message: '非我國領地。' };
  }
  if (cityId === co?.capitalId && co.pmId > 0) {
    return { state, message: '國都城守由宰相兼任，欲更換國都城守請直接任命新宰相。' };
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
  if (!recruiter || state.cities[recruiter.cityId]?.owner !== playerId || recruiter.status > 2) {
    return { state, message: '請指派我國在朝武將前往禮聘。', success: false };
  }
  if (recruiter.acted) {
    return { state, message: `${recruiter.name} 本月已行動完畢。`, success: false };
  }
  if (getCityGenerals(state, cityId).length >= 20) {
    return { state, message: '該城已容納不下!!（上限 20 將）', success: false };
  }
  if (target.id === 92) {
    return { state, message: '王詡（鬼谷子）隱居不出，僅能透過〈鬼谷子朝政〉秘技延攬。', success: false };
  }
  const recruiterCity = state.cities[recruiter.cityId];
  if (!recruiterCity || recruiterCity.gold < 20) {
    return {
      state,
      message: `禮聘需使者所在城池（${CITY_STATIC_MAP[recruiter.cityId]?.name ?? ''}）黃金 20。`,
      success: false,
    };
  }

  // Exact 1992 WS.EXE (0x287db..0x28825): recruiter.ren > target.ren || recruiter.zhi > target.zhi
  const success = recruiter.ren > target.ren || recruiter.zhi > target.zhi;
  const cities = {
    ...state.cities,
    [recruiter.cityId]: { ...recruiterCity, gold: recruiterCity.gold - 20 },
  };
  const actedRecruiter = { ...recruiter, acted: true };

  if (success) {
    const newLoyalty = Math.max(10, Math.min(99, 100 - target.loyalty));
    const next: GameState = {
      ...state,
      cities,
      generals: {
        ...state.generals,
        [recruiterId]: actedRecruiter,
        [targetGenId]: {
          ...target,
          status: 2,
          loyalty: newLoyalty,
          troops: Math.max(target.troops, 0),
          acted: true,
        },
      },
    };
    const msg = `${recruiter.name} 誠摯禮聘成功，${target.name} 在 ${CITY_STATIC_MAP[cityId].name} 投奔我國!!（初始忠誠 ${newLoyalty}）`;
    return { state: addLog(next, 'info', msg), message: msg, success: true };
  }
  const nextFail: GameState = {
    ...state,
    cities,
    generals: {
      ...state.generals,
      [recruiterId]: actedRecruiter,
    },
  };
  const msg = `${recruiter.name} 智仁未勝過 ${target.name}（智${target.zhi}/仁${target.ren}），禮聘未果。`;
  return { state: addLog(nextFail, 'info', msg), message: msg, success: false };
}

export function handlePrisoner(
  state: GameState,
  cityId: number,
  prisonerId: number,
  action: 'recruit' | 'release' | 'execute'
): { state: GameState; message: string } {
  const playerId = state.playerCountryId;
  const city = state.cities[cityId];
  const p = state.generals[prisonerId];
  if (!city || city.owner !== playerId || !p || p.cityId !== cityId || p.status !== 6) {
    return { state, message: '找不到該城囚犯。' };
  }
  if (action === 'execute') {
    const msg = `處斬囚犯 ${p.name}（${CITY_STATIC_MAP[cityId].name} 民心 −5）。`;
    const next: GameState = {
      ...state,
      cities: {
        ...state.cities,
        [cityId]: { ...city, support: Math.max(1, city.support - 5) },
      },
      generals: {
        ...state.generals,
        [prisonerId]: { ...p, status: 5, troops: 0, chariots: 0, weaponRate: 0 },
      },
      lastEventVisual: {
        frame: 8,
        imageUrl: './assets/execute.png',
        title: `處斬囚犯 ${p.name}`,
        detail: msg,
      },
    };
    return { state: addLog(next, 'war', msg), message: msg };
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
  if (getCityGenerals(state, cityId).length >= 20) {
    return { state, message: '該城已容納不下!!（上限 20 將）' };
  }
  // Exact 1992 WS.EXE (0x287db..0x28825) checks player's PM (plus city governor / loyalty <= 30)
  const pmId = state.countries[playerId]?.pmId ?? 0;
  const pm = pmId > 0 ? state.generals[pmId] : undefined;
  const gov = state.generals[city.governorId];
  const pmWins = !!pm && pm.status <= 2 && (pm.ren > p.ren || pm.zhi > p.zhi);
  const govWins = !!gov && gov.status <= 2 && (gov.ren > p.ren || gov.zhi > p.zhi);
  const success = pmWins || govWins || p.loyalty <= 30;
  if (success) {
    const newLoyalty = Math.max(10, Math.min(99, 100 - p.loyalty));
    const next: GameState = {
      ...state,
      generals: {
        ...state.generals,
        [prisonerId]: { ...p, status: 2, loyalty: newLoyalty, troops: 0, chariots: 0 },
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
