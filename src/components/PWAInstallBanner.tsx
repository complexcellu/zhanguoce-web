import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const usePWAInstall = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const triggerInstall = async (): Promise<'prompted' | 'ios_guide' | 'unsupported'> => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return 'prompted';
    }
    const ua = window.navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios_guide';
    return 'unsupported';
  };

  return { canPrompt: !!deferredPrompt, isInstalled, triggerInstall };
};

export const PWAInstallModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong style={{ color: 'var(--accent-gold)', fontSize: 16 }}>安裝為手機 App（PWA 離線版）</strong>
          <button className="btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
          <div className="card">
            <strong style={{ color: '#f2c94c' }}>Android（Chrome / Edge）</strong>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
              點擊右上角選單「⋮」→ 選擇「<strong>安裝應用程式</strong>」或「<strong>加到主畫面</strong>」，桌面即會出現《戰國策》獨立圖示，無網址列且支援離線遊玩。
            </p>
          </div>
          <div className="card">
            <strong style={{ color: '#f2c94c', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Share size={15} /> iPhone / iPad（Safari）
            </strong>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
              在 Safari 下方點擊「<strong>分享</strong>」圖示 → 往下滑選擇「<strong>加入主畫面</strong>」→ 點「新增」，即可全螢幕獨立執行並保留本機存檔。
            </p>
          </div>
          <button className="btn-gold" onClick={onClose}>
            <Download size={16} /> 我知道了
          </button>
        </div>
      </div>
    </div>
  );
};
