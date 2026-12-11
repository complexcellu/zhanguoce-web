import React, { useMemo, useState } from 'react';
import { Crown, ZoomIn, ZoomOut } from 'lucide-react';
import { CITY_STATIC_MAP, COUNTRY_META_MAP, GAME_DATA } from '../engine/data';
import { getCityGenerals } from '../engine/init';
import type { GameState } from '../engine/types';

interface StrategicMapProps {
  state: GameState;
  selectedCityId: number;
  onSelectCity: (cityId: number) => void;
}

export const StrategicMap: React.FC<StrategicMapProps> = ({
  state,
  selectedCityId,
  onSelectCity,
}) => {
  const [zoom, setZoom] = useState(1);

  // Build unique edges between cities
  const edges = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ from: number; to: number }> = [];
    for (const c of GAME_DATA.citiesStatic) {
      for (const n of c.neighbors) {
        const key = c.id < n ? `${c.id}-${n}` : `${n}-${c.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ from: c.id, to: n });
        }
      }
    }
    return list;
  }, []);

  const capitals = useMemo(() => {
    const set = new Set<number>();
    for (const co of Object.values(state.countries)) {
      if (co.capitalId) set.add(co.capitalId);
    }
    return set;
  }, [state.countries]);

  const selectedStatic = CITY_STATIC_MAP[selectedCityId];
  const selectedNeighbors = new Set(selectedStatic?.neighbors ?? []);

  return (
    <div className="panel map-pane" style={{ background: '#14110e' }}>
      {/* Floating Map Toolbar */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 8,
          right: 8,
          zIndex: 4,
          display: 'flex',
          justifyContent: 'space-between',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            background: 'rgba(21,18,15,0.85)',
            border: '1px solid var(--border-bronze)',
            borderRadius: 6,
            padding: '4px 10px',
            fontSize: 12,
            pointerEvents: 'auto',
          }}
        >
          戰國群雄輿圖 · 點擊城池檢視／下令
        </div>
        <div style={{ display: 'flex', gap: 4, pointerEvents: 'auto' }}>
          <button className="btn-sm" onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.2).toFixed(1))))}>
            <ZoomOut size={14} />
          </button>
          <button className="btn-sm" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button className="btn-sm" onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.2).toFixed(1))))}>
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable/Zoomable SVG Map */}
      <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg
          viewBox="0 25 430 215"
          style={{
            width: `${zoom * 100}%`,
            height: `${zoom * 100}%`,
            minWidth: 340,
            minHeight: 210,
            display: 'block',
          }}
        >
          <defs>
            <radialGradient id="inkMapBg" cx="50%" cy="50%" r="70%">
              <stop offset="0%" stopColor="#2a2219" />
              <stop offset="100%" stopColor="#14100d" />
            </radialGradient>
          </defs>
          <rect x="0" y="25" width="430" height="215" fill="url(#inkMapBg)" />

          {/* Stylized Yellow River & Yangtze River ink strokes */}
          <path
            d="M 105 70 Q 130 62 150 92 T 195 118 T 275 110 T 335 90"
            fill="none"
            stroke="#24435c"
            strokeWidth="3.2"
            strokeOpacity="0.6"
          />
          <path
            d="M 45 182 Q 110 202 185 182 T 290 172 T 375 162"
            fill="none"
            stroke="#24435c"
            strokeWidth="3.8"
            strokeOpacity="0.55"
          />

          {/* Adjacency Roads */}
          {edges.map((e) => {
            const a = CITY_STATIC_MAP[e.from];
            const b = CITY_STATIC_MAP[e.to];
            const highlight = e.from === selectedCityId || e.to === selectedCityId;
            return (
              <line
                key={`${e.from}-${e.to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={highlight ? '#d4af37' : '#574631'}
                strokeWidth={highlight ? 1.8 : 0.9}
                strokeDasharray={highlight ? undefined : '2.5 2'}
                strokeOpacity={highlight ? 0.95 : 0.65}
              />
            );
          })}

          {/* 40 Cities */}
          {GAME_DATA.citiesStatic.map((c) => {
            const cState = state.cities[c.id];
            const co = COUNTRY_META_MAP[cState?.owner ?? 1];
            const isSelected = c.id === selectedCityId;
            const isNeighbor = selectedNeighbors.has(c.id);
            const isCapital = capitals.has(c.id);
            const gens = getCityGenerals(state, c.id);
            const troops = gens.reduce((s, g) => s + g.troops, 0);
            const r = isCapital ? 7.5 : 5.8;

            return (
              <g
                key={c.id}
                transform={`translate(${c.x}, ${c.y})`}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectCity(c.id)}
              >
                {isSelected && (
                  <circle r={r + 4.5} fill="none" stroke="#f6d56f" strokeWidth="1.4" strokeDasharray="3 1.5" />
                )}
                {isNeighbor && !isSelected && (
                  <circle r={r + 2.5} fill="none" stroke={cState.owner === state.playerCountryId ? '#4e9a6f' : '#d9534f'} strokeWidth="0.9" />
                )}
                <circle
                  r={r}
                  fill={co.color}
                  stroke={isSelected ? '#fff3cc' : co.accent}
                  strokeWidth={isSelected ? 1.8 : 1.1}
                />
                {isCapital && (
                  <text
                    x="0"
                    y="2.5"
                    textAnchor="middle"
                    fontSize="7"
                    fill="#f8e49c"
                    fontWeight="bold"
                  >
                    王
                  </text>
                )}
                <text
                  x="0"
                  y={r + 8.5}
                  textAnchor="middle"
                  fontSize="7.4"
                  fill={isSelected ? '#ffe58f' : '#e6dac3'}
                  fontWeight={isSelected ? 'bold' : 'normal'}
                  style={{ paintOrder: 'stroke', stroke: '#120e0b', strokeWidth: 2 }}
                >
                  {c.name}
                </text>
                {troops > 0 && (
                  <text
                    x="0"
                    y={-r - 2.5}
                    textAnchor="middle"
                    fontSize="5.6"
                    fill={co.accent}
                    style={{ paintOrder: 'stroke', stroke: '#120e0b', strokeWidth: 1.5 }}
                  >
                    {troops}百
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Country Legend Footer */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          padding: '5px 10px',
          borderTop: '1px solid var(--border-bronze)',
          background: '#17120e',
          fontSize: 11,
        }}
      >
        {GAME_DATA.countries.map((co) => {
          const alive = Object.values(state.cities).some((c) => c.owner === co.id);
          return (
            <span
              key={co.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                opacity: alive ? 1 : 0.38,
                color: co.id === state.playerCountryId ? co.accent : 'var(--text-muted)',
                fontWeight: co.id === state.playerCountryId ? 700 : 400,
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: co.color,
                  border: `1px solid ${co.accent}`,
                }}
              />
              {co.short}
              {co.id === state.playerCountryId && <Crown size={10} />}
            </span>
          );
        })}
      </div>
    </div>
  );
};
