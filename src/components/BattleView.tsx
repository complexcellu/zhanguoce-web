import React, { useEffect, useMemo, useState } from 'react';
import { FastForward, Film, Music, Play, Shield, Sparkles, Swords, VolumeX } from 'lucide-react';
import {
  attackBattleUnit,
  autoResolveBattle,
  calcClashDamage,
  calcCombatAdvantage,
  castStratagem,
  endBattleSideTurn,
  getAttackableTargets,
  getReachableTiles,
  getUnitMaxMove,
  moveBattleUnit,
  runBattleAISide,
  setUnitStance,
  waitBattleUnit,
} from '../engine/battle';
import { CITY_STATIC_MAP, COUNTRY_META_MAP, FORMATION_POWER, GAME_DATA, STANCE_META, TERRAIN_META } from '../engine/data';
import { getCurrentBgmMeta, nextBgmTrack, playTone, setBgmEnabled, subscribeBgm } from '../engine/sound';
import type { BattleState, GameState, TacticStance } from '../engine/types';
import { Portrait } from './Portrait';
import { TacticalClashModal } from './TacticalClashModal';

interface BattleViewProps {
  state: GameState;
  battle: BattleState;
  onUpdateBattle: (nextBattle: BattleState) => void;
  onFinishBattle: (finalBattle: BattleState) => void;
  onToggleAnim?: () => void;
  onToggleBgm?: () => void;
}

export const BattleView: React.FC<BattleViewProps> = ({
  state,
  battle,
  onUpdateBattle,
  onFinishBattle,
  onToggleAnim,
  onToggleBgm,
}) => {
  const playerSide: 'atk' | 'def' =
    battle.attackerCountryId === state.playerCountryId ? 'atk' : 'def';

  const [selectedUid, setSelectedUid] = useState<string | null>(() => {
    return battle.units.find((u) => u.side === playerSide && u.troops > 0)?.uid ?? null;
  });
  const [stratagemMode, setStratagemMode] = useState<'離間' | '威嚇' | '謠言' | null>(null);
  const [pendingClash, setPendingClash] = useState<{ atkUid: string; defUid: string } | null>(null);
  const [bgmMeta, setBgmMeta] = useState(() => getCurrentBgmMeta());

  useEffect(() => subscribeBgm(() => setBgmMeta(getCurrentBgmMeta())), []);

  const selectedUnit = battle.units.find((u) => u.uid === selectedUid && u.troops > 0) ?? null;

  const isPlayerTurn = battle.result === 'ongoing' && battle.activeSide === playerSide;
  const isWinter = state.month === 12 || state.month <= 2;
  const tileSheetUrl = isWinter ? 'url(./assets/battle_tiles_winter.png)' : 'url(./assets/battle_tiles.png)';

  const reachableSet = useMemo(() => {
    if (!isPlayerTurn || !selectedUnit || selectedUnit.side !== playerSide || selectedUnit.acted || stratagemMode) {
      return new Set<string>();
    }
    return new Set(getReachableTiles(battle, selectedUnit.uid).map((t) => `${t.row},${t.col}`));
  }, [battle, isPlayerTurn, selectedUnit, playerSide, stratagemMode]);

  const attackableUids = useMemo(() => {
    if (!isPlayerTurn || !selectedUnit || selectedUnit.side !== playerSide || selectedUnit.acted) {
      return new Set<string>();
    }
    if (stratagemMode) {
      return new Set(
        battle.units.filter((u) => u.side !== playerSide && u.troops > 0).map((u) => u.uid)
      );
    }
    return new Set(getAttackableTargets(battle, selectedUnit.uid).map((u) => u.uid));
  }, [battle, isPlayerTurn, selectedUnit, playerSide, stratagemMode]);

  const atkCountry = COUNTRY_META_MAP[battle.attackerCountryId];
  const defCountry = COUNTRY_META_MAP[battle.defenderCountryId];
  const targetName = CITY_STATIC_MAP[battle.targetCityId].name;

  const handleCellClick = (row: number, col: number) => {
    if (battle.result !== 'ongoing') return;
    const unitHere = battle.units.find((u) => u.row === row && u.col === col && u.troops > 0);

    if (isPlayerTurn && selectedUnit && selectedUnit.side === playerSide && !selectedUnit.acted) {
      if (unitHere && unitHere.side !== playerSide && attackableUids.has(unitHere.uid)) {
        if (stratagemMode) {
          const next = castStratagem(state, battle, selectedUnit.uid, unitHere.uid, stratagemMode);
          setStratagemMode(null);
          playTone('chime', state.settings.soundEnabled);
          onUpdateBattle(next);
          return;
        }
        if (state.settings.animEnabled) {
          setPendingClash({ atkUid: selectedUnit.uid, defUid: unitHere.uid });
        } else {
          playTone('clash', state.settings.soundEnabled);
          const next = attackBattleUnit(state, battle, selectedUnit.uid, unitHere.uid);
          onUpdateBattle(next);
        }
        return;
      }
      if (!unitHere && reachableSet.has(`${row},${col}`)) {
        playTone('click', state.settings.soundEnabled);
        const next = moveBattleUnit(battle, selectedUnit.uid, row, col);
        onUpdateBattle(next);
        return;
      }
    }

    if (unitHere) {
      setStratagemMode(null);
      setSelectedUid(unitHere.uid);
    }
  };

  const handleEndSideTurn = () => {
    setStratagemMode(null);
    let next = endBattleSideTurn(battle);
    if (next.result === 'ongoing' && next.activeSide !== playerSide) {
      next = runBattleAISide(state, next, next.activeSide);
      if (next.result === 'ongoing') {
        next = endBattleSideTurn(next);
      }
    }
    onUpdateBattle(next);
  };

  const handleAutoStep = () => {
    setStratagemMode(null);
    let next = runBattleAISide(state, battle, battle.activeSide);
    if (next.result === 'ongoing') {
      next = endBattleSideTurn(next);
      if (next.result === 'ongoing' && next.activeSide !== playerSide) {
        next = runBattleAISide(state, next, next.activeSide);
        if (next.result === 'ongoing') {
          next = endBattleSideTurn(next);
        }
      }
    }
    onUpdateBattle(next);
  };

  const handleAutoFinish = () => {
    const resolved = autoResolveBattle(state, battle);
    onUpdateBattle(resolved);
  };

  // Ensure if AI somehow is active side on mount (defensive battle)
  React.useEffect(() => {
    if (battle.result === 'ongoing' && battle.activeSide !== playerSide) {
      let next = runBattleAISide(state, battle, battle.activeSide);
      if (next.result === 'ongoing') {
        next = endBattleSideTurn(next);
      }
      onUpdateBattle(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.activeSide, battle.turn]);

  return (
    <div className="app-shell" style={{ background: '#110e0b' }}>
      {/* Battle Header */}
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong style={{ color: 'var(--accent-gold)', fontSize: 15 }}>
            {targetName}攻防戰（第 {battle.turn}/{battle.maxTurns} 回合）
          </strong>
          {isWinter && (
            <span className="badge" style={{ background: '#24455c', color: '#d8f0ff' }}>
              ❄ 冬雪戰場
            </span>
          )}
          <span className="badge" style={{ background: atkCountry.color }}>
            攻：{atkCountry.name}（{GAME_DATA.formations[battle.attackerFormationId]?.name}）
          </span>
          <span className="badge" style={{ background: defCountry.color }}>
            守：{defCountry.name}（城防 {battle.wallHp}）
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            className="btn-sm"
            onClick={() => {
              if (onToggleBgm) {
                onToggleBgm();
              } else {
                setBgmEnabled(!bgmMeta.enabled);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              nextBgmTrack();
            }}
            title={`音樂：${bgmMeta.trackName}`}
          >
            {bgmMeta.enabled ? <Music size={14} color="#f2c94c" /> : <VolumeX size={14} />}
            <span className="hide-xs">{bgmMeta.enabled ? '配樂' : '靜音'}</span>
          </button>
          {onToggleAnim && (
            <button
              className="btn-sm"
              onClick={onToggleAnim}
              title="切換 5×5 陣型接戰特寫動畫"
            >
              <Film size={14} color={state.settings.animEnabled ? '#f2c94c' : '#8c7d65'} />
              <span className="hide-xs">特寫:{state.settings.animEnabled ? '開' : '關'}</span>
            </button>
          )}
          {battle.result === 'ongoing' ? (
            <>
              <button className="btn-sm" onClick={handleAutoStep}>
                <Play size={14} /> 本回合委任
              </button>
              <button className="btn-sm" onClick={handleAutoFinish}>
                <FastForward size={14} /> 戰果速決
              </button>
              <button className="btn-primary btn-sm" onClick={handleEndSideTurn} disabled={!isPlayerTurn}>
                結束我方行動
              </button>
            </>
          ) : (
            <button className="btn-gold" onClick={() => onFinishBattle(battle)}>
              {battle.result === 'atk_win' ? '攻方勝利 · 班師入城' : '守方勝利 · 結束戰役'}
            </button>
          )}
        </div>
      </header>

      <div className="main-workspace">
        {/* 15 x 14 Tactical Grid */}
        <div className="panel map-pane" style={{ padding: 6, overflow: 'auto', justifyContent: 'center' }}>
          <div className="battle-grid" style={{ maxWidth: 640, width: '100%', margin: '0 auto' }}>
            {battle.map.map((rowArr, r) =>
              rowArr.map((terr, c) => {
                const tMeta = TERRAIN_META[terr] ?? TERRAIN_META[1];
                const unit = battle.units.find((u) => u.row === r && u.col === c && u.troops > 0);
                const isReach = reachableSet.has(`${r},${c}`);
                const isAtk = !!unit && attackableUids.has(unit.uid);
                const isSel = !!unit && unit.uid === selectedUid;
                const unitCountryId = unit
                  ? unit.side === 'atk'
                    ? battle.attackerCountryId
                    : battle.defenderCountryId
                  : 0;
                const unitCo = unit ? COUNTRY_META_MAP[unitCountryId] : null;
                const tilePosX = `${(Math.min(9, Math.max(0, terr)) / 9) * 100}%`;

                return (
                  <div
                    key={`${r}-${c}`}
                    className={`battle-cell ${isReach ? 'reachable' : ''} ${isAtk ? 'attackable' : ''} ${isSel ? 'selected' : ''}`}
                    style={{
                      backgroundColor: tMeta.color,
                      borderColor: terr === 6 ? '#b83b2a' : tMeta.stroke,
                      overflow: 'hidden',
                    }}
                    title={
                      tMeta.impassable
                        ? `${tMeta.name}（不可通行）`
                        : `${tMeta.name}（地形加權 +${tMeta.defVal} / 移動耗${tMeta.moveCost}）`
                    }
                    onClick={() => handleCellClick(r, c)}
                  >
                    {/* Original 1992 WS2.KCU Terrain Tile Layer */}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        backgroundImage: tileSheetUrl,
                        backgroundSize: '1000% 100%',
                        backgroundPosition: `${tilePosX} 0%`,
                        imageRendering: 'pixelated',
                        opacity: tMeta.impassable ? 0.65 : 0.92,
                        pointerEvents: 'none',
                      }}
                    />
                    {tMeta.impassable && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          backgroundImage:
                            'repeating-linear-gradient(45deg, rgba(0,0,0,0.35), rgba(0,0,0,0.35) 3px, rgba(255,255,255,0.06) 3px, rgba(255,255,255,0.06) 6px)',
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                    {unit ? (
                      <div
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          width: '94%',
                          height: '94%',
                          borderRadius: 4,
                          background: `${unitCo?.color ?? '#333'}dd`,
                          border: `1.5px solid ${unit.acted ? '#6b6153' : unitCo?.accent ?? '#d4af37'}`,
                          opacity: unit.acted ? 0.72 : 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          lineHeight: 1.0,
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <span
                            style={{
                              width: 10,
                              height: 7,
                              backgroundImage: 'url(./assets/battle_flags.png)',
                              backgroundSize: '900% 100%',
                              backgroundPosition: `${((Math.max(1, unitCountryId) - 1) / 8) * 100}% 0%`,
                              imageRendering: 'pixelated',
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 9, fontWeight: 700, color: '#fff', textShadow: '0 1px 2px #000' }}>
                            {unit.name.slice(0, 2)}
                          </span>
                        </div>
                        <span style={{ fontSize: 8, color: '#f6d56f', textShadow: '0 1px 1px #000' }}>
                          {unit.troops}
                        </span>
                      </div>
                    ) : (
                      <span
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          fontSize: 8,
                          color: tMeta.impassable ? 'rgba(242,163,153,0.65)' : 'rgba(255,248,225,0.55)',
                          textShadow: '0 1px 2px #000',
                        }}
                      >
                        {terr === 6 ? '城' : terr === 5 ? '×' : terr === 9 ? '×' : ''}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Terrain Legend with WS2.KCU swatches */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6, fontSize: 11 }}>
            {Object.entries(TERRAIN_META).map(([k, v]) => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--text-muted)' }}>
                <span
                  style={{
                    width: 14,
                    height: 10,
                    borderRadius: 2,
                    backgroundImage: tileSheetUrl,
                    backgroundSize: '1000% 100%',
                    backgroundPosition: `${(Number(k) / 9) * 100}% 0%`,
                    imageRendering: 'pixelated',
                    border: `1px solid ${v.stroke}`,
                  }}
                />
                {v.name}
              </span>
            ))}
          </div>
        </div>

        {/* Side Panel: Unit Inspector + Controls + Battle Log */}
        <div className="panel side-pane">
          <div className="scroll-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {battle.result !== 'ongoing' && (
              <div
                className="card"
                style={{
                  borderColor: 'var(--accent-gold)',
                  background: '#2c2116',
                  textAlign: 'center',
                }}
              >
                <strong style={{ fontSize: 16, color: 'var(--accent-gold)' }}>
                  {battle.result === 'atk_win' ? `${atkCountry.name} 攻克 ${targetName}！` : `${defCountry.name} 守住 ${targetName}！`}
                </strong>
                <div style={{ marginTop: 8 }}>
                  <button className="btn-gold" onClick={() => onFinishBattle(battle)}>
                    確認戰果並返回地圖
                  </button>
                </div>
              </div>
            )}

            {selectedUnit ? (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Portrait generalId={selectedUnit.generalId} width={48} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 15 }}>{selectedUnit.name}</strong>
                      <span
                        className="badge"
                        style={{
                          background: selectedUnit.side === playerSide ? '#23593d' : '#73251b',
                        }}
                      >
                        {selectedUnit.side === 'atk' ? '攻方' : '守方'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      兵力 <strong style={{ color: '#ece2ce' }}>{selectedUnit.troops * 100}</strong> ·
                      士氣 <strong style={{ color: '#f2c94c' }}>{selectedUnit.morale}</strong> ·
                      戰車 <strong style={{ color: '#ece2ce' }}>{selectedUnit.chariots}</strong> ·
                      移動力 <strong style={{ color: '#85c1e9' }}>{getUnitMaxMove(selectedUnit)}</strong>
                    </div>
                    {(() => {
                      const uTerr = TERRAIN_META[battle.map[selectedUnit.row][selectedUnit.col]] ?? TERRAIN_META[1];
                      const uFormId = selectedUnit.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
                      const uFormName = GAME_DATA.formations[uFormId]?.name ?? '魚鱗陣';
                      const uFormBase = FORMATION_POWER[uFormId] ?? 1;
                      const uFormLvl = state.generals[selectedUnit.generalId]?.formations[uFormId] ?? 0;
                      return (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                          所在地形：{uTerr.name}（地形加權 +{uTerr.defVal} / 移動耗{uTerr.moveCost}） ·
                          陣法：{uFormName}(基{uFormBase}+熟{uFormLvl})
                        </div>
                      );
                    })()}
                    {selectedUnit.side === playerSide && !selectedUnit.acted && !stratagemMode && (() => {
                      const targets = getAttackableTargets(battle, selectedUnit.uid);
                      if (targets.length === 0) return null;
                      const best = targets[0];
                      const adv = calcCombatAdvantage(state, battle, selectedUnit, best);
                      const clash = calcClashDamage(state, battle, selectedUnit, best);
                      return (
                        <div style={{ fontSize: 11, color: adv.advantage >= 0 ? '#82e0aa' : '#f2a399', marginTop: 2 }}>
                          對「{best.name}」戰力評比：我 {adv.atkScore} vs 敵 {adv.defScore}（{adv.advantage >= 0 ? `+${adv.advantage} 優勢` : `${adv.advantage} 劣勢`}）
                          · 預估交戰：損敵 {clash.dmgToDef * 100} 兵 ／ 自損 {clash.dmgToAtk * 100} 兵
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {selectedUnit.side === playerSide && isPlayerTurn && (
                  <>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {(Object.keys(STANCE_META) as TacticStance[]).map((st) => (
                        <button
                          key={st}
                          className="btn-sm"
                          onClick={() => onUpdateBattle(setUnitStance(battle, selectedUnit.uid, st))}
                          style={{
                            fontSize: 11,
                            borderColor: selectedUnit.stance === st ? 'var(--accent-gold)' : 'var(--border-bronze)',
                            background: selectedUnit.stance === st ? '#35291c' : 'var(--bg-card)',
                          }}
                          title={STANCE_META[st].desc}
                        >
                          {STANCE_META[st].label}
                        </button>
                      ))}
                    </div>

                    {!selectedUnit.acted ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn-sm"
                          onClick={() => setStratagemMode(stratagemMode === '威嚇' ? null : '威嚇')}
                          style={{ borderColor: stratagemMode === '威嚇' ? '#d96b59' : undefined }}
                        >
                          <Sparkles size={13} /> 威嚇
                        </button>
                        <button
                          className="btn-sm"
                          onClick={() => setStratagemMode(stratagemMode === '離間' ? null : '離間')}
                          style={{ borderColor: stratagemMode === '離間' ? '#d96b59' : undefined }}
                        >
                          <Swords size={13} /> 離間
                        </button>
                        <button
                          className="btn-sm"
                          onClick={() => setStratagemMode(stratagemMode === '謠言' ? null : '謠言')}
                          style={{ borderColor: stratagemMode === '謠言' ? '#d96b59' : undefined }}
                        >
                          謠言
                        </button>
                        <button
                          className="btn-sm"
                          onClick={() => {
                            setStratagemMode(null);
                            onUpdateBattle(waitBattleUnit(battle, selectedUnit.uid));
                          }}
                        >
                          <Shield size={13} /> 待機
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>本回合已行動完畢。</div>
                    )}

                    {stratagemMode && (
                      <div style={{ fontSize: 12, color: '#f2a399' }}>
                        已選擇計策「{stratagemMode}」，請點擊紅框敵軍施放！
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="card" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                點擊棋盤上的我軍將領，綠框為可移動範圍，紅框為可攻擊目標。
              </div>
            )}

            {/* Quick unit selector pills */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ fontSize: 13, color: 'var(--accent-gold)' }}>我軍各部</strong>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {battle.units
                  .filter((u) => u.side === playerSide && u.troops > 0)
                  .map((u) => (
                    <button
                      key={u.uid}
                      className="btn-sm"
                      onClick={() => {
                        setStratagemMode(null);
                        setSelectedUid(u.uid);
                      }}
                      style={{
                        borderColor: u.uid === selectedUid ? 'var(--accent-gold)' : undefined,
                        opacity: u.acted ? 0.6 : 1,
                      }}
                    >
                      {u.name} ({u.troops * 100})
                    </button>
                  ))}
              </div>
            </div>

            {/* Battle Log */}
            <div className="card" style={{ flex: 1 }}>
              <strong style={{ fontSize: 13, color: 'var(--accent-gold)' }}>戰場軍報</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6, fontSize: 12 }}>
                {battle.logs.map((line, i) => (
                  <div key={i} style={{ color: i === 0 ? '#f6e1a7' : 'var(--text-muted)' }}>
                    • {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1992 Two-Layer 5x5 Formation Clash Modal */}
      {pendingClash && (() => {
        const atkU = battle.units.find((u) => u.uid === pendingClash.atkUid);
        const defU = battle.units.find((u) => u.uid === pendingClash.defUid);
        if (!atkU || !defU) return null;
        return (
          <TacticalClashModal
            state={state}
            battle={battle}
            attacker={atkU}
            defender={defU}
            onDisableAnim={onToggleAnim}
            onResolve={() => {
              const next = attackBattleUnit(state, battle, pendingClash.atkUid, pendingClash.defUid);
              setPendingClash(null);
              onUpdateBattle(next);
            }}
          />
        );
      })()}
    </div>
  );
};
