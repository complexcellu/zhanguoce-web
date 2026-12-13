import { CITY_STATIC_MAP, COUNTRY_META_MAP, OFFICIAL_TITLES } from './data';
import { addLog, getCityGenerals, getCountryCities } from './init';
import { calcWeaponRate } from './military';
import type { CityBudgets, GameState } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export type TrendLabel = '大幅上升' | '小幅上升' | '維持水準' | '小幅下降' | '大幅下降';

export interface MinistryForecast {
  slotIndex: 0 | 1 | 2 | 3;
  officialTitle: string;
  areaLabel: string;
  officialId: number;
  officialName: string;
  weightPct: number;
  budgetShare: number;
  delta: number;
  trend: TrendLabel;
}

export interface DomesticForecast {
  cityId: number;
  effBudget: number;
  pmName: string;
  pmZhi: number;
  govName: string;
  govZhi: number;
  loyaltyDelta: number;
  supportDelta: number;
  supportTrend: TrendLabel;
  ministries: MinistryForecast[];
}

export function getTrendLabel(delta: number): TrendLabel {
  if (delta > 5) return '大幅上升';
  if (delta > 0) return '小幅上升';
  if (delta === 0) return '維持水準';
  if (delta > -5) return '小幅下降';
  return '大幅下降';
}

/**
 * 1992 WS.EXE (0x10429..0x10990) 施政報告書與預算分配公式
 */
export function calculateDomesticForecast(state: GameState, cityId: number): DomesticForecast {
  const city = state.cities[cityId];
  const country = state.countries[city.owner];
  const pm = country?.pmId ? state.generals[country.pmId] : undefined;
  const gov = city?.governorId ? state.generals[city.governorId] : undefined;

  const pmZhi = pm?.zhi ?? 0;
  const govZhi = gov?.zhi ?? 0;

  const rawBudget = city.budget ?? Math.max(10, Math.trunc(city.gold / 8));
  const effBudget =
    city.adminMode === 0
      ? Math.min(city.gold, Math.max(0, rawBudget))
      : gov
      ? Math.min(city.gold, Math.trunc(govZhi / 3))
      : 0;

  const officials = country?.officials ?? [0, 0, 0, 0];
  const weights = officials.map((gid) => {
    const g = gid ? state.generals[gid] : undefined;
    return g ? g.zhi + (g.power ?? 0) : 0;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // Percentage allocation (matches 0x10636 + remainder adjustment)
  const pcts = weights.map((w) => (totalWeight > 0 ? Math.trunc((w * 100) / totalWeight) : 0));
  if (totalWeight > 0) {
    let rem = 100 - pcts.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 4 && rem > 0; i++) {
      if (pcts[i] > 0) {
        pcts[i] += 1;
        rem -= 1;
      }
    }
  }

  // Budget share per ministry (matches 0x107ae)
  const shares = weights.map((w) => (totalWeight > 0 ? Math.trunc((effBudget * w) / totalWeight) : 0));

  const areaLabels = ['軍隊訓練', '農業開發', '市鎮商業', '防洪建設'] as const;
  const ministries: MinistryForecast[] = ([0, 1, 2, 3] as const).map((i) => {
    const gid = officials[i] ?? 0;
    const off = gid ? state.generals[gid] : undefined;
    const share = shares[i];
    if (!off) {
      const d = clamp(Math.trunc(pmZhi / 10) - 19, -9, 10);
      return {
        slotIndex: i,
        officialTitle: OFFICIAL_TITLES[i],
        areaLabel: areaLabels[i],
        officialId: 0,
        officialName: '虛位',
        weightPct: 0,
        budgetShare: 0,
        delta: d,
        trend: getTrendLabel(d),
      };
    }

    const concurrentCount = officials.filter((id) => id === gid).length;
    const effZhi =
      concurrentCount > 1
        ? Math.trunc(off.zhi / concurrentCount) + Math.trunc(off.zhi / 4)
        : off.zhi;

    let delta =
      Math.trunc((off.xin * share) / 100) +
      Math.trunc(effZhi / 10) +
      Math.trunc(pmZhi / 10) -
      15;
    if (share <= 0) delta -= 4;
    delta = clamp(delta, -9, 10);

    return {
      slotIndex: i,
      officialTitle: OFFICIAL_TITLES[i],
      areaLabel: areaLabels[i],
      officialId: gid,
      officialName: off.name,
      weightPct: pcts[i],
      budgetShare: share,
      delta,
      trend: getTrendLabel(delta),
    };
  });

  const loyaltyDelta = gov ? Math.trunc(govZhi / 10) - 4 : 0;
  // Exact WS.EXE 0x10963..0x109e2: trunc(gov.ren / 10) + trunc(sumDelta / 4) - 7
  const sumDelta = ministries.reduce((s, m) => s + m.delta, 0);
  const supportDelta = (gov ? Math.trunc(gov.ren / 10) : 0) + Math.trunc(sumDelta / 4) - 7;

  return {
    cityId,
    effBudget,
    pmName: pm?.name ?? '虛位',
    pmZhi,
    govName: gov?.name ?? '虛位',
    govZhi,
    loyaltyDelta,
    supportDelta,
    supportTrend: getTrendLabel(supportDelta),
    ministries,
  };
}

export function setCityBudget(
  state: GameState,
  cityId: number,
  budget: number
): { state: GameState; message: string } {
  const city = state.cities[cityId];
  if (!city || city.owner !== state.playerCountryId) {
    return { state, message: '非我國領地，無法更改預算。' };
  }
  const clean = clamp(Math.round(budget), 0, 999);
  const next: GameState = {
    ...state,
    cities: {
      ...state.cities,
      [cityId]: { ...city, budget: clean },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  return {
    state: addLog(next, 'info', `已設定 ${name} 本月內政預算為 ${clean} 金。`),
    message: `${name} 本月內政預算設為 ${clean} 金。`,
  };
}

/** Backwards-compatible helper */
export function setDomesticBudget(
  state: GameState,
  cityId: number,
  budgets: CityBudgets
): { state: GameState; message: string } {
  const total = budgets.support + budgets.training + budgets.agriculture + budgets.commerce + budgets.flood;
  const r = setCityBudget(state, cityId, total);
  const c = r.state.cities[cityId];
  return {
    ...r,
    state: {
      ...r.state,
      cities: {
        ...r.state.cities,
        [cityId]: { ...c, budgets },
      },
    },
  };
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

  // 1. Apply 1992 domestic forecast, autonomous mode, loyalty drift & upkeep per city
  for (const cidStr of Object.keys(cities)) {
    const cid = Number(cidStr);
    let city = { ...cities[cid] };
    const country = state.countries[city.owner];
    if (!country || country.capitalId === 0) continue;

    const forecast = calculateDomesticForecast(state, cid);
    const cityGens = getCityGenerals(state, cid);
    const totalTroops = cityGens.reduce((s, g) => s + g.troops, 0);

    // Deduct effective domestic budget
    city.gold = clamp(city.gold - forecast.effBudget, 0, 999);

    // Apply ministry deltas: [0]=training, [1]=agriculture, [2]=commerce, [3]=floodControl
    const trainDelta = forecast.ministries[0].delta;
    city.agriculture = clamp(city.agriculture + forecast.ministries[1].delta, 1, 999);
    city.commerce = clamp(city.commerce + forecast.ministries[2].delta, 1, 999);
    city.floodControl = clamp(city.floodControl + forecast.ministries[3].delta, 1, 100);
    city.support = clamp(city.support + forecast.supportDelta, 1, 100);

    // Autonomous city mode (WS.EXE 0xc21d..0xc77f)
    if (city.adminMode !== 0) {
      const pool = Math.max(30, city.gold * 2 + city.grain);
      city.gold = clamp(Math.trunc(pool / 3), 0, 999);
      city.grain = clamp(Math.trunc(pool / 3), 0, 999);
      if (city.grain < totalTroops && city.grain < 980) {
        city.grain = clamp(city.grain + 15, 0, 999);
      }
      const nextAutoBudget = Math.max(10, Math.trunc(city.gold / 10));
      city.budget = Math.min(city.gold, nextAutoBudget);
      // Automatic wall repair (WS.EXE 0xc8d9 / 0xcbd9)
      city.wall = Math.min(CITY_STATIC_MAP[cid].maxWall, city.wall + 20);
    }

    // Monthly troop grain upkeep (no artificial monthly commerce gold; March taxes Commerce*3)
    const grainUpkeep = Math.ceil(totalTroops * 0.25);
    city.grain = clamp(city.grain - grainUpkeep, 0, 999);

    // Update stationed generals: training, loyalty (trunc(gov.zhi/10)-4), and autonomous recruitment
    const autoTroopAdd = city.adminMode !== 0 ? Math.trunc(city.gold / 30) : 0;
    const autoCharAdd = city.adminMode !== 0 ? Math.trunc(city.gold / 80) : 0;

    for (const cg of cityGens) {
      let g = { ...generals[cg.id] };
      g.training = clamp(g.training + trainDelta, 0, 99);
      g.loyalty = clamp(g.loyalty + forecast.loyaltyDelta, 0, 99);
      if (city.grain === 0 && totalTroops > 0) {
        g.loyalty = clamp(g.loyalty - 5, 0, 99);
      }
      if (city.adminMode !== 0 && g.loyalty > 70) {
        if (autoTroopAdd > 0 && g.troops < 100) {
          g.troops = Math.min(100, g.troops + autoTroopAdd);
        }
        if (autoCharAdd > 0 && g.chariots < 100) {
          g.chariots = Math.min(100, g.chariots + autoCharAdd);
        }
      }
      g.weaponRate = calcWeaponRate(g.troops, g.chariots);
      generals[cg.id] = g;
    }

    // Autonomous city troop concentration into top 3 highest-loyalty generals & governor upkeep (WS.EXE 0xcc00..0xce7d)
    if (city.adminMode !== 0 && cityGens.length > 0) {
      let troopPool = cityGens.reduce((s, cg) => s + generals[cg.id].troops, 0);
      const byLoyalty = cityGens
        .map((cg) => generals[cg.id])
        .sort((a, b) => b.loyalty - a.loyalty || b.yong - a.yong);
      byLoyalty.forEach((g, idx) => {
        const assigned = idx < 3 ? Math.min(100, troopPool) : 0;
        troopPool -= assigned;
        generals[g.id] = {
          ...g,
          troops: assigned,
          weaponRate: calcWeaponRate(assigned, g.chariots),
        };
      });
      const gov = city.governorId ? generals[city.governorId] : undefined;
      if (gov && city.gold >= gov.zhi) {
        city.gold -= gov.zhi;
      }
    }

    if (city.grain === 0 && totalTroops > 0) {
      city.support = clamp(city.support - 4, 1, 100);
    }

    // Seasonal fiscal events (WS.EXE 0xe630 March commerce x3, 0xe67e Sept agri x3)
    if (nextMonth === 3) {
      city.gold = clamp(city.gold + city.commerce * 3, 0, 999);
    } else if (nextMonth === 9) {
      city.grain = clamp(city.grain + city.agriculture * 3, 0, 999);
    }

    // Population growth (exact WS.EXE 0xc357..0xc3b2: trunc(pop/11)*12, cap 30000)
    city.population = clamp(Math.trunc(city.population / 11) * 12, 100, 30000);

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

  if (nextMonth === 3) {
    pushLog('info', '三月春季徵稅！全國各城商業稅收（商業×3）入庫。');
  } else if (nextMonth === 9) {
    pushLog('info', '九月秋季豐收！全國各城軍糧收成（農業×3）入倉。');
  }

  // 2. Random seasonal disasters / harvest (WS.EXE 0xe055..0xe5fa)
  const eventChance =
    nextMonth >= 9 && nextMonth <= 11 ? 0.12 : nextMonth === 12 ? 0.08 : 0.05;
  if (rng() < eventChance) {
    const aliveCities = Object.values(cities).filter((c) => c.owner >= 1 && c.owner <= 9);
    if (aliveCities.length > 0) {
      const target = aliveCities[Math.floor(rng() * aliveCities.length)];
      const affectedIds = [target.id];
      for (const nid of CITY_STATIC_MAP[target.id].neighbors) {
        if (cities[nid]?.owner === target.owner && rng() < 0.5) {
          affectedIds.push(nid);
        }
      }

      const roll = rng();
      if (roll < 0.28) {
        // Harvest event (0xe531..0xe59b): grain += agri*2, gold += comm*2
        for (const aid of affectedIds) {
          const ac = cities[aid];
          cities[aid] = {
            ...ac,
            grain: clamp(ac.grain + ac.agriculture * 2, 0, 999),
            gold: clamp(ac.gold + ac.commerce * 2, 0, 999),
          };
          if (ac.owner === state.playerCountryId) {
            pushLog('info', `${CITY_STATIC_MAP[aid].name} 喜獲豐收!! 軍糧＋農業×2、黃金＋商業×2。`);
          }
        }
      } else {
        const isSnow = nextMonth === 12 || nextMonth <= 2;
        const disasterName =
          roll < 0.52 ? '水災' : roll < 0.72 ? '旱災' : isSnow && roll < 0.85 ? '大雪' : '蝗災';
        // High floodControl mitigates floods before they strike
        const mitigated = disasterName === '水災' && target.floodControl >= 80 && rng() < 0.65;
        if (mitigated) {
          if (target.owner === state.playerCountryId) {
            pushLog('info', `${CITY_STATIC_MAP[target.id].name} 堤防穩固，成功抵禦水患!!`);
          }
        } else {
          // Exact WS.EXE 0xe475..0xe52f disaster ratios
          for (const aid of affectedIds) {
            const ac = cities[aid];
            cities[aid] = {
              ...ac,
              support: Math.max(1, Math.trunc(ac.support / 6) * 5),
              population: Math.max(100, Math.trunc(ac.population / 10) * 9),
              agriculture: Math.max(1, Math.trunc(ac.agriculture / 3) * 2),
              commerce: Math.max(1, Math.trunc(ac.commerce / 3) * 2),
              floodControl: Math.max(1, Math.trunc(ac.floodControl / 3) * 2),
            };
            if (ac.owner === state.playerCountryId) {
              pushLog('disaster', `${CITY_STATIC_MAP[aid].name} 發生${disasterName}!! 民心、人口與農商建設受損。`);
            }
          }
        }
      }
    }
  }

  // 3. Historical general arrivals (80%) & natural aging (70% at lifespan) in Jan (WS.EXE 0xd938..0xdf69)
  const countries = { ...state.countries };
  if (nextMonth === 1) {
    for (const gidStr of Object.keys(generals)) {
      const gid = Number(gidStr);
      const g = generals[gid];
      if (g.status === 4 && nextYearBC <= g.appearYearBC && rng() < 0.8) {
        const destCity = cities[g.cityId] ? g.cityId : 1;
        generals[gid] = { ...g, status: 3, cityId: destCity };
        if (cities[destCity]?.owner === state.playerCountryId) {
          pushLog('info', `賢才 ${g.name} 在 ${CITY_STATIC_MAP[destCity].name} 出世（在野），可前往登庸。`);
        }
      } else if (g.status <= 3) {
        const nextAge = g.ageYears + 1;
        if (g.lifespan < 120 && nextAge >= g.lifespan && rng() < 0.7) {
          generals[gid] = { ...g, status: 5, troops: 0, chariots: 0 };
          const owner = cities[g.cityId]?.owner;
          if (owner === state.playerCountryId) {
            pushLog('info', `${g.name} 在 ${CITY_STATIC_MAP[g.cityId].name} 壽終正寢。`);
          }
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

  // 4. Monthly power (權勢) accumulation (WS.EXE 0x4c7f..0x4dc5: PM +3, officials +2, governor +1, max 99)
  for (let coId = 1; coId <= 9; coId++) {
    const co = countries[coId];
    if (!co || co.capitalId === 0) continue;
    if (co.pmId > 0 && generals[co.pmId] && generals[co.pmId].status <= 2) {
      const pmG = generals[co.pmId];
      generals[co.pmId] = { ...pmG, power: Math.min(99, (pmG.power ?? 0) + 3) };
    }
    for (const oid of co.officials) {
      if (oid > 0 && generals[oid] && generals[oid].status <= 2) {
        const offG = generals[oid];
        generals[oid] = { ...offG, power: Math.min(99, (offG.power ?? 0) + 2) };
      }
    }
  }
  for (const cidStr of Object.keys(cities)) {
    const c = cities[Number(cidStr)];
    if (c.owner >= 1 && c.owner <= 9 && c.governorId > 0 && generals[c.governorId] && generals[c.governorId].status <= 2) {
      const govG = generals[c.governorId];
      generals[c.governorId] = { ...govG, power: Math.min(99, (govG.power ?? 0) + 1) };
    }
  }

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
