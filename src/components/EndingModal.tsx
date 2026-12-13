import React from 'react';
import { Award, RotateCcw } from 'lucide-react';
import { COUNTRY_META_MAP } from '../engine/data';

interface EndingModalProps {
  winnerCountryId: number;
  isPlayerWinner: boolean;
  yearBC: number;
  month: number;
  onReturnTitle: () => void;
}

export const EndingModal: React.FC<EndingModalProps> = ({
  winnerCountryId,
  isPlayerWinner,
  yearBC,
  month,
  onReturnTitle,
}) => {
  const co = COUNTRY_META_MAP[winnerCountryId];

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 540, textAlign: 'center' }}>
        <div className="modal-header" style={{ justifyContent: 'center', borderBottomColor: 'var(--accent-gold)' }}>
          <strong style={{ color: 'var(--accent-gold)', fontSize: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Award size={22} /> {isPlayerWinner ? '海內一統 · 天下歸心' : `${co.name} 統一天下`}
          </strong>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <img
            src={`./assets/ending_${winnerCountryId}.png`}
            alt={`${co.name} 天下統一`}
            style={{
              width: '100%',
              maxHeight: 170,
              objectFit: 'contain',
              background: '#0e0b09',
              borderRadius: 6,
              border: '1px solid var(--border-bronze)',
              imageRendering: 'pixelated',
            }}
          />
          <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            西元前 {yearBC} 年 {month} 月 · {co.title} 兼併六合，成就千秋帝業！
          </div>

          <div
            className="card"
            style={{
              background: 'radial-gradient(circle at top, #2c2217 0%, #17120e 100%)',
              borderColor: 'var(--border-gold)',
              padding: '16px 12px',
            }}
          >
            {co.poem.map((line, i) => (
              <div
                key={i}
                style={{
                  fontSize: 17,
                  letterSpacing: 3,
                  color: '#f5e4b8',
                  margin: '5px 0',
                  fontWeight: 600,
                }}
              >
                {line}
              </div>
            ))}
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>
            <div>富進軟體‧戰國策（1992）原著製作群</div>
            <div>專案監督‧劉柏園 ｜ 美術監督‧張功明 ｜ 企劃監督‧林輝源</div>
            <div>技術監督‧郭堅 ｜ 時代考證‧許瓊文 ｜ 音樂編曲‧林宏錫</div>
            <div style={{ color: '#d4af37', marginTop: 4 }}>— 全 劇 完 —（劉柏園萬歲!! 富進軟體實驗室萬歲!!）</div>
          </div>

          <button className="btn-gold" onClick={onReturnTitle}>
            <RotateCcw size={16} /> 返回主畫面
          </button>
        </div>
      </div>
    </div>
  );
};
