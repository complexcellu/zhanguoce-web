import { CITY_STATIC_MAP, COUNTRY_META_MAP, FORMATION_POWER, GAME_DATA, TERRAIN_META } from './data';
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
    const isValid = (r: number, c: number) =>
      !usedCoords.has(`${r},${c}`) && !TERRAIN_META[map[r]?.[c]]?.impassable;

    if (isValid(r0, c0)) {
      usedCoords.add(`${r0},${c0}`);
      return { r: r0, c: c0 };
    }
    for (let dist = 1; dist < 15; dist++) {
      for (let dr = -dist; dr <= dist; dr++) {
        for (let dc = -dist; dc <= dist; dc++) {
          const nr = clamp(r0 + dr, 0, 13);
          const nc = clamp(c0 + dc, minC, maxC);
          if (isValid(nr, nc)) {
            usedCoords.add(`${nr},${nc}`);
            return { r: nr, c: nc };
          }
        }
      }
    }
    for (let dist = 1; dist < 15; dist++) {
      for (let dr = -dist; dr <= dist; dr++) {
        for (let dc = -dist; dc <= dist; dc++) {
          const nr = clamp(r0 + dr, 0, 13);
          const nc = clamp(c0 + dc, 0, 14);
          if (isValid(nr, nc)) {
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
      // WS.EXE 0x17c96..0x17d4a: (zhi + yong + power) / 2, max 99
      morale: clamp(Math.trunc((g.zhi + g.yong + (g.power ?? 0)) / 2), 10, 99),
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
        // WS.EXE 0x17c96..0x17d4a: (zhi + yong + power) / 2, max 99
        morale: clamp(Math.trunc((g.zhi + g.yong + (g.power ?? 0)) / 2), 10, 99),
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

/** Exact WS.EXE 0x17b32 & 0x18feb: morale >= 7 and movePoints = max(1, trunc(training / 20)) */
export function getUnitMaxMove(unit: BattleUnit): number {
  if (unit.morale < 7) return 0;
  return Math.max(1, Math.trunc(unit.training / 20));
}

export function getReachableTiles(battle: BattleState, unitUid: string): Array<{ row: number; col: number }> {
  const unit = battle.units.find((u) => u.uid === unitUid);
  if (!unit || unit.troops <= 0 || unit.acted) return [];

  const maxPts = getUnitMaxMove(unit);
  if (maxPts <= 0) return [];

  const occupied = new Set(
    battle.units.filter((u) => u.troops > 0 && u.uid !== unitUid).map((u) => `${u.row},${u.col}`)
  );
  const enemySet = new Set(
    battle.units.filter((u) => u.troops > 0 && u.side !== unit.side).map((u) => `${u.row},${u.col}`)
  );

  const bestCost: Record<string, number> = { [`${unit.row},${unit.col}`]: 0 };
  const queue: Array<{ r: number; c: number; cost: number; steps: number }> = [
    { r: unit.row, c: unit.col, cost: 0, steps: 0 },
  ];
  const reachable: Array<{ row: number; col: number }> = [];
  const seenReachable = new Set<string>();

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
      const key = `${nr},${nc}`;
      if (enemySet.has(key)) continue;
      const terrain = battle.map[nr][nc];
      const tMeta = TERRAIN_META[terrain];
      if (!tMeta || tMeta.impassable || tMeta.moveCost >= 255) continue;

      const stepCost = tMeta.moveCost;
      const nextCost = cur.cost + stepCost;
      // WS.EXE 0x1924c: always allow at least 1 step onto passable tile even if stepCost > maxPts
      const firstStepAllowed = cur.steps === 0 && nextCost > maxPts;
      if (nextCost > maxPts && !firstStepAllowed) continue;

      if (!occupied.has(key) && !seenReachable.has(key)) {
        seenReachable.add(key);
        reachable.push({ row: nr, col: nc });
      }
      if (nextCost <= maxPts && (bestCost[key] === undefined || nextCost < bestCost[key])) {
        bestCost[key] = nextCost;
        queue.push({ r: nr, c: nc, cost: nextCost, steps: cur.steps + 1 });
      }
    }
  }
  return reachable;
}

/** Exact 1992 WS.EXE 0x18d7d & 0x30f2a: all formations attack adjacent tiles (range 1) */
export function getAttackableTargets(battle: BattleState, unitUid: string): BattleUnit[] {
  const unit = battle.units.find((u) => u.uid === unitUid);
  if (!unit || unit.troops <= 0 || unit.acted) return [];
  const maxRange = 1;
  return battle.units.filter((e) => {
    if (e.side === unit.side || e.troops <= 0) return false;
    const dist = Math.abs(e.row - unit.row) + Math.abs(e.col - unit.col);
    return dist <= maxRange;
  });
}

function evaluateBattleEnd(battle: BattleState): BattleState {
  if (battle.result !== 'ongoing') return battle;
  const atkAlive = battle.units.filter((u) => u.side === 'atk' && u.troops > 0 && u.morale >= 7);
  const defAlive = battle.units.filter((u) => u.side === 'def' && u.troops > 0 && u.morale >= 7);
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
 * Exact 1992 WS.EXE (0x18b05..0x18d55) 五項戰場戰力優勢比較公式
 * troops/20 + morale/12 + chariots/20 + terrainDefVal + maxFormationSkill（守軍於城池格時攻方評比×2）
 */
export function calcCombatAdvantage(
  state: GameState,
  battle: BattleState,
  atk: BattleUnit,
  def: BattleUnit
): { atkScore: number; defScore: number; advantage: number } {
  const atkGen = state.generals[atk.generalId];
  const defGen = state.generals[def.generalId];

  const atkTerrain = battle.map[atk.row]?.[atk.col] ?? 1;
  const defTerrain = battle.map[def.row]?.[def.col] ?? 1;
  const atkTerrainVal = TERRAIN_META[atkTerrain]?.defVal ?? 2;
  const defTerrainVal = TERRAIN_META[defTerrain]?.defVal ?? 2;
  const atkMaxForm = atkGen ? Math.max(...atkGen.formations) : 0;
  const defMaxForm = defGen ? Math.max(...defGen.formations) : 0;

  let atkScore =
    Math.trunc(atk.troops / 20) +
    Math.trunc(atk.morale / 12) +
    Math.trunc(atk.chariots / 20) +
    atkTerrainVal +
    atkMaxForm;

  const defScore =
    Math.trunc(def.troops / 20) +
    Math.trunc(def.morale / 12) +
    Math.trunc(def.chariots / 20) +
    defTerrainVal +
    defMaxForm;

  if (defTerrain === 6) {
    atkScore *= 2;
  }
  return { atkScore, defScore, advantage: atkScore - defScore };
}

/**
 * Exact 1992 WS.EXE (0x1e2d6..0x1e6cf) 接戰傷害與折損公式
 * raw = troops/30 + weaponRate/30 + morale/20 + terrainDefVal + formTerm; dmg = clamp(raw - enemyYong/10, 1, 70)
 */
export function calcClashDamage(
  state: GameState,
  battle: BattleState,
  atk: BattleUnit,
  def: BattleUnit
): {
  dmgToDef: number;
  dmgToAtk: number;
  dmgToAtkRaw: number;
  atkChariotLoss: number;
  defChariotLoss: number;
  wallDmg: number;
} {
  const atkGen = state.generals[atk.generalId];
  const defGen = state.generals[def.generalId];
  const atkForm = atk.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const defForm = def.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;

  const atkTerrain = battle.map[atk.row]?.[atk.col] ?? 1;
  const defTerrain = battle.map[def.row]?.[def.col] ?? 1;
  const atkTerrainVal = TERRAIN_META[atkTerrain]?.defVal ?? 2;
  const defTerrainVal = TERRAIN_META[defTerrain]?.defVal ?? 2;

  const atkFormTerm =
    (FORMATION_POWER[atkForm] ?? 1) + (atkGen?.formations[atkForm] ?? 0) - (atk.roleIndex !== 0 ? 5 : 0);
  const defFormTerm =
    (FORMATION_POWER[defForm] ?? 1) + (defGen?.formations[defForm] ?? 0) - (def.roleIndex !== 0 ? 5 : 0);

  const rawAtk =
    Math.trunc(atk.troops / 30) +
    Math.trunc(atk.weaponRate / 30) +
    Math.trunc(atk.morale / 20) +
    atkTerrainVal +
    atkFormTerm;

  const rawDef = def.isCityGarrison
    ? Math.trunc(battle.wallHp / 20)
    : Math.trunc(def.troops / 30) +
      Math.trunc(def.weaponRate / 30) +
      Math.trunc(def.morale / 20) +
      defTerrainVal +
      defFormTerm;

  const atkDefRed = Math.trunc((atkGen?.yong ?? 50) / 10);
  const defDefRed = def.isCityGarrison ? 0 : Math.trunc((defGen?.yong ?? 50) / 10);

  const dmgToDefRaw = clamp(rawAtk - defDefRed, 1, 70);
  const dmgToAtkRaw = clamp(rawDef - atkDefRed, 1, 70);

  const dmgToDef = Math.min(def.troops, dmgToDefRaw);
  const dist = Math.abs(atk.row - def.row) + Math.abs(atk.col - def.col);
  const dmgToAtk = dist === 1 ? Math.min(atk.troops, dmgToAtkRaw) : 0;

  const defChariotLoss = Math.trunc(atk.weaponRate / 30);
  const atkChariotLoss = dist === 1 ? Math.trunc(def.weaponRate / 30) : 0;
  const wallDmg = defTerrain === 6 ? Math.min(battle.wallHp, Math.max(1, Math.trunc(dmgToDef / 5))) : 0;

  return { dmgToDef, dmgToAtk, dmgToAtkRaw, atkChariotLoss, defChariotLoss, wallDmg };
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

  const { dmgToDef, dmgToAtk, dmgToAtkRaw, atkChariotLoss, defChariotLoss, wallDmg } = calcClashDamage(
    state,
    battle,
    atk,
    def
  );
  const remainingDef = def.troops - dmgToDef;
  const atkWonClash = dmgToDef > dmgToAtkRaw;

  const nextAtkMorale = atkWonClash
    ? clamp(atk.morale + 2, 0, 99)
    : clamp(atk.morale - Math.max(2, Math.trunc(dmgToAtk / 2)), 0, 99);
  const nextDefMorale = atkWonClash
    ? clamp(def.morale - Math.max(3, Math.trunc(dmgToDef / 2)), 0, 99)
    : clamp(def.morale + 1, 0, 99);

  const units = battle.units.map((u) => {
    if (u.uid === atk.uid) {
      const nt = nextAtkMorale < 7 ? 0 : Math.max(0, u.troops - dmgToAtk);
      const nc = Math.max(0, u.chariots - atkChariotLoss);
      return {
        ...u,
        troops: nt,
        chariots: nc,
        weaponRate: calcWeaponRate(nt, nc),
        morale: nextAtkMorale,
        acted: true,
      };
    }
    if (u.uid === def.uid) {
      const nt = nextDefMorale < 7 ? 0 : Math.max(0, u.troops - dmgToDef);
      const nc = Math.max(0, u.chariots - defChariotLoss);
      return {
        ...u,
        troops: nt,
        chariots: nc,
        weaponRate: calcWeaponRate(nt, nc),
        morale: nextDefMorale,
      };
    }
    return u;
  });

  const extra = remainingDef <= 0 || nextDefMorale < 7 ? `【${def.name}軍潰散！】` : '';
  const msg = `${atk.name} 攻擊 ${def.name}，擊潰 ${dmgToDef * 100} 兵${dmgToAtk > 0 ? `（自損 ${dmgToAtk * 100}）` : ''}。${extra}`;

  return evaluateBattleEnd({
    ...battle,
    wallHp: Math.max(0, battle.wallHp - wallDmg),
    units,
    logs: [msg, ...battle.logs].slice(0, 40),
  });
}

/** Exact 1992 WS.EXE (0x1cbf0..0x1cf57) 戰場計策公式 */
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
  const rand3 = () => Math.floor(Math.random() * 3);

  let success = false;
  if (kind === '威嚇') {
    const cYong = cGen?.yong ?? 55;
    const tYong = tGen?.yong ?? 50;
    success =
      (cYong - tYong) * rand3() > 20 &&
      (caster.troops - target.troops) * rand3() > 20 &&
      (caster.morale - target.morale) * rand3() > 20;
  } else {
    const cZhi = cGen?.zhi ?? 55;
    const tZhi = tGen?.zhi ?? 50;
    success = (cZhi - tZhi) * rand3() > 20;
  }

  let units = battle.units;
  let msg = '';

  if (success) {
    if (kind === '離間') {
      const nextTroops = Math.max(1, target.troops - Math.trunc(target.troops / 5));
      const troopDrop = target.troops - nextTroops;
      units = battle.units.map((u) => {
        if (u.uid === casterUid) return { ...u, acted: true };
        if (u.uid === targetUid) {
          const nc = Math.min(u.chariots, nextTroops);
          return { ...u, troops: nextTroops, chariots: nc, weaponRate: calcWeaponRate(nextTroops, nc) };
        }
        return u;
      });
      msg = `計策成功!! ${caster.name} 施展「離間」，${target.name} 逃散 ${troopDrop * 100} 兵！`;
    } else {
      const nextMorale = Math.max(10, target.morale - Math.trunc(target.morale / 5));
      const moraleDrop = target.morale - nextMorale;
      units = battle.units.map((u) => {
        if (u.uid === casterUid) return { ...u, acted: true };
        if (u.uid === targetUid) return { ...u, morale: nextMorale };
        return u;
      });
      msg = `計策成功!! ${caster.name} 施展「${kind}」，${target.name} 士氣大降 ${moraleDrop}！`;
    }
  } else {
    const nextCasterMorale = Math.max(10, caster.morale - Math.trunc(caster.morale / 10));
    units = battle.units.map((u) =>
      u.uid === casterUid ? { ...u, morale: nextCasterMorale, acted: true } : u
    );
    msg = `計策失敗!! ${caster.name} 對 ${target.name} 施展「${kind}」被識破，士氣反降。`;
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

    const enemies = cur.units.filter((e) => e.side !== side && e.troops > 0);
    const reachable = getReachableTiles(cur, uid);

    // Retreat stance: head directly to side's withdrawal edge (col 0 for atk, col 14 for def)
    if (u.stance === 'retreat') {
      if (reachable.length > 0) {
        const exitCol = side === 'atk' ? 0 : 14;
        let bestTile = reachable[0];
        let bestDist = Infinity;
        for (const tile of reachable) {
          const dist = Math.abs(tile.col - exitCol);
          if (dist < bestDist) {
            bestDist = dist;
            bestTile = tile;
          }
        }
        cur = moveBattleUnit(cur, uid, bestTile.row, bestTile.col);
      } else {
        cur = waitBattleUnit(cur, uid);
      }
      continue;
    }

    // Skirmish stance: cast stratagem if intelligent, or fall back when low on troops
    if (u.stance === 'skirmish' && enemies.length > 0) {
      const uGen = state.generals[u.generalId];
      if ((uGen?.zhi ?? 50) >= 75 && Math.random() < 0.45) {
        const sortedE = enemies.slice().sort((a, b) => b.troops - a.troops);
        cur = castStratagem(state, cur, uid, sortedE[0].uid, sortedE[0].morale > 40 ? '謠言' : '離間');
        continue;
      }
      if (u.troops < 25 && !(u.row === cityTile.row && u.col === cityTile.col) && reachable.length > 0) {
        const nearest = enemies.slice().sort(
          (a, b) => Math.abs(a.row - u.row) + Math.abs(a.col - u.col) - (Math.abs(b.row - u.row) + Math.abs(b.col - u.col))
        )[0];
        let bestTile = reachable[0];
        let bestDist = -1;
        for (const tile of reachable) {
          const dist = Math.abs(tile.row - nearest.row) + Math.abs(tile.col - nearest.col);
          if (dist > bestDist) {
            bestDist = dist;
            bestTile = tile;
          }
        }
        cur = moveBattleUnit(cur, uid, bestTile.row, bestTile.col);
        continue;
      }
    }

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

    // Hold stance: keep position if no adjacent enemy
    if (u.stance === 'hold') {
      cur = waitBattleUnit(cur, uid);
      continue;
    }

    // 2. Otherwise move toward nearest enemy (or city tile for attackers)
    if (enemies.length === 0) {
      cur = waitBattleUnit(cur, uid);
      continue;
    }
    if (reachable.length > 0 && !(u.isCityGarrison && u.row === cityTile.row && u.col === cityTile.col)) {
      const aimCity = side === 'atk' && (u.stance === 'attack' ? Math.random() < 0.65 : Math.random() < 0.45);
      const nearestEnemy = enemies.slice().sort(
        (a, b) => Math.abs(a.row - u.row) + Math.abs(a.col - u.col) - (Math.abs(b.row - u.row) + Math.abs(b.col - u.col))
      )[0];
      const goal = aimCity ? cityTile : { row: nearestEnemy.row, col: nearestEnemy.col };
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

    targetCity.owner = b.attackerCountryId;
    targetCity.adminMode = b.attackerCountryId === state.playerCountryId ? 0 : 1;
    targetCity.wall = Math.max(10, b.wallHp);
    targetCity.governorId = newGovId;
    targetCity.support = Math.max(25, targetCity.support - 10);
    cities[b.targetCityId] = targetCity;

    const atkName = COUNTRY_META_MAP[b.attackerCountryId].name;
    nextLogsMsg = `${atkName} 攻佔 ${targetName}！`;
  } else {
    targetCity.wall = Math.max(5, b.wallHp);
    cities[b.targetCityId] = targetCity;
    const defName = COUNTRY_META_MAP[b.defenderCountryId].name;
    nextLogsMsg = `${defName} 成功擊退進犯 ${targetName} 之敵軍！`;
  }

  // Ensure fromCity & targetCity governors remain valid (handles captured/moved commanders in both win and loss)
  for (const checkCityId of [b.fromCityId, b.targetCityId]) {
    const c = cities[checkCityId];
    if (!c) continue;
    const curGov = c.governorId ? generals[c.governorId] : undefined;
    if (c.governorId && (!curGov || curGov.cityId !== c.id || curGov.status > 2)) {
      const rem = Object.values(generals).find((g) => g.cityId === c.id && g.status <= 2);
      cities[checkCityId] = { ...c, governorId: rem?.id ?? 0 };
      if (rem && rem.status === 2) {
        generals[rem.id] = { ...rem, status: 1 };
      }
    }
  }

  // Clear PM / official posts whose holders are no longer stationed in the country's capital
  for (const coId of [b.attackerCountryId, b.defenderCountryId]) {
    const co = countries[coId];
    if (!co) continue;
    const isValidOfficeHolder = (gid: number) => {
      if (!gid) return false;
      const g = generals[gid];
      return !!g && g.status <= 2 && co.capitalId > 0 && g.cityId === co.capitalId && cities[g.cityId]?.owner === coId;
    };
    const nextPm = isValidOfficeHolder(co.pmId) ? co.pmId : 0;
    const nextOffs = co.officials.map((oid) => (oid !== nextPm && isValidOfficeHolder(oid) ? oid : 0)) as [
      number,
      number,
      number,
      number,
    ];
    countries[coId] = { ...co, pmId: nextPm, officials: nextOffs };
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
