import { CITY_STATIC_MAP } from './data';
import { addLog, checkVictory, getCityGenerals } from './init';
import type { CheatId, GameState } from './types';

export interface CheatDefinition {
  id: CheatId;
  title: string;
  keys: string;
  requirementDesc: string;
  effectDesc: string;
}

export const CHEAT_LIST: CheatDefinition[] = [
  {
    id: 'summon_guiguzi',
    title: '〈鬼谷子朝政〉',
    keys: 'F6 → F7 → F8 → H',
    requirementDesc: '位於我國首都、首都武將數 < 20、王詡在野，且我方宰相為孫臏/龐涓/張儀/蘇秦之一',
    effectDesc: '召喚鬼谷子王詡（智99/信99/全陣宗師）出山空降為我國宰相',
  },
  {
    id: 'rich_granary',
    title: '〈豐倉術〉',
    keys: 'F2 → F3 → F4 → S',
    requirementDesc: '選定城池屬於我國，且城守 智 ≥ 90',
    effectDesc: '該城黃金 = 999、軍糧 = 999',
  },
  {
    id: 'strong_army',
    title: '〈強軍術〉',
    keys: 'F3 → F4 → F5 → D',
    requirementDesc: '選定城池屬於我國，且城守 勇 ≥ 90',
    effectDesc: '該城所有己方武將 兵力 = 100（萬人）、武裝 = 100%、訓練 = 100、戰車 = 100',
  },
  {
    id: 'develop_city',
    title: '〈開發術〉',
    keys: 'F4 → F5 → F6 → F',
    requirementDesc: '選定城池屬於我國，且城守 仁 ≥ 90',
    effectDesc: '該城 農業 = 999、商業 = 999、民心 = 100、防洪 = 100',
  },
  {
    id: 'overlord',
    title: '〈霸王術〉',
    keys: 'F5 → F6 → F7 → G',
    requirementDesc: '我國宰相為王詡（鬼谷子）',
    effectDesc: '全國所有城池與武將同步發動〈豐倉術〉＋〈強軍術〉＋〈開發術〉',
  },
  {
    id: 'fast_unify',
    title: '〈快速統一術〉',
    keys: 'F1 → F2 → F3 → A',
    requirementDesc: '我國宰相為王詡（鬼谷子），且大將軍為孫臏或龐涓',
    effectDesc: '天下 40 座城池瞬間歸屬我國，直接統一',
  },
];

// 鬼谷四弟子 IDs: 11 孫臏, 23 龐涓, 41 張儀, 47 蘇秦
const GUIGUZI_DISCIPLES = new Set([11, 23, 41, 47]);
const GUIGUZI_ID = 92;

export function executeCheat(
  state: GameState,
  cheatId: CheatId,
  selectedCityId: number
): { state: GameState; ok: boolean; message: string } {
  const playerId = state.playerCountryId;
  const co = state.countries[playerId];
  const city = state.cities[selectedCityId];

  if (!co) return { state, ok: false, message: '國家狀態異常。' };

  switch (cheatId) {
    case 'rich_granary': {
      if (!city || city.owner !== playerId) return { state, ok: false, message: '請先選取我國城池。' };
      const gov = state.generals[city.governorId];
      if (!gov || gov.zhi < 90) {
        return { state, ok: false, message: `條件未符：${CITY_STATIC_MAP[selectedCityId].name} 城守「智」需 ≥ 90（目前 ${gov ? `${gov.name} 智${gov.zhi}` : '無城守'}）。` };
      }
      const next: GameState = {
        ...state,
        cities: { ...state.cities, [selectedCityId]: { ...city, gold: 999, grain: 999 } },
      };
      const msg = `秘技〈豐倉術〉發動！${CITY_STATIC_MAP[selectedCityId].name} 黃金 999、軍糧 999！`;
      return { state: addLog(next, 'cheat', msg), ok: true, message: msg };
    }

    case 'strong_army': {
      if (!city || city.owner !== playerId) return { state, ok: false, message: '請先選取我國城池。' };
      const gov = state.generals[city.governorId];
      if (!gov || gov.yong < 90) {
        return { state, ok: false, message: `條件未符：${CITY_STATIC_MAP[selectedCityId].name} 城守「勇」需 ≥ 90（目前 ${gov ? `${gov.name} 勇${gov.yong}` : '無城守'}）。` };
      }
      const generals = { ...state.generals };
      for (const g of getCityGenerals(state, selectedCityId)) {
        generals[g.id] = { ...g, troops: 100, training: 100, chariots: 100, weaponRate: 100 };
      }
      const next: GameState = { ...state, generals };
      const msg = `秘技〈強軍術〉發動！${CITY_STATIC_MAP[selectedCityId].name} 全軍兵力 100、武裝訓練滿級！`;
      return { state: addLog(next, 'cheat', msg), ok: true, message: msg };
    }

    case 'develop_city': {
      if (!city || city.owner !== playerId) return { state, ok: false, message: '請先選取我國城池。' };
      const gov = state.generals[city.governorId];
      if (!gov || gov.ren < 90) {
        return { state, ok: false, message: `條件未符：${CITY_STATIC_MAP[selectedCityId].name} 城守「仁」需 ≥ 90（目前 ${gov ? `${gov.name} 仁${gov.ren}` : '無城守'}）。` };
      }
      const next: GameState = {
        ...state,
        cities: {
          ...state.cities,
          [selectedCityId]: { ...city, agriculture: 999, commerce: 999, support: 100, floodControl: 100 },
        },
      };
      const msg = `秘技〈開發術〉發動！${CITY_STATIC_MAP[selectedCityId].name} 農商 999、民心防洪 100！`;
      return { state: addLog(next, 'cheat', msg), ok: true, message: msg };
    }

    case 'overlord': {
      if (co.pmId !== GUIGUZI_ID) {
        return { state, ok: false, message: '條件未符：我國宰相必須為「王詡（鬼谷子）」。' };
      }
      const cities = { ...state.cities };
      const generals = { ...state.generals };
      for (const cidStr of Object.keys(cities)) {
        const cid = Number(cidStr);
        const c = cities[cid];
        if (c.owner === playerId) {
          cities[cid] = {
            ...c,
            gold: 999,
            grain: 999,
            agriculture: 999,
            commerce: 999,
            support: 100,
            floodControl: 100,
          };
          for (const g of getCityGenerals(state, cid)) {
            generals[g.id] = { ...g, troops: 100, training: 100, chariots: 100, weaponRate: 100 };
          }
        }
      }
      const next: GameState = { ...state, cities, generals };
      const msg = `秘技〈霸王術〉發動！全國各城金糧農商滿倉、三軍兵精糧足！`;
      return { state: addLog(next, 'cheat', msg), ok: true, message: msg };
    }

    case 'summon_guiguzi': {
      if (!city || city.id !== co.capitalId) {
        return { state, ok: false, message: '條件未符：須在「我國首都」發動。' };
      }
      const capGens = getCityGenerals(state, co.capitalId);
      if (capGens.length >= 20) {
        return { state, ok: false, message: '條件未符：首都武將數需少於 20 人。' };
      }
      if (!GUIGUZI_DISCIPLES.has(co.pmId)) {
        return { state, ok: false, message: '條件未符：現任宰相須為鬼谷四弟子（孫臏/龐涓/張儀/蘇秦）之一。' };
      }
      const guiguzi = state.generals[GUIGUZI_ID];
      if (!guiguzi || guiguzi.status !== 3) {
        return { state, ok: false, message: '條件未符：王詡（鬼谷子）目前並非在野狀態。' };
      }
      const generals = { ...state.generals };
      const cities = { ...state.cities };
      const oldPm = generals[co.pmId];
      if (oldPm) {
        generals[co.pmId] = { ...oldPm, status: 2 };
      }
      generals[GUIGUZI_ID] = { ...guiguzi, status: 0, cityId: co.capitalId, loyalty: 100 };
      if (cities[co.capitalId]) {
        const oldGovId = cities[co.capitalId].governorId;
        if (oldGovId && oldGovId !== co.pmId && oldGovId !== GUIGUZI_ID && generals[oldGovId]?.status === 1) {
          generals[oldGovId] = { ...generals[oldGovId], status: 2 };
        }
        cities[co.capitalId] = { ...cities[co.capitalId], governorId: GUIGUZI_ID };
      }
      const nextOfficials = co.officials.map((o) => (o === GUIGUZI_ID ? 0 : o)) as [
        number,
        number,
        number,
        number,
      ];
      const next: GameState = {
        ...state,
        cities,
        generals,
        countries: {
          ...state.countries,
          [playerId]: { ...co, pmId: GUIGUZI_ID, officials: nextOfficials },
        },
      };
      const msg = `秘技〈鬼谷子朝政〉發動！鬼谷先師 王詡 降臨 ${CITY_STATIC_MAP[co.capitalId].name} 出任宰相！`;
      return { state: addLog(next, 'cheat', msg), ok: true, message: msg };
    }

    case 'fast_unify': {
      if (co.pmId !== GUIGUZI_ID) {
        return { state, ok: false, message: '條件未符：宰相須為王詡（鬼谷子）。' };
      }
      if (co.officials[0] !== 11 && co.officials[0] !== 23) {
        return { state, ok: false, message: '條件未符：大將軍須為「孫臏」或「龐涓」。' };
      }
      const cities = { ...state.cities };
      for (const cidStr of Object.keys(cities)) {
        const cid = Number(cidStr);
        cities[cid] = { ...cities[cid], owner: playerId };
      }
      let next: GameState = { ...state, cities };
      next = addLog(next, 'cheat', `秘技〈快速統一術〉發動！天下四十城悉數歸心，一統華夏！`);
      next = checkVictory(next);
      return { state: next, ok: true, message: '秘技〈快速統一術〉發動！天下統一！' };
    }
  }
}
