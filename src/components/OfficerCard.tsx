import React from 'react';
import { CITY_STATIC_MAP, GAME_DATA, STATUS_LABELS } from '../engine/data';
import type { GeneralState } from '../engine/types';
import { Portrait } from './Portrait';

interface OfficerCardProps {
  general: GeneralState;
  compact?: boolean;
  onClose?: () => void;
}

const STAT_ITEMS: Array<{ key: keyof Pick<GeneralState, 'zhi' | 'xin' | 'ren' | 'yong' | 'yan'>; label: string; color: string }> = [
  { key: 'zhi', label: '智', color: '#4a8db7' },
  { key: 'xin', label: '信', color: '#8e6ab8' },
  { key: 'ren', label: '仁', color: '#4e9a6f' },
  { key: 'yong', label: '勇', color: '#b83b2a' },
  { key: 'yan', label: '嚴', color: '#d4af37' },
];

export const OfficerCard: React.FC<OfficerCardProps> = ({ general, compact = false, onClose }) => {
  const sum = general.zhi + general.xin + general.ren + general.yong + general.yan;
  const cityName = CITY_STATIC_MAP[general.cityId]?.name ?? '未知';

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Portrait generalId={general.id} width={compact ? 48 : 68} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: compact ? 15 : 18, color: '#f5e8cc' }}>{general.name}</strong>
            <span className="badge" style={{ background: '#362a1d', color: '#d4af37' }}>
              {STATUS_LABELS[general.status] ?? '武將'}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              駐地：{cityName} · 總和 {sum}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
            <span>兵力 <strong style={{ color: '#ece2ce' }}>{general.troops * 100}</strong></span>
            <span>戰車 <strong style={{ color: '#ece2ce' }}>{general.chariots}</strong></span>
            <span>武裝 <strong style={{ color: '#ece2ce' }}>{general.weaponRate}%</strong></span>
            <span>訓練 <strong style={{ color: '#ece2ce' }}>{general.training}</strong></span>
            <span>忠誠 <strong style={{ color: '#ece2ce' }}>{general.loyalty}</strong></span>
          </div>
          {!compact && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              登場：西元前 {general.appearYearBC} 年 · 壽數：{general.lifespan >= 120 ? '隱世仙壽' : `${general.lifespan} 年`}
            </div>
          )}
        </div>
        {onClose && (
          <button className="btn-sm" onClick={onClose}>
            關閉
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
        {STAT_ITEMS.map((st) => {
          const val = general[st.key];
          return (
            <div key={st.key} style={{ background: '#17120e', padding: '5px 6px', borderRadius: 5, border: '1px solid #352a1e' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                <span style={{ color: 'var(--text-muted)' }}>{st.label}</span>
                <strong style={{ color: val >= 90 ? '#f6d56f' : '#ece2ce' }}>{val}</strong>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${val}%`, background: st.color }} />
              </div>
            </div>
          );
        })}
      </div>

      {!compact && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
          {GAME_DATA.formations.map((f, idx) => {
            const lvl = general.formations[idx] ?? 0;
            return (
              <div
                key={f.id}
                style={{
                  fontSize: 12,
                  padding: '4px 6px',
                  borderRadius: 4,
                  background: lvl > 0 ? '#272017' : '#16120e',
                  border: `1px solid ${lvl >= 4 ? '#9a7b38' : '#33281d'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ color: lvl > 0 ? '#ece2ce' : '#6c5f4e' }}>{f.name}</span>
                <strong style={{ color: lvl >= 4 ? '#f2c94c' : lvl > 0 ? '#9cc69b' : '#584d40' }}>
                  Lv.{lvl}
                </strong>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
