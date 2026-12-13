import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Globe,
  Landmark,
  Search,
  Settings,
  Shield,
  Smartphone,
  Swords,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  CITY_STATIC_MAP,
  COUNTRY_META_MAP,
  GAME_DATA,
  OFFICIAL_TITLES,
} from '../engine/data';
import { performDiplomacy, type DiplomacyAction } from '../engine/diplomacy';
import {
  buyGrain,
  calculateDomesticForecast,
  moveCapital,
  sellGrain,
  setCityBudget,
  toggleAdminMode,
} from '../engine/domestic';
import {
  compareGeneralsByStats,
  getCityGenerals,
  getCountryCities,
  getCountryGenerals,
  getCountrySummary,
} from '../engine/init';
import {
  buildChariots,
  moveArmy,
  recruitTroops,
  repairWall,
  transferTroops,
} from '../engine/military';
import {
  appointGovernor,
  appointOfficial,
  appointPM,
  exileGeneral,
  handlePrisoner,
  recruitFreeGeneral,
} from '../engine/personnel';
import {
  deleteSlot,
  exportSaveJson,
  importSaveJson,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
} from '../engine/storage';
import type { GameState, GeneralState } from '../engine/types';
import { OfficerCard } from './OfficerCard';
import { Portrait } from './Portrait';
import { PWAInstallModal, usePWAInstall } from './PWAInstallBanner';

export type PanelTab = 'military' | 'domestic' | 'diplomacy' | 'intel' | 'personnel' | 'system';

interface CityPanelProps {
  state: GameState;
  selectedCityId: number;
  activeTab: PanelTab;
  onChangeTab: (tab: PanelTab) => void;
  onSelectCity: (cityId: number) => void;
  onStateChange: (nextState: GameState, toast?: string) => void;
  onOpenInvasion: (fromCityId: number, targetCityId: number) => void;
  onReturnTitle: () => void;
}

const DIPLO_OPTIONS: Array<{ id: DiplomacyAction; label: string; needsThird?: boolean }> = [
  { id: 'friendly_visit', label: '親善訪問 (30金)' },
  { id: 'pay_tribute', label: '繳納貢金 (40金)' },
  { id: 'intimidate', label: '國力威嚇 (降伏)' },
  { id: 'demand_tribute', label: '強行索貢 (附庸)' },
  { id: 'declare_war', label: '宣告戰爭' },
  { id: 'non_aggression', label: '不戰同盟 (40金)' },
  { id: 'break_alliance', label: '同盟破裂' },
  { id: 'sue_peace', label: '派使求和 (50金)' },
  { id: 'sow_discord', label: '國際離間 (40金)', needsThird: true },
  { id: 'war_alliance', label: '戰爭同盟 (聯軍)', needsThird: true },
];

const EventArt: React.FC<{ frame: number; width?: number; height?: number }> = ({
  frame,
  width = 92,
  height = 49,
}) => {
  const safe = Math.max(0, Math.min(22, frame));
  const col = safe % 4;
  const row = Math.floor(safe / 4);
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 4,
        border: '1px solid var(--border-gold)',
        backgroundImage: 'url(./assets/events_sheet.png)',
        backgroundSize: '400% 600%',
        backgroundPosition: `${(col / 3) * 100}% ${(row / 5) * 100}%`,
        imageRendering: 'pixelated',
        flexShrink: 0,
      }}
    />
  );
};

export const CityPanel: React.FC<CityPanelProps> = ({
  state,
  selectedCityId,
  activeTab,
  onChangeTab,
  onSelectCity,
  onStateChange,
  onOpenInvasion,
  onReturnTitle,
}) => {
  const city = state.cities[selectedCityId];
  const cityStat = CITY_STATIC_MAP[selectedCityId];
  const ownerMeta = COUNTRY_META_MAP[city.owner];
  const isMine = city.owner === state.playerCountryId;
  const cityGens = getCityGenerals(state, selectedCityId);
  const myGens = getCountryGenerals(state, state.playerCountryId);
  const myCities = getCountryCities(state, state.playerCountryId);
  const gov = state.generals[city.governorId];
  const freeGens = Object.values(state.generals)
    .filter((g) => g.cityId === selectedCityId && g.status === 3)
    .sort(compareGeneralsByStats);
  const prisoners = Object.values(state.generals)
    .filter((g) => g.cityId === selectedCityId && g.status === 6)
    .sort(compareGeneralsByStats);

  const [inspectGen, setInspectGen] = useState<GeneralState | null>(null);

  // Military state
  const [milGenId, setMilGenId] = useState<number>(cityGens[0]?.id ?? 0);
  const [milAmount, setMilAmount] = useState<number>(10);
  const [transToId, setTransToId] = useState<number>(cityGens[1]?.id ?? 0);
  const [moveDestId, setMoveDestId] = useState<number>(
    cityStat.neighbors.find((n) => state.cities[n]?.owner === state.playerCountryId) ?? 0
  );
  const [moveGold, setMoveGold] = useState<number>(0);
  const [moveGrain, setMoveGrain] = useState<number>(0);
  const [moveSelGens, setMoveSelGens] = useState<number[]>([]);

  // Domestic state (1992 single monthly budget)
  const [budgetValue, setBudgetValue] = useState<number>(
    city.budget ?? Math.max(10, Math.floor(city.gold / 8))
  );
  const [grainQty, setGrainQty] = useState<number>(20);
  React.useEffect(() => {
    setBudgetValue(city.budget ?? Math.max(10, Math.floor(city.gold / 8)));
    const cg = getCityGenerals(state, selectedCityId);
    setMilGenId(cg[0]?.id ?? 0);
    setTransToId(cg[1]?.id ?? cg[0]?.id ?? 0);
    setMoveDestId(
      CITY_STATIC_MAP[selectedCityId].neighbors.find((n) => state.cities[n]?.owner === state.playerCountryId) ?? 0
    );
    setMoveSelGens([]);
    setConfirmExecuteId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCityId]);

  // Diplomacy state
  const aliveOthers = useMemo(
    () =>
      GAME_DATA.countries.filter(
        (c) => c.id !== state.playerCountryId && getCountryCities(state, c.id).length > 0
      ),
    [state]
  );
  const [diploTarget, setDiploTarget] = useState<number>(aliveOthers[0]?.id ?? 1);
  const [diploThird, setDiploThird] = useState<number>(aliveOthers[1]?.id ?? aliveOthers[0]?.id ?? 1);
  const [diploAction, setDiploAction] = useState<DiplomacyAction>('friendly_visit');
  const [diploEnvoy, setDiploEnvoy] = useState<number>(myGens[0]?.id ?? 0);

  // Personnel state
  const [persTargetGen, setPersTargetGen] = useState<number>(myGens[0]?.id ?? 0);
  const [govPickId, setGovPickId] = useState<number>(city.governorId || cityGens[0]?.id || 0);
  const [recruiterId, setRecruiterId] = useState<number>(cityGens[0]?.id ?? 0);
  const [confirmExecuteId, setConfirmExecuteId] = useState<number | null>(null);
  const [officialSlot, setOfficialSlot] = useState<0 | 1 | 2 | 3>(0);

  // Intel state
  const [intelSub, setIntelSub] = useState<'power' | 'diplo' | 'encyclopedia'>('power');
  const [searchText, setSearchText] = useState('');

  // System state
  const [, setSlotTick] = useState(0);
  const [showPwaGuide, setShowPwaGuide] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const { canPrompt, isInstalled, triggerInstall } = usePWAInstall();

  const firstUnactedCityGen = cityGens.find((g) => !g.acted)?.id ?? cityGens[0]?.id ?? 0;
  const firstUnactedMyGen = myGens.find((g) => !g.acted)?.id ?? myGens[0]?.id ?? 0;
  const sortedEnvoys = myGens;
  const sortedRecruiters = myGens;

  const myCo = state.countries[state.playerCountryId];
  const capitalId = myCo?.capitalId ?? 0;
  const capitalName = CITY_STATIC_MAP[capitalId]?.name ?? '國都';
  const capitalGens = getCityGenerals(state, capitalId);

  const effectiveMilGen = cityGens.some((g) => g.id === milGenId) ? milGenId : firstUnactedCityGen;
  const effectiveEnvoy = myGens.some((g) => g.id === diploEnvoy) ? diploEnvoy : firstUnactedMyGen;
  const effectivePersGen = capitalGens.some((g) => g.id === persTargetGen)
    ? persTargetGen
    : (capitalGens[0]?.id ?? 0);
  const effectivePersGenObj = state.generals[effectivePersGen];
  const isPersGenPm = !!effectivePersGen && effectivePersGen === myCo?.pmId;
  const effectiveRecruiterId = myGens.some((g) => g.id === recruiterId)
    ? recruiterId
    : firstUnactedMyGen;
  const effectiveRecruiter = state.generals[effectiveRecruiterId];
  const effectiveMilGenObj = state.generals[effectiveMilGen];
  const effectiveEnvoyObj = state.generals[effectiveEnvoy];
  const effectiveGovPick = cityGens.some((g) => g.id === govPickId)
    ? govPickId
    : (city.governorId && cityGens.some((g) => g.id === city.governorId)
        ? city.governorId
        : (cityGens[0]?.id ?? 0));

  const previewState: GameState = useMemo(
    () => ({
      ...state,
      cities: {
        ...state.cities,
        [city.id]: { ...city, budget: budgetValue },
      },
    }),
    [state, city, budgetValue]
  );
  const forecast = useMemo(
    () => calculateDomesticForecast(previewState, city.id),
    [previewState, city.id]
  );

  const neighborEnemyCities = cityStat.neighbors
    .map((id) => state.cities[id])
    .filter((c) => c && c.owner !== state.playerCountryId);
  const neighborFriendlyCities = cityStat.neighbors
    .map((id) => state.cities[id])
    .filter((c) => c && c.owner === state.playerCountryId);
  const neighborFriendlyIds = new Set(neighborFriendlyCities.map((c) => c.id));
  const distantFriendlyCities = myCities.filter(
    (c) => c.id !== city.id && !neighborFriendlyIds.has(c.id)
  );
  const allMoveTargets = [...neighborFriendlyCities, ...distantFriendlyCities];
  const effectiveMoveDest = allMoveTargets.some((c) => c.id === moveDestId)
    ? moveDestId
    : (allMoveTargets[0]?.id ?? 0);
  const isMoveDestAdjacent = neighborFriendlyIds.has(effectiveMoveDest);

  const slots = listSaveSlots();

  const encyclopediaList = useMemo(() => {
    const q = searchText.trim();
    const all = Object.values(state.generals).slice().sort(compareGeneralsByStats);
    const filtered = q ? all.filter((g) => g.name.includes(q)) : all;
    return filtered.slice(0, 40);
  }, [state.generals, searchText]);

  const handleExport = () => {
    const blob = new Blob([exportSaveJson(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zhanguoce_BC${state.yearBC}_${state.month}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = importSaveJson(String(reader.result ?? ''));
      if (parsed) {
        onStateChange(parsed, '存檔匯入成功！');
      } else {
        onStateChange(state, '存檔格式無效。');
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const tabs: Array<{ id: PanelTab; label: string; icon: React.ReactNode }> = [
    { id: 'military', label: '軍事', icon: <Swords size={13} /> },
    { id: 'domestic', label: '內政', icon: <Landmark size={13} /> },
    { id: 'diplomacy', label: '外交', icon: <Globe size={13} /> },
    { id: 'intel', label: '情報', icon: <BarChart3 size={13} /> },
    { id: 'personnel', label: '人事', icon: <Users size={13} /> },
    { id: 'system', label: '系統', icon: <Settings size={13} /> },
  ];

  return (
    <div className="panel side-pane">
      {/* Selected City Header */}
      <div
        style={{
          padding: '10px 12px',
          borderBottom: '1px solid var(--border-bronze)',
          background: '#191410',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
        }}
      >
        <Portrait generalId={gov?.id ?? 0} width={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 16, color: '#f5e8cc' }}>{cityStat.name}</strong>
            <span className="badge" style={{ background: ownerMeta.color, borderColor: ownerMeta.accent }}>
              {ownerMeta.name}
            </span>
            {state.countries[city.owner]?.capitalId === city.id && (
              <span className="badge" style={{ background: '#4e3c18', color: '#f2c94c' }}>
                <Crown size={10} style={{ marginRight: 3 }} /> 國都
              </span>
            )}
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              城守：{gov ? gov.name : '虛位'}
            </span>
            {isMine && (
              <button
                className="btn-sm"
                style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                onClick={() => onChangeTab('personnel')}
              >
                更換城守
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--text-muted)', marginTop: 4, flexWrap: 'wrap' }}>
            <span>兵 <strong style={{ color: '#ece2ce' }}>{cityGens.reduce((s, g) => s + g.troops, 0) * 100}</strong></span>
            <span>金 <strong style={{ color: '#f2c94c' }}>{city.gold}</strong></span>
            <span>糧 <strong style={{ color: '#82e0aa' }}>{city.grain}</strong></span>
            <span>農 <strong style={{ color: '#ece2ce' }}>{city.agriculture}</strong></span>
            <span>商 <strong style={{ color: '#ece2ce' }}>{city.commerce}</strong></span>
            <span>城防 <strong style={{ color: '#ece2ce' }}>{city.wall}/{cityStat.maxWall}</strong></span>
          </div>

          {/* All-tab Quick City Switcher */}
          {myCities.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 6 }}>
              <button
                className="btn-sm"
                style={{ minHeight: 26, padding: '2px 6px' }}
                title="上一座我國城池"
                onClick={() => {
                  const idx = myCities.findIndex((c) => c.id === selectedCityId);
                  const prevIdx = idx <= 0 ? myCities.length - 1 : idx - 1;
                  onSelectCity(myCities[prevIdx].id);
                }}
              >
                <ChevronLeft size={14} />
              </button>
              <select
                className="form-select-input"
                style={{ padding: '3px 8px', fontSize: 12, height: 26 }}
                value={selectedCityId}
                onChange={(e) => onSelectCity(Number(e.target.value))}
                title="快速切換城池"
              >
                {!isMine && (
                  <option value={selectedCityId}>
                    【{ownerMeta.short}領地】{cityStat.name}
                  </option>
                )}
                {myCities.map((mc) => {
                  const tCount = getCityGenerals(state, mc.id).reduce((s, g) => s + g.troops, 0) * 100;
                  return (
                    <option key={mc.id} value={mc.id}>
                      切換我國城池：{CITY_STATIC_MAP[mc.id].name}（{tCount.toLocaleString()}兵）
                    </option>
                  );
                })}
              </select>
              <button
                className="btn-sm"
                style={{ minHeight: 26, padding: '2px 6px' }}
                title="下一座我國城池"
                onClick={() => {
                  const idx = myCities.findIndex((c) => c.id === selectedCityId);
                  const nextIdx = idx === -1 || idx >= myCities.length - 1 ? 0 : idx + 1;
                  onSelectCity(myCities[nextIdx].id);
                }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 6 Command Tabs */}
      <div className="tab-bar">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => onChangeTab(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="scroll-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {state.lastEventVisual && (
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: 8,
              borderColor: 'var(--accent-gold)',
              background: '#221a12',
            }}
          >
            {state.lastEventVisual.imageUrl ? (
              <img
                src={state.lastEventVisual.imageUrl}
                alt={state.lastEventVisual.title}
                style={{
                  width: 84,
                  height: 45,
                  objectFit: 'cover',
                  borderRadius: 4,
                  border: '1px solid var(--border-gold)',
                  imageRendering: 'pixelated',
                  flexShrink: 0,
                }}
              />
            ) : (
              <EventArt frame={state.lastEventVisual.frame} width={84} height={45} />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong style={{ fontSize: 13, color: '#f2c94c' }}>{state.lastEventVisual.title}</strong>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                {state.lastEventVisual.detail}
              </div>
            </div>
          </div>
        )}

        {/* City Detail Stats + Stationed Generals (on military/domestic) */}
        {(activeTab === 'military' || activeTab === 'domestic') && (
          <div className="stat-grid">
            <div className="stat-chip"><span>人民</span><strong>{city.population.toLocaleString()}</strong></div>
            <div className="stat-chip"><span>支持</span><strong>{city.support}%</strong></div>
            <div className="stat-chip"><span>防洪</span><strong>{city.floodControl}%</strong></div>
            <div className="stat-chip"><span>統治</span><strong>{city.adminMode === 0 ? '中央' : '自治'}</strong></div>
          </div>
        )}

        {/* MILITARY TAB */}
        {activeTab === 'military' && (
          <>
            <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: '#19140f' }}>
              <EventArt frame={11} width={76} height={40} />
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                <strong style={{ color: '#f2c94c' }}>點將調兵 · 繕甲治城</strong>
                <div>原版每位武將每月可執行 1 次主要行動（徵兵、造車、移防或出征）</div>
              </div>
            </div>
            {!isMine ? (
              <div className="card" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                此城為 {ownerMeta.name} 領土。若要出兵攻打，請先點擊相鄰的我國城池發動「軍事出兵」。
              </div>
            ) : (
              <>
                {/* Invasion targets */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>軍事出兵（相鄰敵城）</strong>
                  {neighborEnemyCities.length === 0 ? (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>周圍皆為我國領土，無相鄰敵城。</span>
                  ) : (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {neighborEnemyCities.map((nc) => (
                        <button
                          key={nc.id}
                          className="btn-primary btn-sm"
                          onClick={() => onOpenInvasion(city.id, nc.id)}
                        >
                          <Swords size={13} /> 攻打 {CITY_STATIC_MAP[nc.id].name}（{COUNTRY_META_MAP[nc.owner].short}）
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recruit / Chariots / Wall */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>徵兵・造車・修城</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 6 }}>
                    <select
                      className="form-select-input"
                      value={effectiveMilGen}
                      onChange={(e) => setMilGenId(Number(e.target.value))}
                    >
                      {cityGens.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}（{g.troops * 100}兵 / {g.chariots}車{g.acted ? ' · 已行動' : ''}）
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      className="form-select-input"
                      min={1}
                      max={100}
                      value={milAmount}
                      onChange={(e) => setMilAmount(Number(e.target.value))}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      className="btn-sm"
                      disabled={!effectiveMilGen || !!effectiveMilGenObj?.acted}
                      title={effectiveMilGenObj?.acted ? '該將領本月已行動完畢' : undefined}
                      onClick={() => {
                        const r = recruitTroops(state, city.id, effectiveMilGen, milAmount);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      召募新兵 ({milAmount * 100}人)
                    </button>
                    <button
                      className="btn-sm"
                      disabled={!effectiveMilGen || !!effectiveMilGenObj?.acted}
                      title={effectiveMilGenObj?.acted ? '該將領本月已行動完畢' : undefined}
                      onClick={() => {
                        const r = buildChariots(state, city.id, effectiveMilGen, milAmount);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      製造戰車 ({milAmount}乘)
                    </button>
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const r = repairWall(state, city.id, milAmount * 2);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      <Shield size={13} /> 修築城牆 ({milAmount * 2}金)
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    原版軍費：徵兵 1金/百兵 · 戰車 2金/乘 · 城防 2金/點
                  </div>
                </div>

                {/* Transfer troops */}
                {cityGens.length >= 2 && (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>兵權分配（同城調撥）</strong>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        由 {state.generals[effectiveMilGen]?.name} 撥給：
                      </span>
                      <select
                        className="form-select-input"
                        value={transToId}
                        onChange={(e) => setTransToId(Number(e.target.value))}
                      >
                        {cityGens
                          .filter((g) => g.id !== effectiveMilGen)
                          .map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}（{g.troops * 100}兵）
                            </option>
                          ))}
                      </select>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn-sm"
                        onClick={() => {
                          const r = transferTroops(state, city.id, effectiveMilGen, transToId, milAmount, 0);
                          onStateChange(r.state, r.message);
                        }}
                      >
                        調撥 {milAmount * 100} 兵
                      </button>
                      <button
                        className="btn-sm"
                        onClick={() => {
                          const r = transferTroops(state, city.id, effectiveMilGen, transToId, 0, milAmount);
                          onStateChange(r.state, r.message);
                        }}
                      >
                        調撥 {milAmount} 車
                      </button>
                    </div>
                  </div>
                )}

                {/* Move army / Transport supplies */}
                {allMoveTargets.length > 0 && (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>移動軍隊 / 輸送物資</strong>
                    <select
                      className="form-select-input"
                      value={effectiveMoveDest}
                      onChange={(e) => {
                        const dest = Number(e.target.value);
                        setMoveDestId(dest);
                        if (!neighborFriendlyIds.has(dest)) {
                          setMoveSelGens([]);
                        }
                      }}
                    >
                      {neighborFriendlyCities.map((nc) => (
                        <option key={nc.id} value={nc.id}>
                          目的地：{CITY_STATIC_MAP[nc.id].name}（相鄰 · 可移將運糧）
                        </option>
                      ))}
                      {distantFriendlyCities.map((dc) => (
                        <option key={dc.id} value={dc.id}>
                          目的地：{CITY_STATIC_MAP[dc.id].name}（遠距 · 僅運金糧）
                        </option>
                      ))}
                    </select>
                    {!isMoveDestAdjacent && (
                      <div style={{ fontSize: 11, color: '#f2c94c' }}>
                        遠距城池僅可輸送黃金與軍糧（武將限移防至相鄰城池）。
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {cityGens.map((g) => {
                        const checked = isMoveDestAdjacent && moveSelGens.includes(g.id);
                        const acted = !!g.acted;
                        const disabled = acted || !isMoveDestAdjacent;
                        return (
                          <button
                            key={g.id}
                            className="btn-sm"
                            disabled={disabled}
                            onClick={() =>
                              setMoveSelGens((p) => (p.includes(g.id) ? p.filter((x) => x !== g.id) : [...p, g.id]))
                            }
                            style={{
                              borderColor: checked ? 'var(--accent-gold)' : undefined,
                              background: checked ? '#342719' : undefined,
                              opacity: disabled ? 0.5 : 1,
                            }}
                          >
                            {g.name}({g.troops * 100}){acted ? '·已動' : ''}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <label style={{ fontSize: 12 }}>
                        運金
                        <input
                          type="number"
                          className="form-select-input"
                          min={0}
                          max={city.gold}
                          value={moveGold}
                          onChange={(e) => setMoveGold(Number(e.target.value))}
                        />
                      </label>
                      <label style={{ fontSize: 12 }}>
                        運糧
                        <input
                          type="number"
                          className="form-select-input"
                          min={0}
                          max={city.grain}
                          value={moveGrain}
                          onChange={(e) => setMoveGrain(Number(e.target.value))}
                        />
                      </label>
                    </div>
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const gens = isMoveDestAdjacent ? moveSelGens : [];
                        const r = moveArmy(state, city.id, effectiveMoveDest, gens, moveGold, moveGrain);
                        setMoveSelGens([]);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      {isMoveDestAdjacent ? '執行移防 / 輸送' : '執行遠距運金糧'}
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Stationed generals list */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>
                駐地武將（{cityGens.length} 人）
              </strong>
              {cityGens.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>空城無將領駐守。</span>
              ) : (
                cityGens.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setInspectGen(g)}
                    style={{ justifyContent: 'space-between', padding: '6px 8px' }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Portrait generalId={g.id} width={32} />
                      <span>
                        <strong>{g.name}</strong>
                        {g.acted && (
                          <span className="badge" style={{ marginLeft: 6, background: '#3a3026', color: '#b3a48b' }}>
                            已行動
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>
                          智{g.zhi} 勇{g.yong}
                        </span>
                      </span>
                    </span>
                    <span style={{ fontSize: 12, color: '#f2c94c' }}>
                      {g.troops * 100}兵 · 忠{g.loyalty}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}

        {/* DOMESTIC TAB (Authentic 1992 Budget + 施政報告書) */}
        {activeTab === 'domestic' && (
          <>
            <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: '#19140f' }}>
              <EventArt frame={13} width={76} height={40} />
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                <strong style={{ color: '#f2c94c' }}>休養生息 · 經國富民</strong>
                <div>依四大官「智＋權勢」分配月度內政預算</div>
              </div>
            </div>
            {!isMine ? (
              <div className="card" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                非我國領地，僅可檢視城池基本資料。
              </div>
            ) : (
              <>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>
                      內政預算（{city.adminMode === 0 ? '中央接管' : '地方自治'}）
                    </strong>
                    <span style={{ fontSize: 12, color: '#f2c94c' }}>
                      本月實際撥款：{forecast.effBudget} 金
                    </span>
                  </div>

                  {city.adminMode === 0 ? (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 48px', gap: 8, alignItems: 'center' }}>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(10, Math.min(120, city.gold))}
                          value={Math.min(budgetValue, Math.max(10, Math.min(120, city.gold)))}
                          onChange={(e) => setBudgetValue(Number(e.target.value))}
                        />
                        <strong style={{ textAlign: 'right', color: 'var(--accent-gold)' }}>{budgetValue}</strong>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[10, 20, 40, 60].map((v) => (
                          <button
                            key={v}
                            className="btn-sm"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                            onClick={() => setBudgetValue(Math.min(city.gold, v))}
                          >
                            {v}金
                          </button>
                        ))}
                        <button
                          className="btn-gold btn-sm"
                          style={{ marginLeft: 'auto' }}
                          onClick={() => {
                            const r = setCityBudget(state, city.id, budgetValue);
                            onStateChange(r.state, r.message);
                          }}
                        >
                          核定預算
                        </button>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      地方自治中：由城守「{forecast.govName}」（智 {forecast.govZhi}）每月自動提撥 智÷3 = {forecast.effBudget} 金治城，並自動平衡金糧與徵兵。
                    </div>
                  )}
                </div>

                {/* 施政報告書 */}
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>〈預期本月施政報告書〉</strong>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      宰相 {forecast.pmName}(智{forecast.pmZhi}) · 城守 {forecast.govName}(月忠{forecast.loyaltyDelta >= 0 ? `+${forecast.loyaltyDelta}` : forecast.loyaltyDelta})
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 6px', background: '#17120e', borderRadius: 4 }}>
                    <span>民心支持趨勢（城守仁/10 + 四部總和/4 − 7）</span>
                    <strong style={{ color: forecast.supportDelta > 0 ? '#82e0aa' : forecast.supportDelta < 0 ? '#f2a399' : '#b3a48b' }}>
                      {forecast.supportTrend}（{forecast.supportDelta >= 0 ? `+${forecast.supportDelta}` : forecast.supportDelta}）
                    </strong>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {forecast.ministries.map((m) => {
                      const trendColor =
                        m.delta > 5
                          ? '#f2c94c'
                          : m.delta > 0
                          ? '#82e0aa'
                          : m.delta === 0
                          ? '#b3a48b'
                          : '#f2a399';
                      return (
                        <div
                          key={m.slotIndex}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '64px 1fr 56px 70px',
                            gap: 6,
                            alignItems: 'center',
                            fontSize: 12,
                            padding: '5px 6px',
                            background: '#17120e',
                            borderRadius: 4,
                            border: '1px solid #352a1e',
                          }}
                        >
                          <strong style={{ color: '#ece2ce' }}>{m.areaLabel}</strong>
                          <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.officialTitle} {m.officialName} ({m.weightPct}%)
                          </span>
                          <span style={{ color: '#d4af37', textAlign: 'right' }}>{m.budgetShare}金</span>
                          <strong style={{ color: trendColor, textAlign: 'right' }}>
                            {m.trend}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    註：依 1992 原版規則，<strong>大將軍與其餘三部皆依「智＋權勢」分配預算並以「智＋信＋宰相智」計算增減</strong>；每月官職累積權勢（宰相+3/大官+2/城守+1，上限99）；每年 <strong>3 月</strong> 商業×3 徵金、<strong>9 月</strong> 農業×3 收糧。
                  </div>
                </div>

                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>糧食買賣與政令</strong>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="number"
                      className="form-select-input"
                      style={{ width: 90 }}
                      min={2}
                      max={500}
                      value={grainQty}
                      onChange={(e) => setGrainQty(Number(e.target.value))}
                    />
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const r = buyGrain(state, city.id, grainQty);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      買入米糧
                    </button>
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const r = sellGrain(state, city.id, grainQty);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      賣出米糧
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const r = toggleAdminMode(state, city.id);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      切換政令（目前：{city.adminMode === 0 ? '中央接管' : '地方自治'}）
                    </button>
                    <button
                      className="btn-sm"
                      onClick={() => {
                        const r = moveCapital(state, city.id);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      遷移首府至本城 (100金)
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* DIPLOMACY TAB */}
        {activeTab === 'diplomacy' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <EventArt frame={12} width={76} height={40} />
              <div>
                <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>列國縱橫外交</strong>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>派出在朝未行動將領出使諸侯</div>
              </div>
            </div>
            <label style={{ fontSize: 12 }}>
              對象國家
              <select
                className="form-select-input"
                value={diploTarget}
                onChange={(e) => setDiploTarget(Number(e.target.value))}
              >
                {aliveOthers.map((c) => {
                  const d = state.diplomacy[state.playerCountryId]?.[c.id];
                  const stLabel = d?.status === 1 ? '同盟' : d?.status === 2 ? '交戰' : '中立';
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name}（{stLabel} · 友好 {d?.relation ?? 50}）
                    </option>
                  );
                })}
              </select>
            </label>

            <label style={{ fontSize: 12 }}>
              外交指令
              <select
                className="form-select-input"
                value={diploAction}
                onChange={(e) => setDiploAction(e.target.value as DiplomacyAction)}
              >
                {DIPLO_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {DIPLO_OPTIONS.find((o) => o.id === diploAction)?.needsThird && (
              <label style={{ fontSize: 12 }}>
                第三國
                <select
                  className="form-select-input"
                  value={diploThird}
                  onChange={(e) => setDiploThird(Number(e.target.value))}
                >
                  {aliveOthers
                    .filter((c) => c.id !== diploTarget)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
            )}

            <label style={{ fontSize: 12 }}>
              指派使節（依 智／信 決定成功率）
              <select
                className="form-select-input"
                value={effectiveEnvoy}
                onChange={(e) => setDiploEnvoy(Number(e.target.value))}
              >
                {sortedEnvoys.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}（智{g.zhi} 信{g.xin}{g.acted ? ' · 已行動' : ''}）
                    </option>
                  ))}
              </select>
            </label>

            <button
              className="btn-gold"
              disabled={!effectiveEnvoy || !!effectiveEnvoyObj?.acted}
              onClick={() => {
                const r = performDiplomacy(state, diploAction, diploTarget, effectiveEnvoy, diploThird);
                onStateChange(r.state, r.message);
              }}
            >
              {effectiveEnvoyObj?.acted ? `${effectiveEnvoyObj.name} 本月已行動` : '派出使節'}
            </button>
          </div>
        )}

        {/* INTEL TAB */}
        {activeTab === 'intel' && (
          <>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className={`btn-sm ${intelSub === 'power' ? 'btn-gold' : ''}`} onClick={() => setIntelSub('power')}>
                國力軍力統計
              </button>
              <button className={`btn-sm ${intelSub === 'diplo' ? 'btn-gold' : ''}`} onClick={() => setIntelSub('diplo')}>
                九國邦交表
              </button>
              <button className={`btn-sm ${intelSub === 'encyclopedia' ? 'btn-gold' : ''}`} onClick={() => setIntelSub('encyclopedia')}>
                333 將圖鑑
              </button>
            </div>

            {intelSub === 'power' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {GAME_DATA.countries.map((co) => {
                  const sum = getCountrySummary(state, co.id);
                  const maxScore = 2500;
                  const pct = Math.min(100, Math.round((sum.powerScore / maxScore) * 100));
                  const suz = state.countries[co.id]?.suzerainId;
                  return (
                    <div key={co.id} className="card" style={{ opacity: sum.cityCount > 0 ? 1 : 0.45 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                        <strong style={{ color: co.accent }}>
                          {co.name}
                          {suz ? `（${COUNTRY_META_MAP[suz].short}附庸）` : ''}
                        </strong>
                        <span>
                          {sum.cityCount}城 · {sum.generalCount}將 · {(sum.troops * 100).toLocaleString()}兵
                        </span>
                      </div>
                      <div className="bar-track" style={{ marginTop: 6 }}>
                        <div className="bar-fill" style={{ width: `${pct}%`, background: co.accent }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {intelSub === 'diplo' && (
              <div className="card" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'center' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: 4, textAlign: 'left' }}>國家</th>
                      <th>對我狀態</th>
                      <th>友好度</th>
                      <th>國都</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aliveOthers.map((c) => {
                      const d = state.diplomacy[state.playerCountryId]?.[c.id];
                      const cap = state.countries[c.id]?.capitalId ?? 0;
                      const st = d?.status === 1 ? '同盟' : d?.status === 2 ? '交戰' : '中立';
                      const stColor = d?.status === 1 ? '#82e0aa' : d?.status === 2 ? '#f2a399' : '#b3a48b';
                      return (
                        <tr key={c.id} style={{ borderTop: '1px solid #352a1e' }}>
                          <td style={{ padding: 6, textAlign: 'left', color: c.accent, fontWeight: 700 }}>{c.name}</td>
                          <td style={{ color: stColor }}>{st}</td>
                          <td>{d?.relation ?? 50}</td>
                          <td>
                            {cap ? (
                              <button
                                className="btn-sm"
                                style={{ padding: '2px 6px', minHeight: 24, fontSize: 11 }}
                                onClick={() => onSelectCity(cap)}
                              >
                                {CITY_STATIC_MAP[cap].name}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {intelSub === 'encyclopedia' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Search size={16} color="#b3a48b" />
                  <input
                    className="form-select-input"
                    placeholder="搜尋武將姓名（如：孫臏、王詡、白起）..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                  />
                </div>
                {encyclopediaList.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setInspectGen(g)}
                    style={{ justifyContent: 'space-between', padding: '6px 8px' }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Portrait generalId={g.id} width={32} />
                      <span style={{ textAlign: 'left' }}>
                        <strong>{g.name}</strong>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>
                          {CITY_STATIC_MAP[g.cityId]?.name ?? ''}
                        </span>
                      </span>
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--accent-gold)' }}>
                      智{g.zhi} 信{g.xin} 仁{g.ren} 勇{g.yong} 嚴{g.yan}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* PERSONNEL TAB */}
        {activeTab === 'personnel' && (
          <>
            {/* Dedicated City Governor Assignment Card */}
            {isMine && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderColor: 'var(--border-gold)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>
                    委任 {cityStat.name} 城守 / 本城人事
                  </strong>
                  <span style={{ fontSize: 12, color: '#f2c94c' }}>
                    現任：{gov ? gov.name : '虛位'}
                  </span>
                </div>
                {city.id === capitalId && (myCo?.pmId ?? 0) > 0 && (
                  <div style={{ fontSize: 12, color: '#f2c94c', background: '#261e14', padding: '6px 8px', borderRadius: 4 }}>
                    國都城守依 1992 原版由宰相（{state.generals[myCo.pmId]?.name ?? ''}）自動兼任（欲更換國都城守請於下方更換宰相）。
                  </div>
                )}
                {cityGens.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    本城目前無在朝武將，請先從鄰城「移動軍隊」調派將領或登庸在野賢才。
                  </span>
                ) : (
                  <>
                    <select
                      className="form-select-input"
                      value={effectiveGovPick}
                      onChange={(e) => setGovPickId(Number(e.target.value))}
                    >
                      {cityGens.map((g) => {
                        const loyD = Math.floor(g.zhi / 10) - 4;
                        const tags = [
                          g.zhi >= 90 ? '豐倉' : '',
                          g.yong >= 90 ? '強軍' : '',
                          g.ren >= 90 ? '開發' : '',
                        ]
                          .filter(Boolean)
                          .join('/');
                        return (
                          <option key={g.id} value={g.id}>
                            {g.name}（智{g.zhi} 勇{g.yong} 仁{g.ren} · 月忠{loyD >= 0 ? `+${loyD}` : loyD}{tags ? ` · ${tags}` : ''}）
                          </option>
                        );
                      })}
                    </select>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {!(city.id === capitalId && (myCo?.pmId ?? 0) > 0) && (
                        <button
                          className="btn-gold btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => {
                            const r = appointGovernor(state, city.id, effectiveGovPick);
                            onStateChange(r.state, r.message);
                          }}
                        >
                          委任 {state.generals[effectiveGovPick]?.name ?? ''} 為 {cityStat.name} 城守
                        </button>
                      )}
                      <button
                        className="btn-sm"
                        disabled={!effectiveGovPick || effectiveGovPick === myCo?.pmId}
                        title={effectiveGovPick === myCo?.pmId ? '不可驅逐宰相' : undefined}
                        onClick={() => {
                          const r = exileGeneral(state, effectiveGovPick);
                          onStateChange(r.state, r.message);
                        }}
                      >
                        驅逐出境
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Central court */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>朝廷任免（宰相與四大官）</strong>
                {capitalId > 0 && selectedCityId !== capitalId && (
                  <button
                    className="btn-sm"
                    style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onSelectCity(capitalId)}
                  >
                    前往國都 {capitalName}
                  </button>
                )}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                原版規則：宰相與四大官皆須為「國都（{capitalName}）」駐將；宰相兼任國都城守且不兼四大官（外城將領須先移防回國都）。
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                宰相：<strong style={{ color: '#f2c94c' }}>{state.generals[myCo.pmId]?.name ?? '虛位'}</strong>
                {' · '}
                {OFFICIAL_TITLES.map((t, i) => `${t}：${state.generals[myCo.officials[i]]?.name ?? '無'}`).join(' · ')}
              </div>
              {capitalGens.length === 0 ? (
                <span style={{ fontSize: 12, color: '#f2a399' }}>
                  國都 {capitalName} 目前無在朝武將，請先從鄰城移防調回將領。
                </span>
              ) : (
                <>
                  <select
                    className="form-select-input"
                    value={effectivePersGen}
                    onChange={(e) => setPersTargetGen(Number(e.target.value))}
                  >
                    {capitalGens.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}（國都 · 智{g.zhi} 勇{g.yong} 仁{g.ren} 信{g.xin} 權{g.power ?? 0}{g.id === myCo.pmId ? ' · 現任宰相' : ''}）
                      </option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      className="btn-sm"
                      disabled={!effectivePersGen}
                      onClick={() => {
                        const r = appointPM(state, effectivePersGen);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      任命 {effectivePersGenObj?.name ?? ''} 為宰相
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <select
                      className="form-select-input"
                      value={officialSlot}
                      onChange={(e) => setOfficialSlot(Number(e.target.value) as 0 | 1 | 2 | 3)}
                    >
                      {OFFICIAL_TITLES.map((t, idx) => (
                        <option key={t} value={idx}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn-sm"
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={!effectivePersGen || isPersGenPm}
                      title={isPersGenPm ? '宰相不可兼任四大官' : undefined}
                      onClick={() => {
                        const r = appointOfficial(state, officialSlot, effectivePersGen);
                        onStateChange(r.state, r.message);
                      }}
                    >
                      {isPersGenPm ? '宰相不兼大官' : '委任大官'}
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Free generals in city */}
            {isMine && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <EventArt frame={9} width={76} height={40} />
                  <div>
                    <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>
                      {cityStat.name} 在野賢才（{freeGens.length} 人）
                    </strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      原版規則：使者「智」或「仁」須高於目標方可登庸（王詡須用秘技）
                    </div>
                  </div>
                </div>

                {freeGens.length > 0 && myGens.length > 0 && (
                  <label style={{ fontSize: 12 }}>
                    派遣禮聘使者（全國未行動將領皆可）
                    <select
                      className="form-select-input"
                      value={effectiveRecruiterId}
                      onChange={(e) => setRecruiterId(Number(e.target.value))}
                    >
                      {sortedRecruiters.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}（{CITY_STATIC_MAP[g.cityId]?.name ?? ''} 金{state.cities[g.cityId]?.gold ?? 0} · 智{g.zhi} 仁{g.ren}{g.acted ? ' · 已行動' : ''}）
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {freeGens.length === 0 ? (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>本城目無在野人士。</span>
                ) : (
                  freeGens.map((fg) => {
                    const isWangXu = fg.id === 92;
                    const canBeat =
                      !isWangXu &&
                      !!effectiveRecruiter &&
                      (effectiveRecruiter.zhi > fg.zhi || effectiveRecruiter.ren > fg.ren);
                    return (
                      <div key={fg.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Portrait generalId={fg.id} width={32} />
                          <span style={{ fontSize: 13 }}>
                            <strong>{fg.name}</strong>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>
                              智{fg.zhi} 信{fg.xin} 仁{fg.ren} 勇{fg.yong}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                marginLeft: 6,
                                color: isWangXu ? '#f2c94c' : canBeat ? '#82e0aa' : '#f2a399',
                              }}
                            >
                              {isWangXu ? '須秘技' : canBeat ? '可禮聘 ✓' : '智仁不足'}
                            </span>
                          </span>
                        </span>
                        <button
                          className="btn-gold btn-sm"
                          disabled={myGens.length === 0 || !effectiveRecruiter || !!effectiveRecruiter.acted}
                          onClick={() => {
                            const r = recruitFreeGeneral(state, city.id, fg.id, effectiveRecruiterId);
                            onStateChange(r.state, r.message);
                          }}
                        >
                          {effectiveRecruiter?.acted ? '使者已動' : '禮聘 (20金)'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Prisoners */}
            {isMine && prisoners.length > 0 && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  style={{
                    height: 52,
                    borderRadius: 5,
                    border: '1px solid var(--border-bronze)',
                    backgroundImage:
                      'linear-gradient(90deg, rgba(20,15,12,0.86) 0%, rgba(20,15,12,0.35) 100%), url(./assets/prisoner.png)',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center 25%',
                    imageRendering: 'pixelated',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 10px',
                  }}
                >
                  <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>
                    在押囚犯（{prisoners.length} 人）
                  </strong>
                </div>
                {prisoners.map((p) => {
                  const willEscape = !gov || gov.status > 2 || p.zhi + 10 > gov.zhi;
                  const confirming = confirmExecuteId === p.id;
                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        paddingBottom: 6,
                        borderBottom: '1px solid #352a1e',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Portrait generalId={p.id} width={32} />
                        <span>
                          <div>
                            <strong>{p.name}</strong>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>
                              智{p.zhi} 仁{p.ren} · 忠{p.loyalty}
                            </span>
                          </div>
                          {willEscape ? (
                            <div style={{ fontSize: 11, color: '#f2a399' }}>
                              ⚠ 換月將越獄（需智≥{p.zhi + 10}城守）
                            </div>
                          ) : (
                            <div style={{ fontSize: 11, color: '#82e0aa' }}>城守看押穩固</div>
                          )}
                        </span>
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className="btn-gold btn-sm"
                          onClick={() => {
                            setConfirmExecuteId(null);
                            const r = handlePrisoner(state, city.id, p.id, 'recruit');
                            onStateChange(r.state, r.message);
                          }}
                        >
                          招降
                        </button>
                        <button
                          className="btn-sm"
                          onClick={() => {
                            setConfirmExecuteId(null);
                            const r = handlePrisoner(state, city.id, p.id, 'release');
                            onStateChange(r.state, r.message);
                          }}
                        >
                          釋放
                        </button>
                        <button
                          className="btn-sm"
                          style={{
                            borderColor: confirming ? '#d96b59' : undefined,
                            background: confirming ? '#73251b' : undefined,
                            color: confirming ? '#fff' : '#f2a399',
                          }}
                          onClick={() => {
                            if (!confirming) {
                              setConfirmExecuteId(p.id);
                              return;
                            }
                            setConfirmExecuteId(null);
                            const r = handlePrisoner(state, city.id, p.id, 'execute');
                            onStateChange(r.state, r.message);
                          }}
                        >
                          {confirming ? '確認處斬' : '處斬'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          </>
        )}

        {/* SYSTEM TAB */}
        {activeTab === 'system' && (
          <>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>系統設定與備份</strong>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn-sm"
                  onClick={() =>
                    onStateChange({
                      ...state,
                      settings: { ...state.settings, soundEnabled: !state.settings.soundEnabled },
                    })
                  }
                >
                  音效：{state.settings.soundEnabled ? '開啟' : '關閉'}
                </button>
                <button
                  className="btn-sm"
                  onClick={() =>
                    onStateChange({
                      ...state,
                      settings: { ...state.settings, bgmEnabled: state.settings.bgmEnabled === false },
                    })
                  }
                >
                  配樂（OPL2）：{state.settings.bgmEnabled !== false ? '開啟' : '關閉'}
                </button>
                <button
                  className="btn-sm"
                  onClick={() =>
                    onStateChange({
                      ...state,
                      settings: { ...state.settings, animEnabled: !state.settings.animEnabled },
                    })
                  }
                >
                  接戰特寫（5×5）：{state.settings.animEnabled ? '開啟' : '關閉'}
                </button>
                <button className="btn-sm" onClick={handleExport}>
                  <Download size={14} /> 匯出 JSON 存檔
                </button>
                <input
                  ref={importRef}
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={handleImport}
                />
                <button className="btn-sm" onClick={() => importRef.current?.click()}>
                  <Upload size={14} /> 匯入 JSON
                </button>
                {!isInstalled && (
                  <button
                    className="btn-sm"
                    onClick={async () => {
                      const res = await triggerInstall();
                      if (res !== 'prompted') setShowPwaGuide(true);
                    }}
                  >
                    <Smartphone size={14} /> {canPrompt ? '安裝為手機 App' : 'PWA 安裝教學'}
                  </button>
                )}
                <button className="btn-primary btn-sm" onClick={onReturnTitle}>
                  返回主畫面
                </button>
              </div>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ color: 'var(--accent-gold)', fontSize: 14 }}>儲存與讀取進度（10 槽）</strong>
              {slots.map((s) => (
                <div
                  key={s.slot}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 8px',
                    background: '#17120e',
                    borderRadius: 5,
                    border: '1px solid #352a1e',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: 12 }}>
                    <strong>槽位 {s.slot}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      {s.occupied
                        ? `${s.countryName} (${s.cityCount}城) · 前${s.yearBC}年${s.month}月`
                        : '— 空白 —'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className="btn-gold btn-sm"
                      onClick={() => {
                        saveToSlot(s.slot, state);
                        setSlotTick((x) => x + 1);
                        onStateChange(state, `已儲存至槽位 ${s.slot}！`);
                      }}
                    >
                      存檔
                    </button>
                    {s.occupied && (
                      <>
                        <button
                          className="btn-sm"
                          onClick={() => {
                            const st = loadFromSlot(s.slot);
                            if (st) onStateChange(st, `已讀取槽位 ${s.slot}！`);
                          }}
                        >
                          讀取
                        </button>
                        <button
                          className="btn-sm"
                          onClick={() => {
                            deleteSlot(s.slot);
                            setSlotTick((x) => x + 1);
                          }}
                          title="刪除"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* General Inspector Modal */}
      {inspectGen && (
        <div className="modal-backdrop" onClick={() => setInspectGen(null)}>
          <div className="modal-box" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-body" style={{ padding: 12 }}>
              <OfficerCard general={inspectGen} onClose={() => setInspectGen(null)} />
            </div>
          </div>
        </div>
      )}

      {showPwaGuide && <PWAInstallModal onClose={() => setShowPwaGuide(false)} />}
    </div>
  );
};
