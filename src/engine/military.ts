import { CITY_STATIC_MAP } from './data';
import { addLog, getCityGenerals } from './init';
import { createBattleState } from './battle';
import type { GameState } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function calcWeaponRate(troops: number, chariots: number): number {
  if (troops <= 0) return 0;
  if (chariots >= troops) return 100;
  return Math.floor((chariots * 100) / troops);
}

/** Recruit troops (in units of 100 men) and distribute to a general in the city */
export function recruitTroops(
  state: GameState,
  cityId: number,
  generalId: number,
  amount: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  const gen = state.generals[generalId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地。' };
  }
  if (!gen || gen.cityId !== cityId || gen.status > 2) {
    return { state, message: '該武將不在本城駐防。' };
  }
  if (gen.acted) {
    return { state, message: `${gen.name} 本月已行動完畢。` };
  }
  if (city.population < 300) {
    return { state, message: '人民太少無法徵兵!!' };
  }
  if (gen.troops >= 100) {
    return { state, message: '兵力已滿，無法徵兵!!' };
  }
  const maxByPop = Math.floor((city.population - 250) / 10);
  const maxByGold = city.gold;
  const maxByCap = 100 - gen.troops;
  const qty = clamp(Math.round(amount), 0, Math.min(maxByPop, maxByGold, maxByCap));
  if (qty <= 0) {
    return { state, message: '黃金或人口不足（每百兵需 1 黃金與 10 人口）。' };
  }
  const costGold = qty;
  const newTroops = gen.troops + qty;
  const newTrain = Math.round((gen.training * gen.troops + 35 * qty) / newTroops);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: {
        ...city,
        gold: city.gold - costGold,
        population: city.population - qty * 10,
        support: clamp(city.support - Math.ceil(qty / 20), 0, 100),
      },
    },
    generals: {
      ...state.generals,
      [generalId]: {
        ...gen,
        troops: newTroops,
        training: clamp(newTrain, 0, 100),
        weaponRate: calcWeaponRate(newTroops, gen.chariots),
        acted: true,
      },
    },
  };
  return {
    state: addLog(next, 'war', `${CITY_STATIC_MAP[cityId].name} 為 ${gen.name} 召募新兵 ${qty * 100} 人。`),
    message: `為 ${gen.name} 召募 ${qty * 100} 名新兵。`,
  };
}

/** Build chariots / military equipment for a general */
export function buildChariots(
  state: GameState,
  cityId: number,
  generalId: number,
  amount: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  const gen = state.generals[generalId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地。' };
  }
  if (!gen || gen.cityId !== cityId || gen.status > 2) {
    return { state, message: '該武將不在本城。' };
  }
  if (gen.acted) {
    return { state, message: `${gen.name} 本月已行動完畢。` };
  }
  if (gen.chariots >= 100) {
    return { state, message: '車輛已滿，無法製造!!' };
  }
  const maxByGold = Math.floor(city.gold / 2);
  const maxByCap = 100 - gen.chariots;
  const qty = clamp(Math.round(amount), 0, Math.min(maxByGold, maxByCap));
  if (qty <= 0) {
    return { state, message: '黃金不足（每輛戰車需 2 黃金）。' };
  }
  const newChariots = gen.chariots + qty;
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, gold: city.gold - qty * 2 },
    },
    generals: {
      ...state.generals,
      [generalId]: {
        ...gen,
        chariots: newChariots,
        weaponRate: calcWeaponRate(gen.troops, newChariots),
        acted: true,
      },
    },
  };
  return {
    state: addLog(next, 'war', `${CITY_STATIC_MAP[cityId].name} 為 ${gen.name} 製造戰車 ${qty} 乘。`),
    message: `製造戰車 ${qty} 乘。`,
  };
}

/** Reallocate troops & chariots between two generals in the same city */
export function transferTroops(
  state: GameState,
  cityId: number,
  fromGenId: number,
  toGenId: number,
  troopsDelta: number,
  chariotsDelta: number
): { state: GameState; message: string } {
  const fromG = state.generals[fromGenId];
  const toG = state.generals[toGenId];
  if (!fromG || !toG || fromG.cityId !== cityId || toG.cityId !== cityId || fromGenId === toGenId) {
    return { state, message: '請選擇同城池的兩位不同武將。' };
  }
  const tMove = clamp(Math.round(troopsDelta), 0, Math.min(fromG.troops, 100 - toG.troops));
  const cMove = clamp(Math.round(chariotsDelta), 0, Math.min(fromG.chariots, 100 - toG.chariots));
  if (tMove === 0 && cMove === 0) {
    return { state, message: '無可調撥的兵力或戰車。' };
  }
  const fromTroops = fromG.troops - tMove;
  const toTroops = toG.troops + tMove;
  const fromChar = fromG.chariots - cMove;
  const toChar = toG.chariots + cMove;
  const next: GameState = {
    ...state,
    generals: {
      ...state.generals,
      [fromGenId]: {
        ...fromG,
        troops: fromTroops,
        chariots: fromChar,
        weaponRate: calcWeaponRate(fromTroops, fromChar),
      },
      [toGenId]: {
        ...toG,
        troops: toTroops,
        chariots: toChar,
        weaponRate: calcWeaponRate(toTroops, toChar),
      },
    },
  };
  return {
    state: addLog(next, 'info', `${CITY_STATIC_MAP[cityId].name}：${fromG.name} 撥交 ${tMove * 100} 兵、${cMove} 車予 ${toG.name}。`),
    message: `已調撥兵力 ${tMove * 100}、戰車 ${cMove}。`,
  };
}

/** Repair city wall up to maxWall */
export function repairWall(
  state: GameState,
  cityId: number,
  goldBudget: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  const stat = CITY_STATIC_MAP[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地。' };
  }
  if (city.wall >= stat.maxWall) {
    return { state, message: '城牆已達上限!!' };
  }
  const spend = clamp(Math.round(goldBudget), 1, city.gold);
  if (spend <= 0 || city.gold <= 0) {
    return { state, message: '已無軍資金!!' };
  }
  const gain = Math.max(1, Math.trunc(spend / 2));
  const newWall = Math.min(stat.maxWall, city.wall + gain);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, gold: city.gold - spend, wall: newWall },
    },
  };
  return {
    state: addLog(next, 'info', `修築 ${stat.name} 城牆，強度提升至 ${newWall}/${stat.maxWall}。`),
    message: `${stat.name} 城牆強化至 ${newWall}。`,
  };
}

/** Move generals (adjacent only) & supplies (any owned city) */
export function moveArmy(
  state: GameState,
  fromCityId: number,
  toCityId: number,
  generalIds: number[],
  gold: number,
  grain: number
): { state: GameState; message: string } {
  const fromCity = state.cities[fromCityId];
  const toCity = state.cities[toCityId];
  const fromStat = CITY_STATIC_MAP[fromCityId];
  if (!fromCity || !toCity || fromCity.owner !== state.playerCountryId || toCity.owner !== state.playerCountryId) {
    return { state, message: '僅能移動或輸送至我國城池。' };
  }
  if (fromCityId === toCityId) {
    return { state, message: '不可對同一城池移防或輸送。' };
  }
  const isAdjacent = fromStat.neighbors.includes(toCityId);
  if (!isAdjacent && generalIds.length > 0) {
    return { state, message: '武將僅能移防至相鄰城池（輸送金／糧不限距離，請取消勾選武將）。' };
  }
  const toCount = getCityGenerals(state, toCityId).length;
  if (isAdjacent && toCount + generalIds.length > 20) {
    return { state, message: '該城已容納不下!!（上限 20 將）' };
  }
  const co = state.countries[state.playerCountryId];
  const filteredIds = isAdjacent
    ? generalIds.filter((gid) => {
        const g = state.generals[gid];
        if (!g || g.cityId !== fromCityId || g.status > 2 || g.acted) return false;
        // 朝廷大臣不可隨意調離首都
        if (fromCityId === co.capitalId && (gid === co.pmId || co.officials.includes(gid))) {
          return false;
        }
        return true;
      })
    : [];
  if (filteredIds.length === 0 && gold <= 0 && grain <= 0) {
    if (!isAdjacent) {
      return { state, message: '請輸入要輸送的黃金或軍糧數量。' };
    }
    const anyActed = generalIds.some((gid) => state.generals[gid]?.acted);
    return {
      state,
      message: anyActed
        ? '所選武將本月已行動完畢。'
        : '朝廷大臣不可移防!! 請選擇一般武將或物資。',
    };
  }

  const moveGold = clamp(Math.round(gold), 0, Math.min(fromCity.gold, 999 - toCity.gold));
  const moveGrain = clamp(Math.round(grain), 0, Math.min(fromCity.grain, 999 - toCity.grain));
  if (filteredIds.length === 0 && moveGold === 0 && moveGrain === 0) {
    return { state, message: '無法輸送（可能存量不足或目標城已達上限 999）。' };
  }
  const generals = { ...state.generals };
  let newFromGov = fromCity.governorId;
  for (const gid of filteredIds) {
    const g = generals[gid];
    generals[gid] = { ...g, cityId: toCityId, status: g.status === 1 ? 2 : g.status, acted: true };
    if (newFromGov === gid) newFromGov = 0;
  }
  if (newFromGov === 0) {
    const rem = Object.values(generals).find((g) => g.cityId === fromCityId && g.status <= 2);
    if (rem) {
      newFromGov = rem.id;
      if (rem.status === 2) generals[rem.id] = { ...rem, status: 1 };
    }
  }

  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [fromCityId]: { ...fromCity, gold: fromCity.gold - moveGold, grain: fromCity.grain - moveGrain, governorId: newFromGov },
      [toCityId]: { ...toCity, gold: toCity.gold + moveGold, grain: toCity.grain + moveGrain },
    },
    generals,
  };
  const destName = CITY_STATIC_MAP[toCityId].name;
  const logMsg =
    filteredIds.length > 0
      ? `調遣 ${filteredIds.length} 位將領與金 ${moveGold}/糧 ${moveGrain} 由 ${fromStat.name} 移防 ${destName}。`
      : `輸送黃金 ${moveGold} / 軍糧 ${moveGrain} 由 ${fromStat.name} 運往 ${destName}。`;
  return {
    state: addLog(next, 'info', logMsg),
    message: filteredIds.length > 0 ? '移防完成！' : `物資已運往 ${destName}！`,
  };
}

/** Launch an invasion against an adjacent enemy/neutral city */
export function launchInvasion(
  state: GameState,
  fromCityId: number,
  targetCityId: number,
  generalIds: number[],
  formationId: number
): { state: GameState; message: string } {
  const fromCity = state.cities[fromCityId];
  const targetCity = state.cities[targetCityId];
  const fromStat = CITY_STATIC_MAP[fromCityId];
  if (!fromCity || !targetCity || fromCity.owner !== state.playerCountryId) {
    return { state, message: '非我國出征基地。' };
  }
  if (targetCity.owner === state.playerCountryId) {
    return { state, message: '不可攻打我國領地。' };
  }
  if (!fromStat.neighbors.includes(targetCityId)) {
    return { state, message: '僅能出兵相鄰城池。' };
  }

  const validGens = generalIds
    .map((id) => state.generals[id])
    .filter((g) => g && g.cityId === fromCityId && g.status <= 2 && g.troops > 0 && !g.acted)
    .slice(0, 5);
  if (validGens.length === 0) {
    const anyActed = generalIds.some((id) => state.generals[id]?.acted);
    return {
      state,
      message: anyActed ? '所選武將本月已行動完畢，無法出征！' : '請至少選擇 1 位有兵力的武將出戰！',
    };
  }
  if (fromCity.grain < 20) {
    return { state, message: '出發城池軍糧不足（至少需 20）。' };
  }

  // Declare war automatically if not already at war
  const atkId = state.playerCountryId;
  const defId = targetCity.owner;
  const diplomacy = {
    ...state.diplomacy,
    [atkId]: {
      ...state.diplomacy[atkId],
      [defId]: { relation: Math.max(0, (state.diplomacy[atkId]?.[defId]?.relation ?? 50) - 25), status: 2 as const },
    },
    [defId]: {
      ...state.diplomacy[defId],
      [atkId]: { relation: Math.max(0, (state.diplomacy[defId]?.[atkId]?.relation ?? 50) - 25), status: 2 as const },
    },
  };

  const generals = { ...state.generals };
  for (const vg of validGens) {
    generals[vg.id] = { ...generals[vg.id], acted: true };
  }

  const battle = createBattleState(state, fromCityId, targetCityId, validGens.map((g) => g.id), formationId);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [fromCityId]: { ...fromCity, grain: fromCity.grain - 20 },
    },
    generals,
    diplomacy,
    battle,
  };
  return {
    state: addLog(next, 'war', `我軍自 ${fromStat.name} 出征攻打 ${CITY_STATIC_MAP[targetCityId].name}！`),
    message: `戰鼓擂響，進軍 ${CITY_STATIC_MAP[targetCityId].name}！`,
  };
}
