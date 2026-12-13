import React, { useEffect, useState } from 'react';
import { FastForward, Shield, Swords } from 'lucide-react';
import { calcClashDamage, calcCombatAdvantage } from '../engine/battle';
import { COUNTRY_META_MAP, FORMATION_POWER, GAME_DATA, TERRAIN_META } from '../engine/data';
import { playTone } from '../engine/sound';
import type { BattleState, BattleUnit, GameState } from '../engine/types';
import { Portrait } from './Portrait';

interface TacticalClashModalProps {
  state: GameState;
  battle: BattleState;
  attacker: BattleUnit;
  defender: BattleUnit;
  onResolve: () => void;
  onDisableAnim?: () => void;
}

type ClashPhase = 'deploy' | 'clash' | 'result';

export const TacticalClashModal: React.FC<TacticalClashModalProps> = ({
  state,
  battle,
  attacker,
  defender,
  onResolve,
  onDisableAnim,
}) => {
  const [phase, setPhase] = useState<ClashPhase>('deploy');

  const adv = calcCombatAdvantage(state, battle, attacker, defender);
  const clash = calcClashDamage(state, battle, attacker, defender);
  const wallDamage = clash.wallDmg;

  const isWinter = state.month === 12 || state.month <= 2;
  const tileUrl = isWinter ? 'url(./assets/battle_tiles_winter.png)' : 'url(./assets/battle_tiles.png)';

  const atkCountry =
    COUNTRY_META_MAP[attacker.side === 'atk' ? battle.attackerCountryId : battle.defenderCountryId];
  const defCountry =
    COUNTRY_META_MAP[defender.side === 'atk' ? battle.attackerCountryId : battle.defenderCountryId];
  const atkFormId = attacker.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const defFormId = defender.side === 'atk' ? battle.attackerFormationId : battle.defenderFormationId;
  const atkForm = GAME_DATA.formations[atkFormId] ?? GAME_DATA.formations[0];
  const defForm = GAME_DATA.formations[defFormId] ?? GAME_DATA.formations[0];

  const atkTerr = battle.map[attacker.row]?.[attacker.col] ?? 1;
  const defTerr = battle.map[defender.row]?.[defender.col] ?? 1;
  const atkTerrMeta = TERRAIN_META[atkTerr] ?? TERRAIN_META[1];
  const defTerrMeta = TERRAIN_META[defTerr] ?? TERRAIN_META[1];

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setPhase('clash');
      playTone('clash', state.settings.soundEnabled);
    }, 360);
    const t2 = window.setTimeout(() => {
      setPhase('result');
    }, 1100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [state.settings.soundEnabled]);

  const renderFormation5x5 = (
    unit: BattleUnit,
    formGrid: number[][],
    countryColor: string,
    countryAccent: string,
    isDef: boolean
  ) => {
    const hasChariots = unit.chariots > 0;
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 3,
          padding: 6,
          background: 'rgba(15, 12, 9, 0.88)',
          border: `1px solid ${phase === 'clash' ? '#f2c94c' : countryAccent}`,
          borderRadius: 6,
          transform:
            phase === 'clash'
              ? isDef
                ? 'translateX(-4px)'
                : 'translateX(4px)'
              : 'translateX(0)',
          transition: 'transform 0.25s ease, border-color 0.2s',
        }}
      >
        {formGrid.flatMap((row, r) =>
          row.map((val, c) => {
            const occupied = val > 0;
            const isFront = isDef ? c <= 1 : c >= 3;
            return (
              <div
                key={`${r}-${c}`}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 3,
                  background: occupied
                    ? phase === 'clash' && isFront
                      ? '#b83b2a'
                      : countryColor
                    : '#1c1712',
                  border: occupied ? `1px solid ${countryAccent}` : '1px solid #2b231a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 9,
                  fontWeight: 700,
                  color: '#fff',
                }}
              >
                {occupied ? (hasChariots && isFront ? '車' : val) : ''}
              </div>
            );
          })
        )}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onResolve}>
      <div
        className="modal-box"
        style={{ maxWidth: 620, borderColor: 'var(--accent-gold)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Retro 1992 Clash Artwork Banner */}
        <div
          style={{
            position: 'relative',
            height: 84,
            backgroundImage:
              'linear-gradient(180deg, rgba(16,12,9,0.35) 0%, rgba(16,12,9,0.92) 100%), url(./assets/battle_clash.png)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            imageRendering: 'pixelated',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderBottom: '1px solid var(--border-gold)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Swords size={18} color="#f2c94c" />
            <strong style={{ color: '#f5e4b8', fontSize: 16 }}>
              兩軍陣前對決（{attacker.name} × {defender.name}）
            </strong>
          </div>
          <span
            className="badge"
            style={{
              background: adv.advantage >= 0 ? '#23593d' : '#73251b',
              color: '#fff',
            }}
          >
            戰力 {adv.atkScore} vs {adv.defScore}（{adv.advantage >= 0 ? `+${adv.advantage}` : adv.advantage}）
          </span>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Generals & 5x5 Formation Clash Stage */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              gap: 10,
              alignItems: 'center',
            }}
          >
            {/* Attacker Side */}
            <div className="card" style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <div
                style={{
                  width: 96,
                  height: 21,
                  backgroundImage: 'url(./assets/clash_banners.png)',
                  backgroundSize: '200% 100%',
                  backgroundPosition: '0% 0%',
                  imageRendering: 'pixelated',
                  borderRadius: 2,
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                <Portrait generalId={attacker.generalId} width={44} />
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 14, color: atkCountry.accent }}>{attacker.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    兵 {(attacker.troops * 100).toLocaleString()} · 車 {attacker.chariots}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {atkForm.name}(+{FORMATION_POWER[atkFormId] ?? 1})
                  </div>
                </div>
              </div>
              {renderFormation5x5(attacker, atkForm.grid, atkCountry.color, atkCountry.accent, false)}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                <span
                  style={{
                    width: 24,
                    height: 16,
                    backgroundImage: tileUrl,
                    backgroundSize: '1000% 100%',
                    backgroundPosition: `${(atkTerr / 9) * 100}% 0%`,
                    imageRendering: 'pixelated',
                    borderRadius: 2,
                    border: '1px solid #444',
                  }}
                />
                <span>{atkTerrMeta.name} (+{atkTerrMeta.defVal})</span>
              </div>
            </div>

            {/* Center VS / Sparks */}
            <div style={{ textAlign: 'center', padding: '0 2px' }}>
              <div
                style={{
                  fontSize: phase === 'clash' ? 22 : 17,
                  fontWeight: 800,
                  color: phase === 'clash' ? '#ff6b52' : '#d4af37',
                  transition: 'all 0.2s',
                }}
              >
                {phase === 'deploy' ? '列陣' : phase === 'clash' ? '交鋒！' : '戰報'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>VS</div>
            </div>

            {/* Defender Side */}
            <div className="card" style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <div
                style={{
                  width: 96,
                  height: 21,
                  backgroundImage: 'url(./assets/clash_banners.png)',
                  backgroundSize: '200% 100%',
                  backgroundPosition: '100% 0%',
                  imageRendering: 'pixelated',
                  borderRadius: 2,
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                <Portrait generalId={defender.generalId} width={44} />
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 14, color: defCountry.accent }}>{defender.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    兵 {(defender.troops * 100).toLocaleString()} · 車 {defender.chariots}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {defForm.name}(+{FORMATION_POWER[defFormId] ?? 1})
                  </div>
                </div>
              </div>
              {renderFormation5x5(defender, defForm.grid, defCountry.color, defCountry.accent, true)}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                <span
                  style={{
                    width: 24,
                    height: 16,
                    backgroundImage: tileUrl,
                    backgroundSize: '1000% 100%',
                    backgroundPosition: `${(defTerr / 9) * 100}% 0%`,
                    imageRendering: 'pixelated',
                    borderRadius: 2,
                    border: '1px solid #444',
                  }}
                />
                <span>{defTerrMeta.name} (+{defTerrMeta.defVal})</span>
              </div>
            </div>
          </div>

          {/* Clash Outcome Summary Box */}
          <div
            className="card"
            style={{
              background: '#17120e',
              borderColor: phase === 'result' ? 'var(--accent-gold)' : 'var(--border-bronze)',
              display: 'flex',
              justifyContent: 'space-around',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              padding: '10px 12px',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>攻方戰損（{attacker.name}）</div>
              <strong style={{ fontSize: 15, color: '#f2a399' }}>
                −{clash.dmgToAtk * 100} 兵
                {clash.atkChariotLoss > 0 ? ` / −${clash.atkChariotLoss} 車` : ''}
              </strong>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>守方戰損（{defender.name}）</div>
              <strong style={{ fontSize: 15, color: '#82e0aa' }}>
                −{clash.dmgToDef * 100} 兵
                {clash.defChariotLoss > 0 ? ` / −${clash.defChariotLoss} 車` : ''}
              </strong>
            </div>
            {wallDamage > 0 && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>城牆破壞</div>
                <strong style={{ fontSize: 15, color: '#f2c94c', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Shield size={13} /> −{wallDamage}
                </strong>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {onDisableAnim ? (
              <button
                className="btn-sm"
                style={{ fontSize: 12, color: 'var(--text-muted)' }}
                onClick={() => {
                  onDisableAnim();
                  onResolve();
                }}
              >
                關閉接戰特寫並直接結算
              </button>
            ) : (
              <span />
            )}
            <button className="btn-gold" onClick={onResolve}>
              <FastForward size={15} /> {phase === 'result' ? '確認戰果' : '立即結算'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
