import React, { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, FastForward, Music, ScrollText, SkipForward, Sparkles, VolumeX } from 'lucide-react';
import { COUNTRY_META_MAP } from '../engine/data';
import { getCountrySummary } from '../engine/init';
import { getCurrentBgmMeta, nextBgmTrack, subscribeBgm } from '../engine/sound';
import type { GameState } from '../engine/types';

interface TopBarProps {
  state: GameState;
  onEndTurn: () => void;
  onOpenLogs: () => void;
  onOpenCheats: () => void;
  onOpenSystem: () => void;
  onToggleBgm: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  onEndTurn,
  onOpenLogs,
  onOpenCheats,
  onOpenSystem,
  onToggleBgm,
}) => {
  const tapTimesRef = useRef<number[]>([]);
  const [bgmMeta, setBgmMeta] = useState(() => getCurrentBgmMeta());
  useEffect(() => subscribeBgm(() => setBgmMeta(getCurrentBgmMeta())), []);
  const bgmOn = state.settings.bgmEnabled !== false;
  const coMeta = COUNTRY_META_MAP[state.playerCountryId];
  const summary = getCountrySummary(state, state.playerCountryId);

  const handleEraTap = () => {
    const now = Date.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 5) {
      tapTimesRef.current = [];
      onOpenCheats();
    }
  };

  return (
    <header className="top-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 999,
            background: coMeta.color,
            border: `1px solid ${coMeta.accent}`,
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          {coMeta.name}
        </div>

        <button
          className="btn-sm"
          onClick={handleEraTap}
          title="連點 5 下可開啟鬼谷秘卷（秘技）"
          style={{ background: '#17120e', borderColor: '#3f3224' }}
        >
          <Calendar size={14} color="#d4af37" />
          <strong style={{ color: '#f3d988' }}>
            西元前 {state.yearBC} 年 {state.month} 月
          </strong>
        </button>

        <div style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
          <span>城 <strong style={{ color: '#ece2ce' }}>{summary.cityCount}</strong></span>
          <span>兵 <strong style={{ color: '#ece2ce' }}>{(summary.troops * 100).toLocaleString()}</strong></span>
          <span>金 <strong style={{ color: '#f2c94c' }}>{summary.gold}</strong></span>
          <span>糧 <strong style={{ color: '#82e0aa' }}>{summary.grain}</strong></span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          className="btn-sm"
          onClick={onToggleBgm}
          title={bgmOn ? `背景配樂：${bgmMeta.trackName}（點擊靜音）` : '開啟 1992 原版配樂'}
        >
          {bgmOn ? <Music size={14} color="#f2c94c" /> : <VolumeX size={14} />}
          <span className="hide-xs">{bgmOn ? '配樂' : '靜音'}</span>
        </button>
        {bgmOn && (
          <button
            className="btn-sm"
            onClick={() => nextBgmTrack()}
            title={`切換下一首（目前：${bgmMeta.trackName}）`}
            style={{ padding: '4px 6px' }}
          >
            <SkipForward size={13} />
          </button>
        )}
        <button className="btn-sm" onClick={onOpenCheats} title="鬼谷秘卷（6 大原版秘技）">
          <Sparkles size={14} color="#d4af37" />
          <span className="hide-xs">秘卷</span>
        </button>
        <button className="btn-sm" onClick={onOpenLogs} title="軍政日誌">
          <Bell size={14} />
          <span>日誌</span>
        </button>
        <button className="btn-sm" onClick={onOpenSystem} title="存取檔與系統">
          <ScrollText size={14} />
          <span>檔案</span>
        </button>
        <button
          className="btn-primary"
          style={{ minHeight: 38, padding: '6px 14px', fontSize: 14 }}
          onClick={onEndTurn}
          disabled={!!state.battle || state.winnerCountryId !== null}
        >
          <FastForward size={16} /> 結束本月
        </button>
      </div>
    </header>
  );
};
