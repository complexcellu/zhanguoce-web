import React from 'react';
import { Sparkles, X } from 'lucide-react';
import { CITY_STATIC_MAP } from '../engine/data';
import { CHEAT_LIST } from '../engine/cheats';
import type { CheatId, GameState } from '../engine/types';

interface CheatsDrawerProps {
  state: GameState;
  selectedCityId: number;
  onExecute: (cheatId: CheatId) => void;
  onClose: () => void;
}

export const CheatsDrawer: React.FC<CheatsDrawerProps> = ({
  state,
  selectedCityId,
  onExecute,
  onClose,
}) => {
  const cityName = CITY_STATIC_MAP[selectedCityId]?.name ?? '未選取';
  const pmName = state.generals[state.countries[state.playerCountryId]?.pmId]?.name ?? '無';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ color: 'var(--accent-gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={18} /> 鬼谷秘卷（原版 6 大隱藏秘技）
          </strong>
          <button className="btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', background: '#17120e', padding: 10, borderRadius: 6 }}>
            當前選取城池：<strong style={{ color: '#ece2ce' }}>{cityName}</strong> · 現任宰相：
            <strong style={{ color: '#f2c94c' }}>{pmName}</strong>
            <div style={{ marginTop: 4 }}>
              桌機鍵盤可在主畫面直接依序輸入原版按鍵（如 F6→F7→F8→H），手機可直接點按下方秘卷發動；系統仍會嚴格檢查原版發動條件。
            </div>
          </div>

          {CHEAT_LIST.map((ch) => (
            <div
              key={ch.id}
              className="card"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
            >
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 15 }}>{ch.title}</strong>
                  <span className="badge" style={{ background: '#17120e', color: '#b3a48b' }}>
                    {ch.keys}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#82e0aa', marginTop: 4 }}>{ch.effectDesc}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>條件：{ch.requirementDesc}</div>
              </div>
              <button className="btn-gold btn-sm" onClick={() => onExecute(ch.id)}>
                發動秘技
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
