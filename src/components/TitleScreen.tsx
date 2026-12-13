import React, { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, Music, Play, RotateCcw, Smartphone, Upload, VolumeX } from 'lucide-react';
import { COUNTRY_META_MAP, GAME_DATA, GENERAL_BASE_MAP } from '../engine/data';
import { getCurrentBgmMeta, setBgmEnabled, startBgm, subscribeBgm } from '../engine/sound';
import { importSaveJson, listSaveSlots, loadAutosave, loadFromSlot } from '../engine/storage';
import type { GameState } from '../engine/types';
import { Portrait } from './Portrait';
import { PWAInstallModal, usePWAInstall } from './PWAInstallBanner';

interface TitleScreenProps {
  onStartNew: (scenarioId: number, countryId: number) => void;
  onLoadGame: (state: GameState) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onStartNew, onLoadGame }) => {
  const [scenarioId, setScenarioId] = useState(0);
  const [countryId, setCountryId] = useState(3); // Default 齊國 (孫臏/田忌)
  const [showLoad, setShowLoad] = useState(false);
  const [showPwaGuide, setShowPwaGuide] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { canPrompt, isInstalled, triggerInstall } = usePWAInstall();
  const [bgmMeta, setBgmMeta] = useState(() => getCurrentBgmMeta());

  useEffect(() => subscribeBgm(() => setBgmMeta(getCurrentBgmMeta())), []);

  const autosave = loadAutosave();
  const slots = listSaveSlots();
  const scen = GAME_DATA.scenarios[scenarioId];

  const getCountryPreview = (cid: number) => {
    const owned = scen.cities.filter((c) => c.owner === cid);
    const gens = scen.generals.filter((g) => g.status <= 2 && owned.some((c) => c.id === g.cityId));
    const troops = gens.reduce((s, g) => s + g.troops, 0);
    const cState = scen.countries.find((c) => c.id === cid);
    return {
      cities: owned.length,
      generals: gens.length,
      troops: troops * 100,
      pmId: cState?.pmId ?? 0,
      genId: cState?.officials[0] ?? 0,
      alive: owned.length > 0,
    };
  };

  const selectedPreview = getCountryPreview(countryId);
  const selectedMeta = COUNTRY_META_MAP[countryId];

  const handleInstallClick = async () => {
    const res = await triggerInstall();
    if (res !== 'prompted') {
      setShowPwaGuide(true);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = importSaveJson(String(reader.result ?? ''));
      if (parsed) {
        onLoadGame(parsed);
      } else {
        alert('存檔格式不正確！');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="title-screen">
      <div className="title-container">
        {/* Header Calligraphy with 1992 VGA scene backdrop */}
        <div
          className="panel"
          style={{
            padding: '18px 16px',
            textAlign: 'center',
            backgroundImage:
              'linear-gradient(180deg, rgba(21,18,15,0.68) 0%, rgba(21,18,15,0.92) 100%), url(./assets/scene_1.png)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            borderColor: 'var(--border-gold)',
          }}
        >
          <img
            src="./assets/title.png"
            alt="戰國策"
            style={{ maxWidth: 300, width: '78%', height: 'auto', display: 'block', margin: '0 auto' }}
          />
          <div style={{ fontSize: 13, color: 'var(--accent-gold)', marginTop: 8, letterSpacing: 2 }}>
            富進軟體實驗室 (1992) · 現代觸控網頁重製版
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            {autosave && (
              <button className="btn-gold" onClick={() => onLoadGame(autosave)}>
                <RotateCcw size={16} />
                繼續進度（{COUNTRY_META_MAP[autosave.playerCountryId]?.name} · 西元前{autosave.yearBC}年{autosave.month}月）
              </button>
            )}
            <button onClick={() => setShowLoad((v) => !v)}>
              <FolderOpen size={16} /> {showLoad ? '隱藏存檔槽' : '讀取進度 / 匯入'}
            </button>
            <button
              onClick={() => {
                const next = !bgmMeta.enabled;
                setBgmEnabled(next);
                if (next) startBgm(13);
              }}
              title={bgmMeta.trackName}
            >
              {bgmMeta.enabled ? <Music size={16} color="#f2c94c" /> : <VolumeX size={16} />}
              {bgmMeta.enabled ? '原版配樂：開' : '原版配樂：關'}
            </button>
            {!isInstalled && (
              <button onClick={handleInstallClick}>
                <Smartphone size={16} /> {canPrompt ? '安裝為手機 App' : '手機安裝教學'}
              </button>
            )}
          </div>
        </div>

        {/* Save Slots Drawer */}
        {showLoad && (
          <div className="panel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ color: 'var(--accent-gold)' }}>本機進度槽（共 10 槽）</strong>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
                <button className="btn-sm" onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> 匯入 JSON 存檔
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
              {slots.map((s) => (
                <button
                  key={s.slot}
                  disabled={!s.occupied}
                  onClick={() => {
                    const st = loadFromSlot(s.slot);
                    if (st) onLoadGame(st);
                  }}
                  style={{ justifyContent: 'flex-start', textAlign: 'left', padding: 10, minHeight: 54 }}
                >
                  <div style={{ width: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <strong>槽位 {s.slot}</strong>
                      <span style={{ color: s.occupied ? 'var(--accent-gold)' : 'var(--text-muted)' }}>
                        {s.occupied ? `${s.countryName} (${s.cityCount}城)` : '空白'}
                      </span>
                    </div>
                    {s.occupied && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {s.scenarioName} · 西元前 {s.yearBC} 年 {s.month} 月
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 1: Scenario Picker */}
        <div className="panel" style={{ padding: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-gold)', marginBottom: 10 }}>
            一、選擇歷史劇本
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
            {GAME_DATA.scenarios.map((s) => {
              const active = s.id === scenarioId;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setScenarioId(s.id);
                    const p = s.cities.filter((c) => c.owner === countryId).length;
                    if (p === 0) setCountryId(1);
                  }}
                  style={{
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    padding: 12,
                    borderColor: active ? 'var(--accent-gold)' : 'var(--border-bronze)',
                    background: active ? 'linear-gradient(135deg, #2d2318, #211912)' : 'var(--bg-card)',
                  }}
                >
                  <strong style={{ fontSize: 15, color: active ? 'var(--accent-gold)' : '#ece2ce' }}>
                    {s.name}
                  </strong>
                  <span style={{ fontSize: 12, color: '#d4af37', opacity: 0.9 }}>{s.subtitle}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{s.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Country Picker */}
        <div className="panel" style={{ padding: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-gold)', marginBottom: 10 }}>
            二、選擇效力諸侯（九國爭雄）
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
            {GAME_DATA.countries.map((co) => {
              const p = getCountryPreview(co.id);
              const active = co.id === countryId;
              return (
                <button
                  key={co.id}
                  disabled={!p.alive}
                  onClick={() => setCountryId(co.id)}
                  style={{
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderColor: active ? co.accent : 'var(--border-bronze)',
                    background: active ? '#2b2219' : 'var(--bg-card)',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        background: co.color,
                        border: `1px solid ${co.accent}`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {co.short}
                    </span>
                    <strong style={{ fontSize: 14 }}>{co.name}</strong>
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {p.alive ? `${p.cities}城` : '已滅亡'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Country Detail */}
          <div
            className="card"
            style={{
              marginTop: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              borderColor: selectedMeta.accent,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <Portrait generalId={selectedPreview.pmId} width={48} />
                <Portrait generalId={selectedPreview.genId} width={48} />
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: selectedMeta.accent }}>
                  {selectedMeta.title}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                  城池 <strong style={{ color: '#ece2ce' }}>{selectedPreview.cities}</strong> 座 ·
                  武將 <strong style={{ color: '#ece2ce' }}>{selectedPreview.generals}</strong> 名 ·
                  總兵力 <strong style={{ color: '#ece2ce' }}>{selectedPreview.troops.toLocaleString()}</strong>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  宰相：{GENERAL_BASE_MAP[selectedPreview.pmId]?.name ?? '無'} · 大將軍：{GENERAL_BASE_MAP[selectedPreview.genId]?.name ?? '無'}
                </div>
              </div>
            </div>

            <button
              className="btn-primary"
              style={{ minWidth: 160, minHeight: 46, fontSize: 16 }}
              disabled={!selectedPreview.alive}
              onClick={() => onStartNew(scenarioId, countryId)}
            >
              <Play size={18} /> 登壇拜將・開始遊戲
            </button>
          </div>
        </div>

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          全部 333 名武將能力、頭像點陣、40 城鄰接地圖與 6 大秘技皆由原版 DOS 資料直接解析 · 支援離線遊玩
          {!isInstalled && (
            <>
              {' · '}
              <button
                className="btn-sm"
                style={{ padding: '2px 8px', fontSize: 12, minHeight: 24 }}
                onClick={() => setShowPwaGuide(true)}
              >
                <Download size={12} /> 離線安裝說明
              </button>
            </>
          )}
        </div>
      </div>

      {showPwaGuide && <PWAInstallModal onClose={() => setShowPwaGuide(false)} />}
    </div>
  );
};
