import { COUNTRY_META_MAP } from './data';
import { addLog, getCountryCities, getCountrySummary } from './init';
import type { GameState, TreatyStatus } from './types';

export type DiplomacyAction =
  | 'friendly_visit'
  | 'pay_tribute'
  | 'intimidate'
  | 'demand_tribute'
  | 'declare_war'
  | 'non_aggression'
  | 'break_alliance'
  | 'sue_peace'
  | 'sow_discord'
  | 'war_alliance';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function performDiplomacy(
  state: GameState,
  action: DiplomacyAction,
  targetCountryId: number,
  envoyId: number,
  thirdCountryId?: number
): { state: GameState; message: string; accepted: boolean } {
  const playerId = state.playerCountryId;
  if (targetCountryId === playerId) {
    return { state, message: '不能對本國執行外交指令。', accepted: false };
  }
  const pCo = state.countries[playerId];
  const tCo = state.countries[targetCountryId];
  const envoy = state.generals[envoyId];
  if (!tCo || tCo.capitalId === 0 || getCountryCities(state, targetCountryId).length === 0) {
    return { state, message: '該國已滅亡。', accepted: false };
  }
  if (!envoy || envoy.status > 2 || state.cities[envoy.cityId]?.owner !== playerId) {
    return { state, message: '請指派我國在朝武將出使。', accepted: false };
  }
  if (envoy.acted) {
    return { state, message: `${envoy.name} 本月已行動完畢。`, accepted: false };
  }
  const cap = state.cities[pCo.capitalId];
  const tCap = state.cities[tCo.capitalId];
  if (!cap || !tCap) {
    return { state, message: '找不到雙方國都。', accepted: false };
  }

  const withEnvoyActed = (st: GameState): GameState => ({
    ...st,
    generals: {
      ...st.generals,
      [envoyId]: { ...st.generals[envoyId], acted: true },
    },
  });

  const pName = COUNTRY_META_MAP[playerId].name;
  const tName = COUNTRY_META_MAP[targetCountryId].name;
  const relEntry = state.diplomacy[playerId]?.[targetCountryId] ?? { relation: 50, status: 0 };
  const pPower = getCountrySummary(state, playerId).powerScore;
  const tPower = getCountrySummary(state, targetCountryId).powerScore;
  const pPm = pCo.pmId ? state.generals[pCo.pmId] : undefined;
  const tPm = tCo.pmId ? state.generals[tCo.pmId] : undefined;
  const envoyScore = envoy.zhi * 0.6 + envoy.xin * 0.4;

  const setRel = (a: number, b: number, rel: number, status: TreatyStatus) => {
    const cleanRel = clamp(Math.round(rel), 0, 100);
    return {
      ...state.diplomacy,
      [a]: { ...state.diplomacy[a], [b]: { relation: cleanRel, status } },
      [b]: { ...state.diplomacy[b], [a]: { relation: cleanRel, status } },
    };
  };

  switch (action) {
    case 'friendly_visit': {
      // Exact WS.EXE 0x14219..0x1439c: keep >= 5 gold in capital, transfer gift = 30 to target capital
      if (cap.gold < 35) return { state, message: '國都黃金不足 35（須保留至少 5 金）。', accepted: false };
      const gift = 30;
      const gain = Math.max(
        5,
        Math.round(
          Math.min(0.1, gift / Math.max(5, tCap.gold * 2)) * 150 +
            (envoy.zhi + (envoy.power ?? 0) > (tPm?.zhi ?? 50) ? 5 : 0)
        )
      );
      const next: GameState = {
        ...state,
        cities: {
          ...state.cities,
          [cap.id]: { ...cap, gold: cap.gold - gift },
          [tCap.id]: { ...tCap, gold: clamp(tCap.gold + gift, 0, 999) },
        },
        diplomacy: setRel(playerId, targetCountryId, relEntry.relation + gain, relEntry.status),
      };
      const msg = `${envoy.name} 奉金 ${gift} 出使 ${tName} 親善訪問，邦交提升至 ${clamp(relEntry.relation + gain, 0, 100)}。`;
      return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
    }

    case 'pay_tribute': {
      if (pCo.suzerainId !== targetCountryId) {
        return { state, message: '非宗主國，不須納貢!!', accepted: false };
      }
      if (cap.gold < 40) return { state, message: '國都黃金不足 40。', accepted: false };
      const next: GameState = {
        ...state,
        cities: {
          ...state.cities,
          [cap.id]: { ...cap, gold: cap.gold - 40 },
          [tCap.id]: { ...tCap, gold: clamp(tCap.gold + 40, 0, 999) },
        },
        diplomacy: setRel(playerId, targetCountryId, relEntry.relation + 15, relEntry.status),
      };
      const msg = `向宗主國 ${tName} 繳納貢金 40，${tName} 宰相接受貢金!!`;
      return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
    }

    case 'intimidate': {
      if (relEntry.status === 2) return { state, message: '交戰中無法威嚇降伏。', accepted: false };
      // Exact WS.EXE 0x14411..0x1461f: score = (pmZhi / 100) * (pPower / tPower) >= 5.0 (allied) or 3.0
      const ratio = pPower / Math.max(1, tPower);
      const score = ((pPm?.zhi ?? envoy.zhi) / 100) * ratio;
      const success = score >= (relEntry.status === 1 ? 5.0 : 3.0);
      if (success) {
        const next: GameState = {
          ...state,
          countries: {
            ...state.countries,
            [targetCountryId]: { ...tCo, suzerainId: playerId },
          },
          diplomacy: setRel(playerId, targetCountryId, relEntry.relation - 10, 1),
        };
        const msg = `${envoy.name} 國力威嚇成功！${tName} 成為 ${pName} 附庸!!`;
        return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
      }
      const next: GameState = {
        ...state,
        diplomacy: setRel(playerId, targetCountryId, relEntry.relation - 15, relEntry.status),
      };
      const msg = `${tName} 宰相拒絕接受威嚇!! 邦交下降。`;
      return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: false };
    }

    case 'demand_tribute': {
      if (tCo.suzerainId !== playerId) {
        return { state, message: '非附庸國，不可索貢!!', accepted: false };
      }
      const amt = Math.min(50, tCap.gold);
      if (amt >= 10) {
        const next: GameState = {
          ...state,
          cities: {
            ...state.cities,
            [tCap.id]: { ...tCap, gold: tCap.gold - amt },
            [cap.id]: { ...cap, gold: clamp(cap.gold + amt, 0, 999) },
          },
          diplomacy: setRel(playerId, targetCountryId, relEntry.relation - 8, relEntry.status),
        };
        const msg = `向附庸 ${tName} 強行索貢黃金 ${amt}！`;
        return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
      }
      const next: GameState = {
        ...state,
        countries: { ...state.countries, [targetCountryId]: { ...tCo, suzerainId: null } },
        diplomacy: setRel(playerId, targetCountryId, 15, 2),
      };
      const msg = `${tName} 否定我國宗主地位，雙方爆發戰爭!!`;
      return { state: addLog(withEnvoyActed(next), 'war', msg), message: msg, accepted: false };
    }

    case 'declare_war': {
      if (relEntry.status === 2) return { state, message: '已在開戰中!!', accepted: false };
      const next: GameState = {
        ...state,
        countries: {
          ...state.countries,
          [playerId]: pCo.suzerainId === targetCountryId ? { ...pCo, suzerainId: null } : pCo,
        },
        diplomacy: setRel(playerId, targetCountryId, 5, 2),
      };
      const msg = `${pName} 正式向 ${tName} 宣戰!!`;
      return { state: addLog(withEnvoyActed(next), 'war', msg), message: msg, accepted: true };
    }

    case 'non_aggression': {
      if (relEntry.status === 2) return { state, message: '交戰中!! 無法同盟!!', accepted: false };
      if (relEntry.status === 1) return { state, message: '盟約中!! 不必同盟!!', accepted: false };
      if (cap.gold < 40) return { state, message: '締結同盟需黃金 40 作為禮金。', accepted: false };
      const ok = relEntry.relation + envoyScore * 0.35 >= 65;
      if (ok) {
        const next: GameState = {
          ...state,
          cities: { ...state.cities, [cap.id]: { ...cap, gold: cap.gold - 40 } },
          diplomacy: setRel(playerId, targetCountryId, relEntry.relation + 15, 1),
        };
        const msg = `${pName} 與 ${tName} 簽訂不戰同盟!!`;
        return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
      }
      const msg = `${tName} 宰相拒絕締結同盟!!`;
      return { state: addLog(withEnvoyActed(state), 'diplo', msg), message: msg, accepted: false };
    }

    case 'break_alliance': {
      if (relEntry.status !== 1) return { state, message: '無盟約國!!', accepted: false };
      const next: GameState = {
        ...state,
        diplomacy: setRel(playerId, targetCountryId, Math.max(10, relEntry.relation - 35), 0),
      };
      const msg = `${pName} 與 ${tName} 同盟破裂!!`;
      return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
    }

    case 'sue_peace': {
      if (relEntry.status !== 2) return { state, message: '非交戰國!! 不能求和!!', accepted: false };
      if (cap.gold < 50) return { state, message: '派使求和需備黃金 50。', accepted: false };
      const ok = envoyScore + (pPower > tPower ? 25 : 0) >= 65;
      if (ok) {
        const next: GameState = {
          ...state,
          cities: { ...state.cities, [cap.id]: { ...cap, gold: cap.gold - 50 } },
          diplomacy: setRel(playerId, targetCountryId, 45, 0),
        };
        const msg = `${envoy.name} 出使求和成功，與 ${tName} 停戰!!`;
        return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
      }
      const msg = `${tName} 拒絕停戰求和!!`;
      return { state: addLog(withEnvoyActed(state), 'diplo', msg), message: msg, accepted: false };
    }

    case 'sow_discord': {
      if (!thirdCountryId || thirdCountryId === playerId || thirdCountryId === targetCountryId) {
        return { state, message: '請選擇正確的第三國。', accepted: false };
      }
      if (cap.gold < 40) return { state, message: '離間需黃金 40。', accepted: false };
      const c3Name = COUNTRY_META_MAP[thirdCountryId].name;
      const cur = state.diplomacy[targetCountryId]?.[thirdCountryId] ?? { relation: 50, status: 0 };
      // Exact WS.EXE 0x15033..0x15090
      const drop = Math.round(envoy.zhi / 10 + (envoy.zhi - (tPm?.zhi ?? 50)) / 10);
      const ok = envoy.zhi >= (tPm?.zhi ?? 50) && drop > 0;
      if (ok) {
        const actualDrop = Math.max(5, drop);
        const newRel = clamp(cur.relation - actualDrop, 0, 100);
        const newStatus: TreatyStatus = newRel < 25 ? 0 : cur.status;
        const next: GameState = {
          ...state,
          cities: { ...state.cities, [cap.id]: { ...cap, gold: cap.gold - 40 } },
          diplomacy: setRel(targetCountryId, thirdCountryId, newRel, newStatus),
        };
        const msg = `計策成功!! ${envoy.name} 成功離間 ${tName} 與 ${c3Name} 邦交！`;
        return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: true };
      }
      const next: GameState = {
        ...state,
        cities: { ...state.cities, [cap.id]: { ...cap, gold: cap.gold - 40 } },
      };
      const msg = `計策失敗!! 離間 ${tName} 與 ${c3Name} 未果。`;
      return { state: addLog(withEnvoyActed(next), 'diplo', msg), message: msg, accepted: false };
    }

    case 'war_alliance': {
      if (!thirdCountryId || thirdCountryId === playerId || thirdCountryId === targetCountryId) {
        return { state, message: '請選擇欲聯軍討伐之第三國。', accepted: false };
      }
      if (relEntry.status !== 1) {
        return { state, message: `需先與 ${tName} 締結不戰同盟，始可邀其聯軍。`, accepted: false };
      }
      const c3Name = COUNTRY_META_MAP[thirdCountryId].name;
      // Exact WS.EXE 0x14dc9..0x14e9a
      const ok =
        (pPower / Math.max(1, tPower)) * envoy.zhi >= (tPm?.zhi ?? 50) &&
        envoy.ren >= (tPm?.ren ?? 50) - 10;
      if (ok) {
        const next: GameState = {
          ...state,
          diplomacy: setRel(targetCountryId, thirdCountryId, 10, 2),
        };
        const msg = `${tName} 答應聯軍討伐 ${c3Name}，向 ${c3Name} 宣戰!!`;
        return { state: addLog(withEnvoyActed(next), 'war', msg), message: msg, accepted: true };
      }
      const msg = `${tName} 拒決聯軍出兵請求。`;
      return { state: addLog(withEnvoyActed(state), 'diplo', msg), message: msg, accepted: false };
    }
  }
}
