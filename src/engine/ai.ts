import { CITY_STATIC_MAP, COUNTRY_META_MAP } from './data';
import { addLog, getCityGenerals, getCountryCities, getCountryGenerals, getCountrySummary } from './init';
import { autoResolveBattle, applyBattleOutcomeToGameState, createBattleState } from './battle';
import { calcWeaponRate } from './military';
import type { GameState } from './types';

/** Execute monthly AI decisions for all non-player living countries */
export function runAICountriesTurn(state: GameState, rng: () => number = Math.random): GameState {
  let cur = state;

  for (let cid = 1; cid <= 9; cid++) {
    if (cid === cur.playerCountryId || cur.winnerCountryId !== null || cur.battle !== null) continue;
    const co = cur.countries[cid];
    if (!co || co.capitalId === 0) continue;

    const ownedCities = getCountryCities(cur, cid);
    if (ownedCities.length === 0) continue;

    // 1. Ensure PM, officials & governors are appointed
    let countryGens = getCountryGenerals(cur, cid);
    if (countryGens.length > 0) {
      let coCopy = { ...co };
      let changed = false;
      if (!coCopy.pmId || cur.generals[coCopy.pmId]?.status > 2 || cur.cities[cur.generals[coCopy.pmId]?.cityId ?? 0]?.owner !== cid) {
        const bestPm = countryGens.slice().sort((a, b) => b.zhi - a.zhi)[0];
        cur = {
          ...cur,
          generals: { ...cur.generals, [bestPm.id]: { ...bestPm, status: 0, cityId: coCopy.capitalId } },
        };
        coCopy.pmId = bestPm.id;
        changed = true;
      }
      const offCopy = [...coCopy.officials] as [number, number, number, number];
      for (let s = 0; s < 4; s++) {
        const curOff = offCopy[s];
        const og = curOff ? cur.generals[curOff] : undefined;
        if (!curOff || !og || og.status > 2 || cur.cities[og.cityId]?.owner !== cid) {
          const sorted = countryGens.slice().sort((a, b) => (s === 0 ? b.yong - a.yong : b.zhi - a.zhi));
          if (sorted[0]) {
            offCopy[s] = sorted[0].id;
            changed = true;
          }
        }
      }
      if (changed) {
        coCopy.officials = offCopy;
        cur = { ...cur, countries: { ...cur.countries, [cid]: coCopy } };
      }
    }

    // 2. City-level AI: recruit free generals, recruit troops, build chariots, repair walls
    for (const city of ownedCities) {
      const cGens = getCityGenerals(cur, city.id);
      let cCopy = { ...cur.cities[city.id] };

      // Appoint governor if vacant
      if ((!cCopy.governorId || cur.generals[cCopy.governorId]?.cityId !== city.id) && cGens.length > 0) {
        const bestGov = cGens[0];
        cCopy.governorId = bestGov.id;
        if (bestGov.status === 2) {
          cur = {
            ...cur,
            generals: { ...cur.generals, [bestGov.id]: { ...bestGov, status: 1 } },
          };
        }
      }

      // Try recruiting free generals in city (except Wang Xu #92 unless very lucky)
      const freeGens = Object.values(cur.generals).filter(
        (g) => g.cityId === city.id && g.status === 3
      );
      for (const fg of freeGens) {
        if (cGens.length < 18 && cCopy.gold >= 30 && rng() < (fg.id === 92 ? 0.02 : 0.35)) {
          cCopy.gold -= 20;
          cur = {
            ...cur,
            generals: {
              ...cur.generals,
              [fg.id]: { ...fg, status: 2, loyalty: 75, troops: Math.max(fg.troops, 10) },
            },
          };
          break;
        }
      }

      // Recruit troops for strongest general if gold & pop allow
      const updatedGens = getCityGenerals(cur, city.id);
      if (updatedGens.length > 0 && cCopy.gold >= 60 && cCopy.population >= 600) {
        const targetG = updatedGens.slice().sort((a, b) => a.troops - b.troops)[0];
        if (targetG.troops < 80) {
          const addT = Math.min(15, 100 - targetG.troops, Math.floor(cCopy.gold - 30));
          if (addT > 0) {
            const nt = targetG.troops + addT;
            const nc = Math.min(100, targetG.chariots + Math.floor(addT / 3));
            cCopy.gold -= addT;
            cCopy.population -= addT * 10;
            cur = {
              ...cur,
              generals: {
                ...cur.generals,
                [targetG.id]: {
                  ...targetG,
                  troops: nt,
                  chariots: nc,
                  weaponRate: calcWeaponRate(nt, nc),
                },
              },
            };
          }
        }
      }

      // Repair wall if below 70%
      const maxW = CITY_STATIC_MAP[city.id].maxWall;
      if (cCopy.wall < maxW * 0.7 && cCopy.gold >= 40) {
        cCopy.gold -= 15;
        cCopy.wall = Math.min(maxW, cCopy.wall + 5);
      }

      cur = { ...cur, cities: { ...cur.cities, [city.id]: cCopy } };
    }

    // 3. AI Invasion Check (at most 1 offensive per country per month, small probability)
    if (rng() < 0.24) {
      const myPower = getCountrySummary(cur, cid).powerScore;
      let bestAttack: { from: number; to: number; gens: number[]; score: number } | null = null;

      for (const city of getCountryCities(cur, cid)) {
        const atkGens = getCityGenerals(cur, city.id)
          .filter((g) => g.troops >= 25)
          .sort((a, b) => b.troops - a.troops);
        if (atkGens.length === 0 || city.grain < 40) continue;

        // Keep at least 1 general if only 1 in city? Allow attack only if >= 2 generals or excess troops
        const maxSend = atkGens.length >= 2 ? Math.min(4, atkGens.length - 1) : 0;
        if (maxSend === 0) continue;
        const chosen = atkGens.slice(0, maxSend);
        const atkTroops = chosen.reduce((s, g) => s + g.troops, 0);

        for (const nid of CITY_STATIC_MAP[city.id].neighbors) {
          const nCity = cur.cities[nid];
          if (!nCity || nCity.owner === cid) continue;
          const targetOwner = nCity.owner;
          const rel = cur.diplomacy[cid]?.[targetOwner];
          if (rel?.status === 1) continue; // Don't attack allies
          if (co.suzerainId === targetOwner || cur.countries[targetOwner]?.suzerainId === cid) continue;

          const defTroops = getCityGenerals(cur, nid).reduce((s, g) => s + g.troops, 0);
          const ratio = atkTroops / Math.max(10, defTroops + nCity.wall * 0.25);
          // DS:0x0642 affinity weight: 1.6 at war, 0.7 if friendly >= 75, 1.0 neutral
          const diploWeight = rel?.status === 2 ? 1.6 : (rel?.relation ?? 50) >= 75 ? 0.7 : 1.0;
          if (ratio * diploWeight > 1.35) {
            const score = ratio * diploWeight + (myPower > getCountrySummary(cur, targetOwner).powerScore ? 0.3 : 0);
            if (!bestAttack || score > bestAttack.score) {
              bestAttack = { from: city.id, to: nid, gens: chosen.map((g) => g.id), score };
            }
          }
        }
      }

      if (bestAttack) {
        const targetCity = cur.cities[bestAttack.to];
        const defCountryId = targetCity.owner;
        const atkName = COUNTRY_META_MAP[cid].name;
        const toName = CITY_STATIC_MAP[bestAttack.to].name;
        const fromName = CITY_STATIC_MAP[bestAttack.from].name;

        // Mark war
        cur = {
          ...cur,
          cities: {
            ...cur.cities,
            [bestAttack.from]: { ...cur.cities[bestAttack.from], grain: cur.cities[bestAttack.from].grain - 20 },
          },
          diplomacy: {
            ...cur.diplomacy,
            [cid]: { ...cur.diplomacy[cid], [defCountryId]: { relation: 10, status: 2 } },
            [defCountryId]: { ...cur.diplomacy[defCountryId], [cid]: { relation: 10, status: 2 } },
          },
        };

        const leadGen = cur.generals[bestAttack.gens[0]];
        let bestFid = 0;
        let bestFVal = -1;
        for (let f = 0; f < 8; f++) {
          if ((leadGen?.formations[f] ?? 0) > bestFVal) {
            bestFVal = leadGen?.formations[f] ?? 0;
            bestFid = f;
          }
        }

        const battle = createBattleState(cur, bestAttack.from, bestAttack.to, bestAttack.gens, bestFid);
        if (defCountryId === cur.playerCountryId) {
          // Player defends live!
          cur = addLog(cur, 'war', `緊急軍情！${atkName} 自 ${fromName} 發兵攻打我國 ${toName}！`);
          return { ...cur, battle };
        } else {
          // AI vs AI auto-resolve
          const resolved = autoResolveBattle(cur, battle);
          cur = applyBattleOutcomeToGameState({ ...cur, battle: resolved });
        }
      }
    }
  }

  return cur;
}
