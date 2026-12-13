import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { BattleView } from './components/BattleView';
import { CheatsDrawer } from './components/CheatsDrawer';
import { CityPanel, type PanelTab } from './components/CityPanel';
import { EndingModal } from './components/EndingModal';
import { InvasionModal } from './components/InvasionModal';
import { StrategicMap } from './components/StrategicMap';
import { TitleScreen } from './components/TitleScreen';
import { TopBar } from './components/TopBar';
import { runAICountriesTurn } from './engine/ai';
import { applyBattleOutcomeToGameState } from './engine/battle';
import { executeCheat } from './engine/cheats';
import { processMonthTurn } from './engine/domestic';
import { checkVictory, createNewGame, getCountryCities } from './engine/init';
import { launchInvasion } from './engine/military';
import { playTone, setBgmEnabled, startBgm } from './engine/sound';
import { saveAutosave } from './engine/storage';
import type { BattleState, CheatId, GameState } from './engine/types';

const CHEAT_KEY_SEQUENCES: Array<{ seq: string[]; id: CheatId }> = [
  { seq: ['F1', 'F2', 'F3', 'A'], id: 'fast_unify' },
  { seq: ['F2', 'F3', 'F4', 'S'], id: 'rich_granary' },
  { seq: ['F3', 'F4', 'F5', 'D'], id: 'strong_army' },
  { seq: ['F4', 'F5', 'F6', 'F'], id: 'develop_city' },
  { seq: ['F5', 'F6', 'F7', 'G'], id: 'overlord' },
  { seq: ['F6', 'F7', 'F8', 'H'], id: 'summon_guiguzi' },
];

export const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<PanelTab>('domestic');
  const [mapCollapsed, setMapCollapsed] = useState(false);
  const [invasionTarget, setInvasionTarget] = useState<{ from: number; to: number } | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [showCheats, setShowCheats] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const keyBufRef = useRef<string[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  };

  const commitState = (next: GameState, toastMsg?: string) => {
    const checked = checkVictory(next);
    setGameState(checked);
    saveAutosave(checked);
    if (toastMsg) showToastMsg(toastMsg);
  };

  const handleStartNew = (scenarioId: number, countryId: number) => {
    const st = createNewGame(scenarioId, countryId);
    const cap = st.countries[countryId]?.capitalId || getCountryCities(st, countryId)[0]?.id || 1;
    setSelectedCityId(cap);
    setActiveTab('domestic');
    setGameState(st);
    saveAutosave(st);
    playTone('chime', st.settings.soundEnabled);
  };

  const handleLoadGame = (st: GameState) => {
    const cap = st.countries[st.playerCountryId]?.capitalId || getCountryCities(st, st.playerCountryId)[0]?.id || 1;
    setSelectedCityId(cap);
    setActiveTab('domestic');
    setGameState(st);
    saveAutosave(st);
    showToastMsg('進度載入完成！');
  };

  const handleEndTurn = () => {
    if (!gameState || gameState.battle || gameState.winnerCountryId !== null) return;
    playTone('click', gameState.settings.soundEnabled);
    let next = processMonthTurn(gameState);
    next = runAICountriesTurn(next);
    if (next.battle) {
      playTone('drum', next.settings.soundEnabled);
      commitState(next, '敵軍來襲，進入戰場防禦！');
    } else {
      commitState(next, `進入西元前 ${next.yearBC} 年 ${next.month} 月`);
    }
  };

  const handleRunCheat = (cheatId: CheatId) => {
    if (!gameState) return;
    const res = executeCheat(gameState, cheatId, selectedCityId);
    if (res.ok) {
      playTone('cheat', res.state.settings.soundEnabled);
      commitState(res.state, res.message);
      setShowCheats(false);
    } else {
      showToastMsg(res.message);
    }
  };

  // Screen-based authentic 1992 AdLib BGM switcher
  useEffect(() => {
    if (!gameState) {
      startBgm(13); // WSM14.CMF Title Theme
      return;
    }
    const bgmOn = gameState.settings.bgmEnabled !== false;
    setBgmEnabled(bgmOn);
    if (!bgmOn) return;

    if (gameState.winnerCountryId !== null) {
      startBgm(14); // WSM15.CMF Ending
    } else if (gameState.battle) {
      startBgm(11); // WSM12.CMF Battle
    } else {
      startBgm((gameState.playerCountryId - 1) % 9); // WSM01..WSM09
    }
  }, [
    gameState?.playerCountryId,
    !!gameState?.battle,
    gameState?.winnerCountryId,
    gameState?.settings.bgmEnabled,
    !gameState,
  ]);

  const toggleBgmSetting = () => {
    if (!gameState) return;
    const nextBgm = gameState.settings.bgmEnabled === false;
    setBgmEnabled(nextBgm);
    commitState({
      ...gameState,
      settings: { ...gameState.settings, bgmEnabled: nextBgm },
    });
  };

  const toggleAnimSetting = () => {
    if (!gameState) return;
    commitState({
      ...gameState,
      settings: { ...gameState.settings, animEnabled: !gameState.settings.animEnabled },
    });
  };

  // Classic desktop keyboard cheat listener (F1-F2-F3-A, etc.)
  useEffect(() => {
    if (!gameState || gameState.battle) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const key = e.key.length === 1 ? e.key.toUpperCase() : e.key.toUpperCase();
      if (!/^F[1-8]$/.test(key) && !/^[ASDFGH]$/.test(key)) return;
      if (/^F[1-8]$/.test(key)) e.preventDefault();

      const buf = [...keyBufRef.current, key].slice(-4);
      keyBufRef.current = buf;
      for (const item of CHEAT_KEY_SEQUENCES) {
        if (buf.length === 4 && item.seq.every((k, i) => buf[i] === k)) {
          keyBufRef.current = [];
          const res = executeCheat(gameState, item.id, selectedCityId);
          if (res.ok) {
            playTone('cheat', res.state.settings.soundEnabled);
            commitState(res.state, res.message);
          } else {
            showToastMsg(res.message);
          }
          break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, selectedCityId]);

  if (!gameState) {
    return <TitleScreen onStartNew={handleStartNew} onLoadGame={handleLoadGame} />;
  }

  // Active Tactical Battle View
  if (gameState.battle) {
    return (
      <>
        <BattleView
          state={gameState}
          battle={gameState.battle}
          onUpdateBattle={(nextBattle: BattleState) =>
            setGameState((prev) => (prev ? { ...prev, battle: nextBattle } : prev))
          }
          onFinishBattle={(finalBattle: BattleState) => {
            const committed = applyBattleOutcomeToGameState({ ...gameState, battle: finalBattle });
            if (committed.cities[finalBattle.targetCityId]?.owner === committed.playerCountryId) {
              setSelectedCityId(finalBattle.targetCityId);
            }
            playTone('chime', committed.settings.soundEnabled);
            commitState(committed, '戰役結束，已更新戰略形勢。');
          }}
          onToggleAnim={toggleAnimSetting}
          onToggleBgm={toggleBgmSetting}
        />
        {toast && <div className="toast-banner">{toast}</div>}
      </>
    );
  }

  const playerEliminated = getCountryCities(gameState, gameState.playerCountryId).length === 0;

  return (
    <div className="app-shell">
      <TopBar
        state={gameState}
        onEndTurn={handleEndTurn}
        onOpenLogs={() => setShowLogs(true)}
        onOpenCheats={() => setShowCheats(true)}
        onOpenSystem={() => setActiveTab('system')}
        onToggleBgm={toggleBgmSetting}
      />

      <main className={`main-workspace workspace-strategic${mapCollapsed ? ' map-collapsed' : ''}`}>
        <StrategicMap
          state={gameState}
          selectedCityId={selectedCityId}
          collapsed={mapCollapsed}
          onToggleCollapse={() => setMapCollapsed((v) => !v)}
          onSelectCity={(cid) => {
            playTone('click', gameState.settings.soundEnabled);
            setSelectedCityId(cid);
          }}
        />

        <CityPanel
          state={gameState}
          selectedCityId={selectedCityId}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onSelectCity={setSelectedCityId}
          onStateChange={commitState}
          onOpenInvasion={(from, to) => setInvasionTarget({ from, to })}
          onReturnTitle={() => setGameState(null)}
        />
      </main>

      {/* Invasion Setup Modal */}
      {invasionTarget && (
        <InvasionModal
          state={gameState}
          fromCityId={invasionTarget.from}
          targetCityId={invasionTarget.to}
          onClose={() => setInvasionTarget(null)}
          onLaunch={(genIds, formId) => {
            const res = launchInvasion(gameState, invasionTarget.from, invasionTarget.to, genIds, formId);
            setInvasionTarget(null);
            if (res.state.battle) {
              playTone('drum', res.state.settings.soundEnabled);
            }
            commitState(res.state, res.message);
          }}
        />
      )}

      {/* Event Logs Modal */}
      {showLogs && (
        <div className="modal-backdrop" onClick={() => setShowLogs(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <strong style={{ color: 'var(--accent-gold)' }}>軍政大事記</strong>
              <button className="btn-sm" onClick={() => setShowLogs(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {gameState.logs.map((log) => (
                <div
                  key={log.id}
                  className="card"
                  style={{
                    padding: '8px 10px',
                    fontSize: 13,
                    borderLeft: `3px solid ${
                      log.type === 'war'
                        ? '#b83b2a'
                        : log.type === 'cheat'
                        ? '#d4af37'
                        : log.type === 'disaster'
                        ? '#ca6f1e'
                        : log.type === 'diplo'
                        ? '#4a8db7'
                        : '#4e9a6f'
                    }`,
                  }}
                >
                  <span style={{ color: 'var(--text-muted)', fontSize: 11, marginRight: 8 }}>
                    前{log.yearBC}年{log.month}月
                  </span>
                  {log.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Desktop Cheats Drawer */}
      {showCheats && (
        <CheatsDrawer
          state={gameState}
          selectedCityId={selectedCityId}
          onExecute={handleRunCheat}
          onClose={() => setShowCheats(false)}
        />
      )}

      {/* Unification Ending Modal */}
      {gameState.winnerCountryId !== null && (
        <EndingModal
          winnerCountryId={gameState.winnerCountryId}
          isPlayerWinner={gameState.winnerCountryId === gameState.playerCountryId}
          yearBC={gameState.yearBC}
          month={gameState.month}
          onReturnTitle={() => setGameState(null)}
        />
      )}

      {/* Defeat Modal */}
      {playerEliminated && gameState.winnerCountryId === null && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 420, textAlign: 'center' }}>
            <div className="modal-header" style={{ justifyContent: 'center' }}>
              <strong style={{ color: '#d96b59', fontSize: 18 }}>社稷傾覆 · 國家滅亡</strong>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <img
                src="./assets/defeat.png"
                alt="兵敗國亡"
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
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
                我國最後一座城池已失守。您可以讀取先前的進度重新來過，或返回主畫面再開新局。
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button
                  onClick={() => {
                    setActiveTab('system');
                  }}
                >
                  前往系統讀檔
                </button>
                <button className="btn-primary" onClick={() => setGameState(null)}>
                  返回主畫面
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};

export default App;
