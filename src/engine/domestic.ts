import { CITY_STATIC_MAP, COUNTRY_META_MAP, OFFICIAL_TITLES } from './data';
import { addLog, getCityGenerals, getCountryCities } from './init';
import { calcWeaponRate } from './military';
import type { CityBudgets, GameState, GeneralState } from './types';

function getBestStat(g: GeneralState): { idx: number; val: number } {
  const stats = [g.zhi, g.xin, g.ren, g.yong, g.yan];
  let bestIdx = 0;
  for (let i = 1; i < stats.length; i++) {
    if (stats[i] > stats[bestIdx]) bestIdx = i;
  }
  return { idx: bestIdx, val: stats[bestIdx] };
}

function getStatByIndex(g: GeneralState, idx: number): number {
  const stats = [g.zhi, g.xin, g.ren, g.yong, g.yan];
  return stats[idx] ?? g.zhi;
}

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

  // Exact WS.EXE 0x1386a..0x13953:
  // 1) PM moves to new capital & becomes new capital's governor (status = 0)
  // 2) Old capital's governor becomes the remaining general if any (or 0)
  // 3) Officials not stationed in the new capital are cleared to 0
  const cities = { ...state.cities };
  const generals = { ...state.generals };
  const oldCapId = co.capitalId;
  const pmId = co.pmId;

  if (pmId > 0 && generals[pmId] && generals[pmId].status <= 2) {
    generals[pmId] = { ...generals[pmId], status: 0, cityId };
  }

  if (oldCapId && cities[oldCapId] && cities[oldCapId].governorId === pmId) {
    const remOld = Object.values(generals).find((g) => g.cityId === oldCapId && g.status <= 2);
    cities[oldCapId] = { ...cities[oldCapId], governorId: remOld?.id ?? 0 };
    if (remOld && remOld.status === 2) {
      generals[remOld.id] = { ...remOld, status: 1 };
    }
  }

  const prevNewCapGovId = city.governorId;
  if (prevNewCapGovId > 0 && prevNewCapGovId !== pmId && generals[prevNewCapGovId]?.status === 1) {
    generals[prevNewCapGovId] = { ...generals[prevNewCapGovId], status: 2 };
  }
  cities[cityId] = {
    ...city,
    gold: city.gold - 100,
    governorId: pmId > 0 && generals[pmId]?.status <= 2 ? pmId : city.governorId,
  };

  let clearedCount = 0;
  const nextOfficials = co.officials.map((oid) => {
    if (!oid) return 0;
    const og = generals[oid];
    if (!og || og.status > 2 || og.cityId !== cityId) {
      clearedCount++;
      return 0;
    }
    return oid;
  }) as [number, number, number, number];

  const next: GameState = {
    ...state,
    cities,
    generals,
    countries: {
      ...state.countries,
      [state.playerCountryId]: { ...co, capitalId: cityId, officials: nextOfficials },
    },
  };
  const name = CITY_STATIC_MAP[cityId].name;
  const suffix = clearedCount > 0 ? '（未駐新都之大官已自動解職）' : '';
  return {
    state: addLog(next, 'info', `我國遷都至 ${name}！${suffix}`),
    message: `已遷都至 ${name}。${suffix}`,
  };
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
  for (const gidStr of Object.keys(generals)) {
    const gid = Number(gidStr);
    if (generals[gid].acted) {
      generals[gid] = { ...generals[gid], acted: false };
    }
  }
  const logs = [...state.logs];
  let nextLogId = state.nextLogId;
  let lastEventVisual: GameState['lastEventVisual'] = null;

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
            const msg = `${CITY_STATIC_MAP[aid].name} 喜獲豐收!! 軍糧＋農業×2、黃金＋商業×2。`;
            pushLog('info', msg);
            if (!lastEventVisual) {
              lastEventVisual = { frame: 16, title: `${CITY_STATIC_MAP[aid].name} 喜獲豐收`, detail: msg };
            }
          }
        }
      } else {
        const isSnow = nextMonth === 12 || nextMonth <= 2;
        const disasterName =
          roll < 0.46
            ? '水災'
            : roll < 0.62
            ? '旱災'
            : roll < 0.74
            ? isSnow
              ? '大雪'
              : '蝗災'
            : roll < 0.87
            ? '瘟疫'
            : '地震';
        // High floodControl mitigates floods before they strike
        const mitigated = disasterName === '水災' && target.floodControl >= 80 && rng() < 0.65;
        if (mitigated) {
          if (target.owner === state.playerCountryId) {
            pushLog('info', `${CITY_STATIC_MAP[target.id].name} 堤防穩固，成功抵禦水患!!`);
          }
        } else {
          // Exact WS.EXE 0xe475..0xe52f disaster ratios + Plague (#18) & Earthquake (#20)
          for (const aid of affectedIds) {
            const ac = cities[aid];
            const basePop = Math.max(100, Math.trunc(ac.population / 10) * 9);
            const nextPop = disasterName === '瘟疫' ? Math.max(100, Math.trunc(ac.population * 0.85)) : basePop;
            const nextWall = disasterName === '地震' ? Math.max(1, Math.trunc(ac.wall * 0.75)) : ac.wall;
            cities[aid] = {
              ...ac,
              support: Math.max(1, Math.trunc(ac.support / 6) * 5),
              population: nextPop,
              agriculture: Math.max(1, Math.trunc(ac.agriculture / 3) * 2),
              commerce: Math.max(1, Math.trunc(ac.commerce / 3) * 2),
              floodControl: Math.max(1, Math.trunc(ac.floodControl / 3) * 2),
              wall: nextWall,
            };
            if (disasterName === '瘟疫') {
              for (const gidStr of Object.keys(generals)) {
                const gid = Number(gidStr);
                const g = generals[gid];
                if (g.cityId === aid && g.status <= 2 && g.troops > 0) {
                  const nt = Math.max(1, Math.trunc(g.troops * 0.9));
                  generals[gid] = { ...g, troops: nt, weaponRate: calcWeaponRate(nt, g.chariots) };
                }
              }
            }
            if (ac.owner === state.playerCountryId) {
              const msg = `${CITY_STATIC_MAP[aid].name} 發生${disasterName}!! 民心、人口與城池建設受損。`;
              pushLog('disaster', msg);
              if (!lastEventVisual) {
                const frameMap: Record<string, number> = {
                  水災: 14,
                  旱災: 15,
                  大雪: 17,
                  瘟疫: 18,
                  地震: 20,
                  蝗災: 21,
                };
                lastEventVisual = {
                  frame: frameMap[disasterName] ?? 14,
                  title: `${CITY_STATIC_MAP[aid].name} ${disasterName}`,
                  detail: msg,
                };
              }
            }
          }
        }
      }
    }
  }

  // 2B. Low-support popular uprising / revolt (WS3.KCU #19 民變)
  for (const cidStr of Object.keys(cities)) {
    const cid = Number(cidStr);
    const rc = cities[cid];
    if (rc.owner < 1 || rc.owner > 9) continue;
    if (rc.support < 25 && rng() < 0.25) {
      cities[cid] = {
        ...rc,
        gold: Math.max(0, Math.trunc(rc.gold * 0.8)),
        grain: Math.max(0, Math.trunc(rc.grain * 0.8)),
        wall: Math.max(1, rc.wall - Math.min(15, rc.wall)),
        support: clamp(rc.support + 8, 1, 100),
      };
      if (rc.owner === state.playerCountryId) {
        const msg = `${CITY_STATIC_MAP[cid].name} 因民心過低發生民變!! 金糧各損二成、城防受創。`;
        pushLog('disaster', msg);
        if (!lastEventVisual) {
          lastEventVisual = {
            frame: 19,
            title: `${CITY_STATIC_MAP[cid].name} 民變`,
            detail: msg,
          };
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

  // 5. Loyalty defection, free-general auto-join/wandering, and prisoner escape (WS.EXE 0xdbf0..0xdfd6)
  // Mutual exclusivity per officer matches WS.EXE single loop (defectors this turn won't bounce back in 5B)
  const newlyDefected = new Set<number>();

  // 5A. Low-loyalty defection for regular stationed generals (status === 2)
  for (const gidStr of Object.keys(generals)) {
    const gid = Number(gidStr);
    const g = generals[gid];
    if (g.status !== 2) continue;
    const city = cities[g.cityId];
    if (!city || city.owner < 1 || city.owner > 9 || city.governorId === gid) continue;
    const co = countries[city.owner];
    if (!co || co.capitalId === 0 || co.pmId === gid || co.officials.includes(gid)) continue;

    const pm = co.pmId > 0 ? generals[co.pmId] : undefined;
    const best = getBestStat(g);
    const pmBest = pm ? getStatByIndex(pm, best.idx) : 0;

    const pmOutshoneDefect =
      !!pm &&
      best.val - 10 > pmBest &&
      g.loyalty < 75 &&
      Math.floor(rng() * 80) >= g.loyalty &&
      Math.floor(rng() * 90) >= g.xin;
    const ultraLowDefect = g.loyalty < 30 && Math.floor(rng() * 45) >= g.loyalty;

    if (pmOutshoneDefect || ultraLowDefect) {
      generals[gid] = { ...g, status: 3, troops: 0, chariots: 0, weaponRate: 0 };
      newlyDefected.add(gid);
      if (city.owner === state.playerCountryId) {
        pushLog('info', `${g.name} 因忠誠動搖掛冠求去，流落 ${CITY_STATIC_MAP[g.cityId].name} 在野！`);
      }
    }
  }

  // 5B. Free-general auto-join & wandering (0xde16..0xdf1e; Jan & Jul, cap 10 joins/turn, skip #92 Wang Xu)
  if (nextMonth === 1 || nextMonth === 7) {
    let joinCount = 0;
    for (const gidStr of Object.keys(generals)) {
      const gid = Number(gidStr);
      const g = generals[gid];
      if (g.status !== 3 || gid === 92 || newlyDefected.has(gid)) continue;
      const best = getBestStat(g);

      let attractingCoId = 0;
      let attractingPmVal = -1;
      for (let coId = 1; coId <= 9; coId++) {
        const co = countries[coId];
        if (!co || co.capitalId === 0 || !co.pmId) continue;
        const pm = generals[co.pmId];
        if (!pm || pm.status > 2) continue;
        const val = getStatByIndex(pm, best.idx);
        if (val > attractingPmVal) {
          attractingPmVal = val;
          attractingCoId = coId;
        }
      }

      if (attractingCoId === 0) continue;
      const curCity = cities[g.cityId];
      const cityGenCount = Object.values(generals).filter(
        (x) => x.cityId === g.cityId && x.status <= 2
      ).length;

      if (
        curCity &&
        curCity.owner === attractingCoId &&
        best.val - 10 <= attractingPmVal &&
        cityGenCount < 20 &&
        joinCount < 10
      ) {
        joinCount += 1;
        const newLoyalty = clamp(100 - g.loyalty, 50, 95);
        generals[gid] = { ...g, status: 2, loyalty: newLoyalty };
        if (curCity.owner === state.playerCountryId) {
          pushLog('info', `賢才 ${g.name} 慕名在 ${CITY_STATIC_MAP[g.cityId].name} 主動投奔我國！`);
        }
      } else {
        const destCapId = countries[attractingCoId]?.capitalId ?? 0;
        const capStat = CITY_STATIC_MAP[destCapId];
        const curStat = CITY_STATIC_MAP[g.cityId];
        if (capStat && curStat && destCapId !== g.cityId) {
          const curDist = (curStat.x - capStat.x) ** 2 + (curStat.y - capStat.y) ** 2;
          let bestNb = g.cityId;
          let bestDist = curDist;
          for (const nid of curStat.neighbors) {
            const nStat = CITY_STATIC_MAP[nid];
            if (!nStat) continue;
            const d = (nStat.x - capStat.x) ** 2 + (nStat.y - capStat.y) ** 2;
            if (d < bestDist) {
              bestDist = d;
              bestNb = nid;
            }
          }
          if (bestNb !== g.cityId) {
            generals[gid] = { ...g, cityId: bestNb };
          }
        }
      }
    }
  }

  // 5C. Prisoner escape (0xdf74..0xdfd4: if no valid governor OR prisoner.zhi + 10 > gov.zhi)
  for (const gidStr of Object.keys(generals)) {
    const gid = Number(gidStr);
    const g = generals[gid];
    if (g.status !== 6) continue;
    const city = cities[g.cityId];
    const gov = city?.governorId ? generals[city.governorId] : undefined;
    if (!gov || gov.status > 2 || gov.cityId !== g.cityId || g.zhi + 10 > gov.zhi) {
      generals[gid] = { ...g, status: 3, troops: 0, chariots: 0, weaponRate: 0 };
      if (city?.owner === state.playerCountryId) {
        pushLog('info', `囚犯 ${g.name} 趁隙自 ${CITY_STATIC_MAP[g.cityId].name} 越獄逃逸（流落在野）！`);
      }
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
    lastEventVisual,
  };
}
