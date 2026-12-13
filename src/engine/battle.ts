import { CITY_STATIC_MAP, COUNTRY_META_MAP, GAME_DATA, STANCE_META, TERRAIN_META } from './data';
import { addLog, checkVictory, getCityGenerals, reassignCapitalIfLost } from './init';
import { calcWeaponRate } from './military';
import type { BattleState, BattleUnit, GameState, TacticStance } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getFormationOffsets(formationId: number): Array<{ r: number; c: number }> {
  const form = GAME_DATA.formations[formationId] ?? GAME_DATA.formations[0];
  const slots: Array<{ r: number; c: number }> = [
    { r: 2, c: 2 },
    { r: 1, c: 2 },
    { r: 3, c: 2 },
    { r: 0, c: 2 },
    { r: 4, c: 2 },
  ];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const idx = form.grid[r][c];
      if (idx >= 1 && idx <= 5) {
        slots[idx - 1] = { r, c };
      }
    }
  }
  return slots;
}

function findCityTile(map: number[][]): { row: number; col: number } {
  for (let r = 0; r < 14; r++) {
    for (let c = 0; c < 15; c++) {
      if (map[r][c] === 6) return { row: r, col: c };
    }
  }
  return { row: 7, col: 11 };
}

export function createBattleState(
  state: GameState,
  fromCityId: number,
  targetCityId: number,
  attackerGenIds: number[],
  attackerFormationId: number
): BattleState {
  const targetStatic = CITY_STATIC_MAP[targetCityId];
  const targetCity = state.cities[targetCityId];
  const fromCity = state.cities[fromCityId];
  const map = targetStatic.battleMap.map((row) => [...row]);
  const cityTile = findCityTile(map);

  // Pick defender generals (up to 5 with troops > 0, or city garrison if empty)
  const defGens = getCityGenerals(state, targetCityId)
    .filter((g) => g.troops > 0)
    .sort((a, b) => b.troops - a.troops)
    .slice(0, 5);

  // Choose defender's best formation
  let defFormId = 0;
  if (defGens.length > 0) {
    let bestScore = -1;
    for (let fid = 0; fid < 8; fid++) {
      const score = defGens[0].formations[fid] ?? 0;
      if (score > bestScore) {
        bestScore = score;
        defFormId = fid;
      }
    }
  }

  const units: BattleUnit[] = [];
  const usedCoords = new Set<string>();

  const claimFree = (prefR: number, prefC: number, minC: number, maxC: number): { r: number; c: number } => {
    const r0 = clamp(prefR, 0, 13);
    const c0 = clamp(prefC, minC, maxC);
    if (!usedCoords.has(`${r0},${c0}`)) {
      usedCoords.add(`${r0},${c0}`);
      return { r: r0, c: c0 };
    }
    for (let dist = 1; dist < 15; dist++) {
      for (let dr = -dist; dr <= dist; dr++) {
        for (let dc = -dist; dc <= dist; dc++) {
          const nr = clamp(r0 + dr, 0, 13);
          const nc = clamp(c0 + dc, minC, maxC);
          if (!usedCoords.has(`${nr},${nc}`)) {
            usedCoords.add(`${nr},${nc}`);
            return { r: nr, c: nc };
          }
        }
      }
    }
    return { r: r0, c: c0 };
  };

  const atkSlots = getFormationOffsets(attackerFormationId);
  attackerGenIds.slice(0, 5).forEach((gid, idx) => {
    const g = state.generals[gid];
    if (!g) return;
    const slot = atkSlots[idx] ?? { r: idx * 2, c: 1 };
    const pos = claimFree(4 + slot.r, slot.c, 0, 5);
    units.push({
      uid: `atk-${gid}`,
      generalId: gid,
      name: g.name,
      side: 'atk',
      roleIndex: idx,
      row: pos.r,
      col: pos.c,
      troops: g.troops,
      chariots: g.chariots,
      training: g.training,
      weaponRate: g.weaponRate,
      morale: clamp(65 + Math.round(g.loyalty / 4), 50, 100),
      stance: 'advance',
      acted: false,
      isCityGarrison: false,
    });
  });

  if (defGens.length === 0) {
    // Undefended city still has local militia proportional to wall
    const garrisonTroops = clamp(Math.round(targetCity.wall / 8), 5, 25);
    usedCoords.add(`${cityTile.row},${cityTile.col}`);
    units.push({
      uid: `def-garrison-${targetCityId}`,
      generalId: 0,
      name: `${targetStatic.name}守軍`,
      side: 'def',
      roleIndex: 2,
      row: cityTile.row,
      col: cityTile.col,
      troops: garrisonTroops,
      chariots: 0,
      training: 45,
      weaponRate: 30,
      morale: 65,
      stance: 'hold',
      acted: false,
      isCityGarrison: true,
    });
  } else {
    const defSlots = getFormationOffsets(defFormId);
    defGens.forEach((g, idx) => {
      const slot = defSlots[idx] ?? { r: idx * 2, c: 2 };
      // Place commander near city tile, others around formation
      const prefR = idx === 0 ? cityTile.row : clamp(cityTile.row - 2 + slot.r, 0, 13);
      const prefC = idx === 0 ? cityTile.col : clamp(9 + (4 - slot.c), 8, 14);
      const pos = claimFree(prefR, prefC, 8, 14);
      units.push({
        uid: `def-${g.id}`,
        generalId: g.id,
        name: g.name,
        side: 'def',
        roleIndex: idx,
        row: pos.r,
        col: pos.c,
        troops: g.troops,
        chariots: g.chariots,
        training: g.training,
        weaponRate: g.weaponRate,
        morale: clamp(70 + Math.round(g.loyalty / 4), 55, 100),
        stance: 'hold',
        acted: false,
        isCityGarrison: false,
      });
    });
  }

  // Fix any typo from claimFree property naming
  const cleanUnits = units.map((u) => ({
    ...u,
    row: u.row ?? 0,
    col: u.col ?? 0,
  }));

  const atkName = COUNTRY_META_MAP[fromCity.owner].name;
  const defName = COUNTRY_META_MAP[targetCity.owner].name;
  const formName = GAME_DATA.formations[attackerFormationId]?.name ?? '魚鱗陣';

  return {
    fromCityId,
    targetCityId,
    attackerCountryId: fromCity.owner,
    defenderCountryId: targetCity.owner,
    attackerFormationId,
    defenderFormationId: defFormId,
    turn: 1,
    maxTurns: 20,
    activeSide: 'atk',
    map,
    wallHp: targetCity.wall,
    units: cleanUnits,
    logs: [
      `${atkName} 擺開【${formName}】攻打 ${defName} ${targetStatic.name}（城防 ${targetCity.wall}）！`,
    ],
    result: 'ongoing',
  };
}

export function getUnitMaxMove(unit: BattleUnit): number {
  let base = 4;
  if (unit.stance === 'advance' || unit.stance === 'retreat') base += 1;
  if (unit.chariots >= 40) base += 1;
  return base;
}

export function getReachableTiles(battle: BattleState, unitUid: string): Array<{ row: number; col: number }> {
  const unit = battle.units.find((u) => u.uid === unitUid);
  if (!unit || unit.troops <= 0 || unit.acted) return [];

  const maxPts = getUnitMaxMove(unit);
  const occupied = new Set(
    battle.units.filter((u) => u.troops > 0 && u.uid !== unitUid).map((u) => `${u.row},${u.col}`)
  );
  const enemySet = new Set(
    battle.units.filter((u) => u.troops > 0 && u.side !== unit.side).map((u) => `${u.row},${u.col}`)
  );

  const bestCost: Record<string, number> = { [`${unit.row},${unit.col}`]: 0 };
  const queue: Array<{ r: number; c: number; cost: number }> = [{ r: unit.row, c: unit.col, cost: 0 }];
  const reachable: Array<{ row: number; col: number }> = [];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (nr < 0 || nr >= 14 || nc < 0 || nc >= 15) continue;
      if (enemySet.has(`${nr},${nc}`)) continue;
      const terrain = battle.map[nr][nc];
      const stepCost = TERRAIN_META[terrain]?.moveCost ?? 1;
      const nextCost = cur.cost + stepCost;
      if (nextCost > maxPts) continue;
      const key = `${nr},${nc}`;
      if (bestCost[key] === undefined || nextCost < bestCost[key]) {
        bestCost[key] = nextCost;
        queue.push({ r: nr, c: nc, cost: nextCost });
        if (!occupied.has(key)) {
          reachable.push({ row: nr, col: nc });
        }
      }
    }
  }
  return reachable;
}

export function getAttackableTargets(battle: BattleState, unitUid: string): BattleUnit[] {
  const unit = battle.units.find((u) => u.uid === unitUid);
  if (!unit || unit.troops <= 0 || unit.acted) return [];
  const formId = unit.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  // 弓矢陣 (5) or 八方陣 (7) allow range 2
  const maxRange = formId === 5 || formId === 7 ? 2 : 1;
  return battle.units.filter((e) => {
    if (e.side === unit.side || e.troops <= 0) return false;
    const dist = Math.abs(e.row - unit.row) + Math.abs(e.col - unit.col);
    return dist <= maxRange;
  });
}

function evaluateBattleEnd(battle: BattleState): BattleState {
  if (battle.result !== 'ongoing') return battle;
  const atkAlive = battle.units.filter((u) => u.side === 'atk' && u.troops > 0 && u.morale > 10);
  const defAlive = battle.units.filter((u) => u.side === 'def' && u.troops > 0 && u.morale > 10);
  const cityTile = findCityTile(battle.map);
  const atkOnCity = atkAlive.some((u) => u.row === cityTile.row && u.col === cityTile.col);
  const defOnCity = defAlive.some((u) => u.row === cityTile.row && u.col === cityTile.col);

  if (defAlive.length === 0 || (atkOnCity && !defOnCity)) {
    return {
      ...battle,
      result: 'atk_win',
      logs: [`攻方大獲全勝！成功攻克 ${CITY_STATIC_MAP[battle.targetCityId].name}！`, ...battle.logs].slice(0, 40),
    };
  }
  if (atkAlive.length === 0 || battle.turn > battle.maxTurns) {
    return {
      ...battle,
      result: 'def_win',
      logs: [`守軍死守不退，${CITY_STATIC_MAP[battle.targetCityId].name} 保衛戰告捷！`, ...battle.logs].slice(0, 40),
    };
  }
  return battle;
}

export function moveBattleUnit(
  battle: BattleState,
  unitUid: string,
  row: number,
  col: number
): BattleState {
  const unit = battle.units.find((u) => u.uid === unitUid);
  if (!unit || unit.acted || unit.side !== battle.activeSide) return battle;
  const reachable = getReachableTiles(battle, unitUid);
  if (!reachable.some((t) => t.row === row && t.col === col)) return battle;

  // If stance is retreat and unit moves to column 0 (for atk) or 14 (for def), unit withdraws
  const withdrew =
    unit.stance === 'retreat' && ((unit.side === 'atk' && col === 0) || (unit.side === 'def' && col === 14));

  const units = battle.units.map((u) =>
    u.uid === unitUid
      ? { ...u, row, col, troops: withdrew ? 0 : u.troops, acted: true }
      : u
  );
  const msg = withdrew
    ? `${unit.name} 全軍安全撤離戰區。`
    : `${unit.name} 移師至 (${row + 1}, ${col + 1})。`;
  return evaluateBattleEnd({
    ...battle,
    units,
    logs: [msg, ...battle.logs].slice(0, 40),
  });
}

export function setUnitStance(battle: BattleState, unitUid: string, stance: TacticStance): BattleState {
  return {
    ...battle,
    units: battle.units.map((u) => (u.uid === unitUid ? { ...u, stance } : u)),
  };
}

/**
 * 1992 WS.EXE (0x18b05..0x18d55) 五項戰場戰力優勢比較公式
 * 兵力/20 + (訓練+武裝)/12 + 武將能力 + 地形加成 + 陣法最高熟練度（集火主帥×2）
 */
export function calcCombatAdvantage(
  state: GameState,
  battle: BattleState,
  atk: BattleUnit,
  def: BattleUnit
): { atkScore: number; defScore: number; advantage: number } {
  const atkGen = state.generals[atk.generalId];
  const defGen = state.generals[def.generalId];
  const atkForm = atk.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const defForm = def.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;

  const atkMaxForm = atkGen ? Math.max(atkGen.formations[atkForm] ?? 0, ...atkGen.formations) : 1;
  const defMaxForm = defGen ? Math.max(defGen.formations[defForm] ?? 0, ...defGen.formations) : 1;

  const atkTerrain = battle.map[atk.row]?.[atk.col] ?? 1;
  const defTerrain = battle.map[def.row]?.[def.col] ?? 1;
  const atkTerrVal = Math.round((TERRAIN_META[atkTerrain]?.defBonus ?? 0) / 10);
  const defTerrVal = Math.round((TERRAIN_META[defTerrain]?.defBonus ?? 0) / 10);
  const wallVal = defTerrain === 6 ? Math.round(battle.wallHp / 18) : 0;

  let atkScore =
    Math.floor(atk.troops / 20) +
    Math.floor((atk.training + atk.weaponRate) / 12) +
    Math.floor(((atkGen?.yong ?? 60) + (atkGen?.yan ?? 60)) / 22) +
    atkTerrVal +
    atkMaxForm;

  const defScore =
    Math.floor(def.troops / 20) +
    Math.floor((def.training + def.weaponRate) / 12) +
    Math.floor(((defGen?.yong ?? 55) + (defGen?.zhi ?? 55)) / 22) +
    defTerrVal +
    wallVal +
    defMaxForm;

  if (def.roleIndex === 2) {
    atkScore = Math.round(atkScore * 1.25);
  }
  return { atkScore, defScore, advantage: atkScore - defScore };
}

export function attackBattleUnit(
  state: GameState,
  battle: BattleState,
  attackerUid: string,
  targetUid: string
): BattleState {
  const atk = battle.units.find((u) => u.uid === attackerUid);
  const def = battle.units.find((u) => u.uid === targetUid);
  if (!atk || !def || atk.acted || atk.side !== battle.activeSide || def.troops <= 0) return battle;

  const atkGen = state.generals[atk.generalId];
  const defGen = state.generals[def.generalId];
  const atkForm = atk.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const defForm = def.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const atkFormLvl = atkGen?.formations[atkForm] ?? 1;
  const defFormLvl = defGen?.formations[defForm] ?? 1;

  const terrain = battle.map[def.row][def.col];
  const terrBonus = TERRAIN_META[terrain]?.defBonus ?? 0;
  const wallBonus = terrain === 6 ? Math.round(battle.wallHp * 0.28) : 0;
  const { advantage } = calcCombatAdvantage(state, battle, atk, def);
  const advMul = clamp(1 + advantage * 0.025, 0.55, 1.75);

  const atkBase =
    (atk.troops / 20 + 2.5) *
    (0.75 + (atk.training + atk.weaponRate) / 240) *
    (0.75 + ((atkGen?.yong ?? 60) * 0.6 + (atkGen?.yan ?? 60) * 0.4) / 220) *
    (1 + atkFormLvl * 0.07) *
    STANCE_META[atk.stance].atkMod *
    advMul;

  const defBase =
    (0.8 + (def.training + def.weaponRate) / 260) *
    (0.8 + ((defGen?.yong ?? 55) * 0.5 + (defGen?.zhi ?? 55) * 0.5) / 240) *
    (1 + defFormLvl * 0.06) *
    (1 + (terrBonus + wallBonus) / 110) *
    STANCE_META[def.stance].defMod;

  const dmgToDef = clamp(Math.round((atkBase * 3.8) / defBase + Math.random() * 4), 2, def.troops);
  const dist = Math.abs(atk.row - def.row) + Math.abs(atk.col - def.col);
  // Counterattack only if adjacent and defender survives
  const remainingDef = def.troops - dmgToDef;
  const dmgToAtk =
    dist === 1 && remainingDef > 0
      ? clamp(Math.round(((remainingDef / 24 + 1.5) * defBase) / (atkBase * 0.45 + 1.2)), 1, Math.max(1, atk.troops - 1))
      : 0;

  const wallDmg = terrain === 6 ? Math.min(battle.wallHp, Math.max(2, Math.round(dmgToDef * 0.8))) : 0;
  const defMoraleLoss = clamp(Math.round(dmgToDef * 0.65), 3, 25);

  const units = battle.units.map((u) => {
    if (u.uid === atk.uid) {
      const nt = Math.max(0, u.troops - dmgToAtk);
      return {
        ...u,
        troops: nt,
        chariots: Math.min(u.chariots, nt + 5),
        weaponRate: calcWeaponRate(nt, Math.min(u.chariots, nt + 5)),
        acted: true,
      };
    }
    if (u.uid === def.uid) {
      const nt = Math.max(0, u.troops - dmgToDef);
      const nm = Math.max(0, u.morale - defMoraleLoss);
      return {
        ...u,
        troops: nm <= 10 ? 0 : nt,
        chariots: Math.min(u.chariots, nt + 5),
        weaponRate: calcWeaponRate(nt, Math.min(u.chariots, nt + 5)),
        morale: nm,
      };
    }
    return u;
  });

  const extra = remainingDef <= 0 || def.morale - defMoraleLoss <= 10 ? `【${def.name}軍潰散！】` : '';
  const msg = `${atk.name} 攻擊 ${def.name}，擊潰 ${dmgToDef * 100} 兵${dmgToAtk > 0 ? `（自損 ${dmgToAtk * 100}）` : ''}。${extra}`;

  return evaluateBattleEnd({
    ...battle,
    wallHp: Math.max(0, battle.wallHp - wallDmg),
    units,
    logs: [msg, ...battle.logs].slice(0, 40),
  });
}

export function castStratagem(
  state: GameState,
  battle: BattleState,
  casterUid: string,
  targetUid: string,
  kind: '離間' | '威嚇' | '謠言'
): BattleState {
  const caster = battle.units.find((u) => u.uid === casterUid);
  const target = battle.units.find((u) => u.uid === targetUid);
  if (!caster || !target || caster.acted || caster.side !== battle.activeSide) return battle;

  const cGen = state.generals[caster.generalId];
  const tGen = state.generals[target.generalId];
  const cInt = cGen?.zhi ?? 55;
  const tInt = tGen?.zhi ?? 50;
  const chance = clamp(45 + (cInt - tInt) * 1.1 + ((cGen?.xin ?? 60) - 50) * 0.3, 18, 92);
  const success = Math.random() * 100 < chance;

  let units = battle.units.map((u) => (u.uid === casterUid ? { ...u, acted: true } : u));
  let msg = `計策失敗!! ${caster.name} 對 ${target.name} 施展「${kind}」被識破。`;

  if (success) {
    const moraleDrop = kind === '威嚇' ? 24 : kind === '離間' ? 20 : 16;
    const troopDrop = kind === '離間' ? Math.min(target.troops - 1, Math.max(1, Math.round(target.troops * 0.12))) : 0;
    units = units.map((u) => {
      if (u.uid !== targetUid) return u;
      const nm = Math.max(0, u.morale - moraleDrop);
      const nt = nm <= 10 ? 0 : Math.max(0, u.troops - troopDrop);
      return { ...u, morale: nm, troops: nt };
    });
    msg = `計策成功!! ${caster.name} 施展「${kind}」，${target.name} 士氣大降 ${moraleDrop}${troopDrop > 0 ? `，逃散 ${troopDrop * 100} 兵` : ''}！`;
  }

  return evaluateBattleEnd({
    ...battle,
    units,
    logs: [msg, ...battle.logs].slice(0, 40),
  });
}

export function waitBattleUnit(battle: BattleState, unitUid: string): BattleState {
  return {
    ...battle,
    units: battle.units.map((u) => (u.uid === unitUid ? { ...u, acted: true } : u)),
  };
}

export function endBattleSideTurn(battle: BattleState): BattleState {
  if (battle.result !== 'ongoing') return battle;
  const nextSide = battle.activeSide === 'atk' ? 'def' : 'atk';
  const nextTurn = nextSide === 'atk' ? battle.turn + 1 : battle.turn;
  const units = battle.units.map((u) => ({ ...u, acted: false }));
  return evaluateBattleEnd({
    ...battle,
    activeSide: nextSide,
    turn: nextTurn,
    units,
  });
}

/** Run AI for all unacted units of the specified side */
export function runBattleAISide(state: GameState, battle: BattleState, side: 'atk' | 'def'): BattleState {
  let cur = battle;
  const cityTile = findCityTile(cur.map);
  const unitIds = cur.units.filter((u) => u.side === side && u.troops > 0 && !u.acted).map((u) => u.uid);

  for (const uid of unitIds) {
    if (cur.result !== 'ongoing') break;
    const u = cur.units.find((x) => x.uid === uid);
    if (!u || u.troops <= 0 || u.acted) continue;

    // 1. If enemy adjacent/in range, attack weakest
    const targets = getAttackableTargets(cur, uid);
    if (targets.length > 0) {
      targets.sort((a, b) => a.troops - b.troops);
      const uGen = state.generals[u.generalId];
      if ((uGen?.zhi ?? 50) >= 85 && targets[0].morale > 40 && Math.random() < 0.35) {
        cur = castStratagem(state, cur, uid, targets[0].uid, '威嚇');
      } else {
        cur = attackBattleUnit(state, cur, uid, targets[0].uid);
      }
      continue;
    }

    // 2. Otherwise move toward nearest enemy (for atk, also toward city tile if close)
    const enemies = cur.units.filter((e) => e.side !== side && e.troops > 0);
    if (enemies.length === 0) {
      cur = waitBattleUnit(cur, uid);
      continue;
    }
    const reachable = getReachableTiles(cur, uid);
    if (reachable.length > 0 && !(u.isCityGarrison && u.row === cityTile.row && u.col === cityTile.col)) {
      const goal =
        side === 'atk' && Math.random() < 0.45
          ? cityTile
          : { row: enemies[0].row, col: enemies[0].col };
      // Find closest enemy if not aiming at city
      let bestTile = reachable[0];
      let bestScore = Infinity;
      for (const tile of reachable) {
        const dist = Math.abs(tile.row - goal.row) + Math.abs(tile.col - goal.col);
        if (dist < bestScore) {
          bestScore = dist;
          bestTile = tile;
        }
      }
      cur = moveBattleUnit(cur, uid, bestTile.row, bestTile.col);
    } else {
      cur = waitBattleUnit(cur, uid);
    }
  }
  return evaluateBattleEnd(cur);
}

export function autoResolveBattle(state: GameState, battle: BattleState): BattleState {
  let cur = battle;
  let guard = 0;
  while (cur.result === 'ongoing' && guard < 50) {
    cur = runBattleAISide(state, cur, cur.activeSide);
    if (cur.result === 'ongoing') {
      cur = endBattleSideTurn(cur);
    }
    guard++;
  }
  return cur;
}

/** Commit completed battle results back to strategic GameState */
export function applyBattleOutcomeToGameState(state: GameState): GameState {
  const b = state.battle;
  if (!b || b.result === 'ongoing') return state;

  let cities = { ...state.cities };
  let generals = { ...state.generals };
  let countries = { ...state.countries };

  const targetCity = { ...cities[b.targetCityId] };
  const fromCity = { ...cities[b.fromCityId] };
  const targetName = CITY_STATIC_MAP[b.targetCityId].name;

  // Update attacker generals
  for (const u of b.units) {
    if (u.generalId <= 0 || !generals[u.generalId]) continue;
    const g = generals[u.generalId];
    if (u.side === 'atk') {
      if (b.result === 'atk_win') {
        generals[g.id] = {
          ...g,
          troops: u.troops,
          chariots: u.chariots,
          weaponRate: u.weaponRate,
          cityId: u.troops > 0 ? b.targetCityId : b.fromCityId,
          status: g.status === 1 ? 2 : g.status,
        };
      } else {
        // Defeated attacker retreats to origin city (or captured if completely routed)
        const captured = u.troops === 0 && Math.random() < 0.25 && g.status !== 0;
        generals[g.id] = {
          ...g,
          troops: u.troops,
          chariots: u.chariots,
          weaponRate: u.weaponRate,
          cityId: captured ? b.targetCityId : b.fromCityId,
          status: captured ? 6 : g.status,
        };
      }
    } else {
      // Defender generals
      if (b.result === 'atk_win') {
        const captured = Math.random() < 0.45 && g.status !== 0;
        if (captured) {
          generals[g.id] = {
            ...g,
            troops: 0,
            chariots: 0,
            weaponRate: 0,
            cityId: b.targetCityId,
            status: 6, // 囚犯
          };
        } else {
          // Flee to another friendly city or become free (在野)
          const otherFriendly = Object.values(cities).find(
            (c) => c.owner === b.defenderCountryId && c.id !== b.targetCityId
          );
          generals[g.id] = {
            ...g,
            troops: Math.max(0, Math.min(10, u.troops)),
            chariots: 0,
            weaponRate: 0,
            cityId: otherFriendly ? otherFriendly.id : b.targetCityId,
            status: otherFriendly ? (g.status === 1 ? 2 : g.status) : 3,
          };
        }
      } else {
        generals[g.id] = {
          ...g,
          troops: u.troops,
          chariots: u.chariots,
          weaponRate: u.weaponRate,
        };
      }
    }
  }

  let nextLogsMsg = '';
  if (b.result === 'atk_win') {
    // Also any remaining defenders in targetCity who didn't fight flee or become free
    for (const gidStr of Object.keys(generals)) {
      const gid = Number(gidStr);
      const g = generals[gid];
      if (g.cityId === b.targetCityId && g.status <= 2 && !b.units.some((u) => u.generalId === gid)) {
        const otherFriendly = Object.values(cities).find(
          (c) => c.owner === b.defenderCountryId && c.id !== b.targetCityId
        );
        generals[gid] = {
          ...g,
          cityId: otherFriendly ? otherFriendly.id : b.targetCityId,
          status: otherFriendly ? (g.status === 1 ? 2 : g.status) : 3,
        };
      }
    }

    const survivingAtk = b.units.filter((u) => u.side === 'atk' && u.troops > 0 && u.generalId > 0);
    const newGovId = survivingAtk[0]?.generalId ?? 0;
    if (newGovId && generals[newGovId] && generals[newGovId].status === 2) {
      generals[newGovId] = { ...generals[newGovId], status: 1 };
    }
    // Check if fromCity lost its governor
    if (fromCity.governorId && generals[fromCity.governorId]?.cityId !== fromCity.id) {
      const rem = Object.values(generals).find((g) => g.cityId === fromCity.id && g.status <= 2);
      fromCity.governorId = rem?.id ?? 0;
    }

    targetCity.owner = b.attackerCountryId;
    targetCity.adminMode = b.attackerCountryId === state.playerCountryId ? 0 : 1;
    targetCity.wall = Math.max(10, b.wallHp);
    targetCity.governorId = newGovId;
    targetCity.support = Math.max(25, targetCity.support - 10);
    cities[b.targetCityId] = targetCity;
    cities[b.fromCityId] = fromCity;

    const atkName = COUNTRY_META_MAP[b.attackerCountryId].name;
    nextLogsMsg = `${atkName} 攻佔 ${targetName}！`;
  } else {
    targetCity.wall = Math.max(5, b.wallHp);
    cities[b.targetCityId] = targetCity;
    const defName = COUNTRY_META_MAP[b.defenderCountryId].name;
    nextLogsMsg = `${defName} 成功擊退進犯 ${targetName} 之敵軍！`;
  }

  let next: GameState = {
    ...state,
    cities,
    generals,
    countries,
    battle: null,
  };
  next = reassignCapitalIfLost(next, b.defenderCountryId);
  next = addLog(next, 'war', nextLogsMsg);
  next = checkVictory(next);
  return next;
}
