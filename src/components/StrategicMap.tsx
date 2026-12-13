import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Crown, Eye, EyeOff, Map as MapIcon, Palette, ZoomIn, ZoomOut } from 'lucide-react';
import { CITY_STATIC_MAP, COUNTRY_META_MAP, GAME_DATA } from '../engine/data';
import { getCityGenerals } from '../engine/init';
import type { GameState } from '../engine/types';

interface StrategicMapProps {
  state: GameState;
  selectedCityId: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectCity: (cityId: number) => void;
}

const MAP_W = 465;
const MAP_H = 199;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export const StrategicMap: React.FC<StrategicMapProps> = ({
  state,
  selectedCityId,
  collapsed,
  onToggleCollapse,
  onSelectCity,
}) => {
  const [zoom, setZoom] = useState(1);
  const [classicPalette, setClassicPalette] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [assetsReady, setAssetsReady] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const maskDataRef = useRef<Uint8Array | null>(null);
  const baseImgRef = useRef<HTMLImageElement | null>(null);

  // Load map_base.png and map_mask.png once
  useEffect(() => {
    let alive = true;
    const baseImg = new Image();
    const maskImg = new Image();
    let loadedCount = 0;

    const onOneLoad = () => {
      loadedCount += 1;
      if (loadedCount < 2 || !alive) return;

      const off = document.createElement('canvas');
      off.width = MAP_W;
      off.height = MAP_H;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(maskImg, 0, 0);
      const imgData = ctx.getImageData(0, 0, MAP_W, MAP_H).data;
      const mask = new Uint8Array(MAP_W * MAP_H);
      for (let i = 0; i < MAP_W * MAP_H; i++) {
        mask[i] = imgData[i * 4];
      }
      maskDataRef.current = mask;
      baseImgRef.current = baseImg;
      setAssetsReady(true);
    };

    baseImg.onload = onOneLoad;
    maskImg.onload = onOneLoad;
    baseImg.src = './assets/map_base.png';
    maskImg.src = './assets/map_mask.png';

    return () => {
      alive = false;
    };
  }, []);

  const selectedStatic = CITY_STATIC_MAP[selectedCityId];
  const selectedNeighbors = useMemo(
    () => new Set(selectedStatic?.neighbors ?? []),
    [selectedStatic]
  );

  // Paint 40-province flood-fill canvas whenever ownership/selection/palette changes
  useEffect(() => {
    if (!assetsReady || !maskDataRef.current || !baseImgRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const mask = maskDataRef.current;
    const out = ctx.createImageData(MAP_W, MAP_H);
    const data = out.data;

    // Precompute RGB for each city 1..40
    const cityColors: Array<[number, number, number]> = new Array(41);
    for (let cid = 1; cid <= 40; cid++) {
      const owner = state.cities[cid]?.owner ?? 1;
      const meta = COUNTRY_META_MAP[owner] ?? COUNTRY_META_MAP[1];
      let rgb = hexToRgb(classicPalette ? meta.egaColor : meta.color);
      if (cid === selectedCityId) {
        rgb = mixRgb(rgb, [255, 240, 180], 0.42);
      } else if (selectedNeighbors.has(cid)) {
        rgb = mixRgb(rgb, [255, 255, 255], 0.14);
      }
      cityColors[cid] = rgb;
    }

    for (let i = 0; i < MAP_W * MAP_H; i++) {
      const cid = mask[i];
      const p = i * 4;
      if (cid > 0) {
        const [r, g, b] = cityColors[cid];
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      } else {
        data[p] = 16;
        data[p + 1] = 13;
        data[p + 2] = 10;
        data[p + 3] = 255;
      }
    }

    ctx.putImageData(out, 0, 0);
    ctx.drawImage(baseImgRef.current, 0, 0);
  }, [assetsReady, state.cities, selectedCityId, selectedNeighbors, classicPalette]);

  const capitals = useMemo(() => {
    const set = new Set<number>();
    for (const co of Object.values(state.countries)) {
      if (co.capitalId) set.add(co.capitalId);
    }
    return set;
  }, [state.countries]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const mask = maskDataRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * MAP_W);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * MAP_H);

    if (mask && x >= 0 && x < MAP_W && y >= 0 && y < MAP_H) {
      const hit = mask[y * MAP_W + x];
      if (hit >= 1 && hit <= 40) {
        onSelectCity(hit);
        return;
      }
    }
    // Fallback to nearest city seed if tapped right on a border line
    let bestId = 0;
    let bestDist = 18 * 18;
    for (const c of GAME_DATA.citiesStatic) {
      const dx = c.seedX - x;
      const dy = c.seedY - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist) {
        bestDist = d2;
        bestId = c.id;
      }
    }
    if (bestId) onSelectCity(bestId);
  };

  return (
    <div className="panel map-pane strategic-map-pane" style={{ background: '#14110e' }}>
      {/* Compact Map Toolbar / Collapse Header */}
      <div
        onClick={collapsed ? onToggleCollapse : undefined}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 4,
          padding: '4px 6px',
          background: '#17120e',
          borderBottom: collapsed ? 'none' : '1px solid var(--border-bronze)',
          flexWrap: 'wrap',
          flexShrink: 0,
          cursor: collapsed ? 'pointer' : undefined,
        }}
      >
        {collapsed ? (
          <>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--accent-gold)', fontWeight: 700, paddingLeft: 2 }}>
              <MapIcon size={13} color="#d4af37" />
              戰略地圖（前{state.yearBC}年{state.month}月 · {selectedStatic?.name ?? ''}）
            </span>
            <button
              className="btn-sm"
              style={{ minHeight: 28, padding: '2px 8px', background: '#211912' }}
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse();
              }}
              title="展開戰略地圖"
            >
              <ChevronDown size={13} />
              <span style={{ fontSize: 11 }}>展開地圖</span>
            </button>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 8px', background: '#211912' }}
                onClick={() => setClassicPalette((v) => !v)}
                title="切換現代古風色 / 1992 原版 EGA 色"
              >
                <Palette size={13} color="#d4af37" />
                <span style={{ fontSize: 11 }}>{classicPalette ? '1992原色' : '古風配色'}</span>
              </button>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 8px', background: '#211912' }}
                onClick={() => setShowLabels((v) => !v)}
                title="顯示/隱藏城名與兵力標籤"
              >
                {showLabels ? <Eye size={13} /> : <EyeOff size={13} />}
                <span style={{ fontSize: 11 }}>{showLabels ? '城名開' : '純原圖'}</span>
              </button>
            </div>

            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 7px', background: '#211912' }}
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              >
                <ZoomOut size={13} />
              </button>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 7px', background: '#211912' }}
                onClick={() => setZoom(1)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 7px', background: '#211912' }}
                onClick={() => setZoom((z) => Math.min(2.25, Number((z + 0.25).toFixed(2))))}
              >
                <ZoomIn size={13} />
              </button>
              <button
                className="btn-sm"
                style={{ minHeight: 28, padding: '2px 8px', background: '#211912' }}
                onClick={onToggleCollapse}
                title="收合戰略地圖"
              >
                <ChevronUp size={13} />
                <span style={{ fontSize: 11 }}>收合</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Scrollable/Zoomable 1992 Flood-Filled Map */}
      <div
        style={{
          display: collapsed ? 'none' : 'block',
          minHeight: 0,
          width: '100%',
          overflow: 'auto',
          background: '#100d0a',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: `${zoom * 100}%`,
            aspectRatio: `${MAP_W} / ${MAP_H}`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={MAP_W}
            height={MAP_H}
            onClick={handleCanvasClick}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
              imageRendering: 'pixelated',
              cursor: 'pointer',
            }}
          />

          {/* Synchronized Crisp Label & Road Overlay */}
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          >
            {/* Fill the original parchment scroll (top-left) with current date */}
            <text
              x="53"
              y="26"
              textAnchor="middle"
              fontSize="9"
              fontWeight="bold"
              fill="#3c1b0c"
            >
              {state.yearBC}
            </text>
            <text
              x="34"
              y="40"
              textAnchor="middle"
              fontSize="9"
              fontWeight="bold"
              fill="#3c1b0c"
            >
              {state.month}
            </text>

            {/* Adjacency lines from selected city */}
            {selectedStatic &&
              selectedStatic.neighbors.map((nid) => {
                const n = CITY_STATIC_MAP[nid];
                if (!n) return null;
                return (
                  <line
                    key={nid}
                    x1={selectedStatic.seedX}
                    y1={selectedStatic.seedY}
                    x2={n.seedX}
                    y2={n.seedY}
                    stroke="#f6d56f"
                    strokeWidth="1.1"
                    strokeDasharray="3 2"
                    strokeOpacity="0.85"
                  />
                );
              })}

            {/* Selected province pulse ring */}
            {selectedStatic && (
              <circle
                cx={selectedStatic.seedX}
                cy={selectedStatic.seedY}
                r="7.5"
                fill="none"
                stroke="#ffe58f"
                strokeWidth="1.6"
              />
            )}

            {/* City names, capital mark & troop count */}
            {showLabels &&
              GAME_DATA.citiesStatic.map((c) => {
                const isSelected = c.id === selectedCityId;
                const isCapital = capitals.has(c.id);
                const gens = getCityGenerals(state, c.id);
                const troops = gens.reduce((s, g) => s + g.troops, 0);
                return (
                  <g key={c.id} transform={`translate(${c.seedX}, ${c.seedY})`}>
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fontSize={isSelected ? '7.8' : '6.6'}
                      fontWeight="bold"
                      fill={isSelected ? '#ffe98a' : '#ffffff'}
                      style={{ paintOrder: 'stroke', stroke: '#0c0907', strokeWidth: 2.2 }}
                    >
                      {isCapital ? `★${c.name}` : c.name}
                    </text>
                    {troops > 0 && (
                      <text
                        x="0"
                        y="10"
                        textAnchor="middle"
                        fontSize="5.2"
                        fill="#f5d57a"
                        style={{ paintOrder: 'stroke', stroke: '#0c0907', strokeWidth: 1.6 }}
                      >
                        {troops}百
                      </text>
                    )}
                  </g>
                );
              })}
          </svg>
        </div>
      </div>

      {/* Country Legend Footer */}
      <div
        style={{
          display: collapsed ? 'none' : 'flex',
          gap: 8,
          flexWrap: 'wrap',
          padding: '5px 10px',
          borderTop: '1px solid var(--border-bronze)',
          background: '#17120e',
          fontSize: 11,
          flexShrink: 0,
        }}
      >
        {GAME_DATA.countries.map((co) => {
          const alive = Object.values(state.cities).some((c) => c.owner === co.id);
          const swatch = classicPalette ? co.egaColor : co.color;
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
                  background: swatch,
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
