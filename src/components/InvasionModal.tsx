import React, { useState } from 'react';
import { Swords, X } from 'lucide-react';
import { CITY_STATIC_MAP, COUNTRY_META_MAP, GAME_DATA } from '../engine/data';
import { getCityGenerals } from '../engine/init';
import type { GameState } from '../engine/types';
import { Portrait } from './Portrait';

interface InvasionModalProps {
  state: GameState;
  fromCityId: number;
  targetCityId: number;
  onLaunch: (generalIds: number[], formationId: number) => void;
  onClose: () => void;
}

export const InvasionModal: React.FC<InvasionModalProps> = ({
  state,
  fromCityId,
  targetCityId,
  onLaunch,
  onClose,
}) => {
  const fromStat = CITY_STATIC_MAP[fromCityId];
  const targetStat = CITY_STATIC_MAP[targetCityId];
  const targetCity = state.cities[targetCityId];
  const defCountry = COUNTRY_META_MAP[targetCity.owner];

  const available = getCityGenerals(state, fromCityId).filter((g) => g.troops > 0);
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    available.filter((g) => !g.acted).slice(0, Math.min(3, available.length)).map((g) => g.id)
  );
  const [formationId, setFormationId] = useState<number>(0);

  const toggleGen = (gid: number) => {
    if (state.generals[gid]?.acted) return;
    setSelectedIds((prev) => {
      if (prev.includes(gid)) return prev.filter((x) => x !== gid);
      if (prev.length >= 5) return prev;
      return [...prev, gid];
    });
  };

  const leadGen = selectedIds.length > 0 ? state.generals[selectedIds[0]] : available[0];
  const selectedFormation = GAME_DATA.formations[formationId];
  const totalTroops = selectedIds.reduce((s, id) => s + (state.generals[id]?.troops ?? 0), 0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ color: 'var(--accent-gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Swords size={18} /> 軍事出兵：{fromStat.name} → {targetStat.name}（{defCountry.name}）
          </strong>
          <button className="btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            目標城防：<strong style={{ color: '#ece2ce' }}>{targetCity.wall}</strong> ·
            守將數：<strong style={{ color: '#ece2ce' }}>{getCityGenerals(state, targetCityId).length}</strong> ·
            出戰耗糧：<strong style={{ color: '#82e0aa' }}>20</strong>
          </div>

          {/* Step 1: Select Generals (up to 5) */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-gold)', marginBottom: 6 }}>
              1. 選取主將與副將（最多 5 軍，首選為主帥；合計 {totalTroops * 100} 兵）
            </div>
            {available.length === 0 ? (
              <div className="card" style={{ color: '#d96b59', fontSize: 13 }}>
                本城無帶兵武將可出征！請先召募新兵並分配兵權。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                {available.map((g) => {
                  const idx = selectedIds.indexOf(g.id);
                  const checked = idx !== -1;
                  const acted = !!g.acted;
                  return (
                    <button
                      key={g.id}
                      disabled={acted}
                      onClick={() => toggleGen(g.id)}
                      style={{
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        borderColor: checked ? 'var(--accent-gold)' : 'var(--border-bronze)',
                        background: checked ? '#2d2318' : 'var(--bg-card)',
                        opacity: acted ? 0.55 : 1,
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Portrait generalId={g.id} width={34} />
                        <span style={{ textAlign: 'left' }}>
                          <strong>{g.name}</strong>
                          {idx === 0 && (
                            <span className="badge" style={{ marginLeft: 6, background: '#8f2d20', color: '#fff' }}>
                              主帥
                            </span>
                          )}
                          {acted && (
                            <span className="badge" style={{ marginLeft: 6, background: '#3a3026', color: '#b3a48b' }}>
                              已行動
                            </span>
                          )}
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            勇{g.yong} 智{g.zhi} 嚴{g.yan} · 訓練{g.training}
                          </div>
                        </span>
                      </span>
                      <span style={{ fontSize: 13, color: '#f2c94c' }}>
                        {g.troops * 100} 兵 / {g.chariots} 車
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 2: Formation Selector with 5x5 grid */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-gold)', marginBottom: 6 }}>
              2. 決定陣法（依主帥 {leadGen?.name ?? ''} 熟練度加成）
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10, alignItems: 'center' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {GAME_DATA.formations.map((f, idx) => {
                  const lvl = leadGen?.formations[idx] ?? 0;
                  const active = formationId === idx;
                  return (
                    <button
                      key={f.id}
                      className="btn-sm"
                      onClick={() => setFormationId(idx)}
                      style={{
                        flexDirection: 'column',
                        gap: 2,
                        padding: '6px 4px',
                        borderColor: active ? 'var(--accent-gold)' : 'var(--border-bronze)',
                        background: active ? '#33271a' : 'var(--bg-card)',
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 700 }}>{f.name}</span>
                      <span style={{ fontSize: 11, color: lvl >= 3 ? '#f2c94c' : 'var(--text-muted)' }}>
                        Lv.{lvl}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 5x5 Formation Grid Preview */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: 2,
                  padding: 6,
                  background: '#14100d',
                  border: '1px solid var(--border-bronze)',
                  borderRadius: 6,
                }}
                title={`${selectedFormation.name} 五位配置`}
              >
                {selectedFormation.grid.flatMap((row, r) =>
                  row.map((val, c) => (
                    <div
                      key={`${r}-${c}`}
                      style={{
                        aspectRatio: '1 / 1',
                        borderRadius: 3,
                        background: val > 0 ? '#b83b2a' : '#211b15',
                        color: '#fff',
                        fontSize: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                      }}
                    >
                      {val > 0 ? val : ''}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
            <button onClick={onClose}>取消</button>
            <button
              className="btn-primary"
              disabled={selectedIds.length === 0}
              onClick={() => onLaunch(selectedIds, formationId)}
            >
              <Swords size={16} /> 全軍出陣
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
