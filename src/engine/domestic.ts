import { CITY_STATIC_MAP, COUNTRY_META_MAP } from './data';
import { addLog, getCityGenerals, getCountryCities } from './init';
import type { CityBudgets, GameState } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function setDomesticBudget(
  state: GameState,
  cityId: number,
  budgets: CityBudgets
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地，無法調整預算。' };
  }
  const clean: CityBudgets = {
    support: clamp(Math.round(budgets.support), 0, 50),
    training: clamp(Math.round(budgets.training), 0, 50),
    agriculture: clamp(Math.round(budgets.agriculture), 0, 50),
    commerce: clamp(Math.round(budgets.commerce), 0, 50),
    flood: clamp(Math.round(budgets.flood), 0, 50),
  };
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, budgets: clean },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return { state: addLog(next, 'info', `已設定 ${name} 本月內政預算。`), message: `${name} 預算已更新。` };
}

export function toggleAdminMode(state: GameState, cityId: number): { state: GameState; message: string } {
  const city = state.cities[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地，無法變更政令。' };
  }
  const newMode = city.adminMode === 0 ? 1 : 0;
  const label = newMode === 0 ? '中央接管' : '地方自治';
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, adminMode: newMode },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return { state: addLog(next, 'info', `${name} 改為「${label}」。`), message: `${name} 已切換為${label}。` };
}

export function buyGrain(
  state: GameState,
  cityId: number,
  amount: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地。' };
  }
  const maxBuy = Math.min(city.gold * 2, 999 - city.grain);
  const qty = clamp(Math.round(amount), 0, Math.max(0, maxBuy));
  if (qty <= 0) return { state, message: '黃金不足或軍糧已達上限。' };
  const cost = Math.ceil(qty / 2);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, gold: city.gold - cost, grain: city.grain + qty },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return { state: addLog(next, 'info', `${name} 耗費黃金 ${cost} 購入軍糧 ${qty}。`), message: `購入軍糧 ${qty}。` };
}

export function sellGrain(
  state: GameState,
  cityId: number,
  amount: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地。' };
  }
  const maxSell = Math.min(city.grain, (999 - city.gold) * 2);
  const qty = clamp(Math.round(amount), 0, Math.max(0, maxSell));
  if (qty <= 0) return { state, message: '軍糧不足或黃金已滿。' };
  const gain = Math.floor(qty / 2);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, grain: city.grain - qty, gold: Math.min(999, city.gold + gain) },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return { state: addLog(next, 'info', `${name} 賣出軍糧 ${qty}，獲得黃金 ${gain}。`), message: `售出軍糧 ${qty}，得金 ${gain}。` };
}

export function moveCapital(
  state: GameState,
  cityId: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  const co = state.countries[state.playerCountryId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '僅能遷都至我國領地。' };
  }
  if (co.capitalId === cityId) {
    return { state, message: '該城已是首府。' };
  }
  if (city.gold < 100) {
    return { state, message: '遷都需消耗該城黃金 100。' };
  }
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, gold: city.gold - 100 },
    },
    countries: {
      ...state.countries,
      [state.playerCountryId]: { ...co, capitalId: cityId },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return { state: addLog(next, 'info', `我國遷都至 ${name}！`), message: `已遷都至 ${name}。` };
}

export function processMonthTurn(state: GameState, rng: () => number = Math.random): GameState {
  let nextYearBC = state.yearBC;
  let nextMonth = state.month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYearBC -= 1;
  }

  let cities = { ...state.cities };
  let generals = { ...state.generals };
  const logs = [...state.logs];
  let nextLogId = state.nextLogId;

  const pushLog = (type: GameState['logs'][number]['type'], text: string) => {
    logs.unshift({ id: nextLogId++, yearBC: nextYearBC, month: nextMonth, type, text });
  };

  // 1. Apply monthly economy, budgets & upkeep for every city
  for (const cidStr of Object.keys(cities)) {
    const cid = Number(cidStr);
    let city = { ...cities[cid] };
    const country = state.countries[city.owner];
    if (!country || country.capitalId === 0) continue;

    const gov = generals[city.governorId];
    const pm = generals[country.pmId];
    const agriMin = generals[country.officials[1]];
    const commMin = generals[country.officials[2]];
    const floodMin = generals[country.officials[3]];

    const govEff = gov ? (gov.zhi + gov.ren) / 160 : 0.45;
    const pmBonus = pm ? 1 + pm.zhi / 400 : 1;
    const cityGens = getCityGenerals(state, cid);
    const totalTroops = cityGens.reduce((s, g) => s + g.troops, 0);

    // Commercial tax income + seasonal agricultural harvest (April & October)
    const commFactor = commMin ? 1 + commMin.zhi / 250 : 1;
    const agriFactor = agriMin ? 1 + agriMin.zhi / 250 : 1;
    const taxGold = Math.max(
      4,
      Math.round((city.commerce * 0.28 + city.population * 0.008) * (0.6 + city.support / 200) * commFactor)
    );
    const isHarvest = nextMonth === 4 || nextMonth === 10;
    const grainGain = isHarvest
      ? Math.max(20, Math.round(city.agriculture * 2.1 * agriFactor * (0.6 + city.support / 250)))
      : Math.max(2, Math.round(city.agriculture * 0.12));

    // Troop upkeep
    const grainUpkeep = Math.ceil(totalTroops * 0.35);
    const goldUpkeep = Math.ceil(totalTroops * 0.12);

    city.gold = clamp(city.gold + taxGold - goldUpkeep, 0, 999);
    city.grain = clamp(city.grain + grainGain - grainUpkeep, 0, 999);

    if (city.grain === 0 && totalTroops > 0) {
      city.support = clamp(city.support - 4, 0, 100);
      for (const cg of cityGens) {
        generals[cg.id] = {
          ...generals[cg.id],
          loyalty: clamp(generals[cg.id].loyalty - 5, 10, 100),
        };
      }
    }

    // Apply budgets (if autonomous mode, auto-pick reasonable budget)
    const b: CityBudgets =
      city.adminMode === 1
        ? { support: 4, training: 5, agriculture: 6, commerce: 6, flood: 4 }
        : city.budgets;

    const totalBudget = b.support + b.training + b.agriculture + b.commerce + b.flood;
    if (totalBudget > 0 && city.gold >= totalBudget) {
      city.gold -= totalBudget;
      const floodFactor = floodMin ? 1 + floodMin.ren / 220 : 1;
      city.support = clamp(city.support + Math.round(b.support * 0.45 * govEff * pmBonus), 0, 100);
      city.agriculture = clamp(city.agriculture + Math.round(b.agriculture * 0.55 * govEff * agriFactor), 0, 999);
      city.commerce = clamp(city.commerce + Math.round(b.commerce * 0.55 * govEff * commFactor), 0, 999);
      city.floodControl = clamp(city.floodControl + Math.round(b.flood * 0.5 * govEff * floodFactor), 0, 100);

      if (b.training > 0) {
        const trainGain = Math.max(1, Math.round(b.training * 0.45 * (gov ? gov.yan / 75 : 0.7)));
        for (const cg of cityGens) {
          generals[cg.id] = {
            ...generals[cg.id],
            training: clamp(generals[cg.id].training + trainGain, 0, 100),
          };
        }
      }
    }

    // Natural population growth
    const popGrowth = Math.round(city.population * (0.002 + city.support / 25000));
    city.population = clamp(city.population + Math.max(1, popGrowth), 100, 99999);

    // Vassal tribute (if suzerain exists, transfer 5 gold from capital)
    if (country.suzerainId && cid === country.capitalId && city.gold >= 10) {
      const suz = state.countries[country.suzerainId];
      if (suz && suz.capitalId && cities[suz.capitalId]) {
        city.gold -= 5;
        cities[suz.capitalId] = {
          ...cities[suz.capitalId],
          gold: clamp(cities[suz.capitalId].gold + 5, 0, 999),
        };
      }
    }

    cities[cid] = city;
  }

  // 2. Random disasters / harvest (small chance each month)
  if (rng() < 0.22) {
    const aliveCities = Object.values(cities).filter((c) => c.owner >= 1 && c.owner <= 9);
    if (aliveCities.length > 0) {
      const target = aliveCities[Math.floor(rng() * aliveCities.length)];
      const cname = CITY_STATIC_MAP[target.id].name;
      const roll = rng();
      if (roll < 0.2) {
        // 豐收
        cities[target.id] = { ...target, grain: clamp(target.grain + 80, 0, 999), support: clamp(target.support + 5, 0, 100) };
        if (target.owner === state.playerCountryId) pushLog('info', `${cname} 喜獲豐收!! 軍糧與民心上升。`);
      } else if (roll < 0.4) {
        // 水災 (mitigated by floodControl)
        const dmg = Math.max(5, Math.round((100 - target.floodControl) * 0.25));
        cities[target.id] = {
          ...target,
          agriculture: clamp(target.agriculture - dmg, 5, 999),
          population: clamp(target.population - dmg * 3, 200, 99999),
        };
        if (target.owner === state.playerCountryId) pushLog('disaster', `${cname} 發生水災!! 農業受損 ${dmg}（防洪率可減災）。`);
      } else if (roll < 0.55) {
        // 旱災
        cities[target.id] = { ...target, grain: clamp(target.grain - 35, 0, 999), support: clamp(target.support - 3, 0, 100) };
        if (target.owner === state.playerCountryId) pushLog('disaster', `${cname} 遭遇旱災!! 軍糧減產。`);
      } else if (roll < 0.7 && (nextMonth === 12 || nextMonth <= 2)) {
        // 大雪
        if (target.owner === state.playerCountryId) pushLog('disaster', `${cname} 大雪紛飛!! 行軍作戰受阻。`);
      } else if (roll < 0.85) {
        // 蝗災
        cities[target.id] = { ...target, agriculture: clamp(target.agriculture - 12, 5, 999) };
        if (target.owner === state.playerCountryId) pushLog('disaster', `${cname} 發生蝗災!! 農田受損。`);
      } else {
        // 民亂 (if support < 55)
        if (target.support < 55) {
          cities[target.id] = { ...target, gold: clamp(target.gold - 25, 0, 999), wall: clamp(target.wall - 5, 5, 140) };
          if (target.owner === state.playerCountryId) pushLog('disaster', `${cname} 民心不穩引發民亂!!`);
        }
      }
    }
  }

  // 3. Historical general arrivals & natural aging (once a year in Jan)
  let countries = { ...state.countries };
  if (nextMonth === 1) {
    for (const gidStr of Object.keys(generals)) {
      const gid = Number(gidStr);
      const g = generals[gid];
      // Arriving historical officers
      if (g.status === 4 && nextYearBC <= g.appearYearBC) {
        const destCity = cities[g.cityId] ? g.cityId : 1;
        generals[gid] = { ...g, status: 3, cityId: destCity };
        if (cities[destCity]?.owner === state.playerCountryId) {
          pushLog('info', `賢才 ${g.name} 在 ${CITY_STATIC_MAP[destCity].name} 出世（在野），可前往登庸。`);
        }
      } else if (g.status <= 3) {
        const nextAge = g.ageYears + 1;
        // King of Guigu (127 lifespan) effectively stays alive; others check lifespan
        if (g.lifespan < 120 && nextAge > g.lifespan + 12 && rng() < 0.25) {
          generals[gid] = { ...g, status: 5, troops: 0, chariots: 0 };
          const owner = cities[g.cityId]?.owner;
          if (owner === state.playerCountryId) {
            pushLog('info', `${g.name} 在 ${CITY_STATIC_MAP[g.cityId].name} 壽終正寢。`);
          }
          // Clear if PM/official/governor
          if (owner && countries[owner]) {
            const co = { ...countries[owner] };
            if (co.pmId === gid) co.pmId = 0;
            co.officials = co.officials.map((o) => (o === gid ? 0 : o)) as [number, number, number, number];
            countries[owner] = co;
          }
          if (cities[g.cityId]?.governorId === gid) {
            cities[g.cityId] = { ...cities[g.cityId], governorId: 0 };
          }
        } else {
          generals[gid] = { ...g, ageYears: nextAge };
        }
      }
    }
  }

  // Check player country survival
  if (getCountryCities({ ...state, cities }, state.playerCountryId).length === 0) {
    const pName = COUNTRY_META_MAP[state.playerCountryId].name;
    pushLog('war', `${pName} 城池盡失，社稷傾覆……`);
  }

  return {
    ...state,
    yearBC: nextYearBC,
    month: nextMonth,
    turnCount: state.turnCount + 1,
    cities,
    generals,
    countries,
    logs: logs.slice(0, 120),
    nextLogId,
  };
}
