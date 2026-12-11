# 戰國策（1992）現代水墨網頁重製版 + PWA

台灣**富進軟體實驗室（FUJIN SOFT LABORATORY）**於 1992 年推出的經典 DOS 歷史戰略遊戲《**戰國策**》現代網頁重製版，直接從原版 DOS 檔案中解析出**全部 333 名武將能力與像素頭像、4 大歷史劇本、40 座城池鄰接與地形戰場、8 大陣法、9 國統一詩與全部 6 大隱藏秘技**，並內建 **PWA 離線安裝功能**，可直接在電腦瀏覽器或安裝到手機主畫面變成獨立 App 遊玩。

---

## 本機開發與建置

```bash
# 安裝相依套件
npm install

# 本機啟動開發伺服器
npm run dev

# 檢查型別並建置靜態網頁至 dist/
npm run build

# 預覽建置結果
npm run preview
```

*(若需重新從原版 DOS 檔案萃取圖像與 JSON 資料，請執行 `npm run extract`)*

---

## 免費私人部署教學（GitHub Private Repo ＋ Cloudflare Pages ＋ Access 鎖登入）

為避免公開散佈原版遊戲素材，建議採用**私人儲存庫＋個人登入鎖**的完全免費自用方案：

### 1. 推送至 GitHub Private Repo
1. 在 GitHub 建立一個 **Private（私人）** Repository（例如 `zhanguoce-web`）。
2. 在本機專案目錄執行：
   ```bash
   git init
   git add .
   git commit -m "Initial commit: 戰國策網頁重製版"
   git branch -M main
   git remote add origin https://github.com/你的帳號/zhanguoce-web.git
   git push -u origin main
   ```

### 2. 綁定 Cloudflare Pages（免費、不限流量）
1. 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左側選單 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
2. 授權 GitHub 並選擇你的 **Private** `zhanguoce-web` 儲存庫。
3. 建置設定填寫：
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. 點擊 **Save and Deploy**，完成後會獲得一個專屬 HTTPS 網址（例如 `https://zhanguoce-web.pages.dev`）。

### 3. 開啟 Cloudflare Access（只允許自己登入）
1. 在 Cloudflare Dashboard → **Zero Trust** → **Access** → **Applications** → **Add an application**（選擇 Self-hosted）。
2. Domain 填入你的 `zhanguoce-web.pages.dev`。
3. 新增 Policy：Include 條件選 **Emails**，填入**你自己的 Email**。
4. 之後任何人打開網址都需要輸入你的 Email 收一次驗證碼才能進入，外人完全無法存取。

### 4. 安裝到手機變成獨立 App（PWA）
- **Android（Chrome）**：登入網址後，點擊提示或右上角「⋮ → 安裝應用程式」。
- **iPhone / iPad（Safari）**：登入網址後，點擊底部「分享 → 加入主畫面」。
- 首次載入後 Service Worker 會自動快取遊戲程式與所有武將頭像，存檔保存在裝置本機 `localStorage`（並可隨時匯出 JSON 備份）。

---

## 原版 6 大秘技（可鍵盤輸入，或連點頂部紀元 5 下／點「秘卷」開啟）

1. **〈鬼谷子朝政〉**（`F6 → F7 → F8 → H`）：於我國首都（武將 < 20）、王詡在野，且宰相為孫臏／龐涓／張儀／蘇秦之一 → 召喚王詡空降為宰相。
2. **〈豐倉術〉**（`F2 → F3 → F4 → S`）：選取城守 **智 ≥ 90** 之我國城池 → 黃金 999、軍糧 999。
3. **〈強軍術〉**（`F3 → F4 → F5 → D`）：選取城守 **勇 ≥ 90** 之我國城池 → 城內全將兵力 100（萬人）、武裝訓練戰車滿級。
4. **〈開發術〉**（`F4 → F5 → F6 → F`）：選取城守 **仁 ≥ 90** 之我國城池 → 農業 999、商業 999、民心防洪 100。
5. **〈霸王術〉**（`F5 → F6 → F7 → G`）：宰相為王詡 → 全國所有城池與武將同時發動豐倉＋強軍＋開發術。
6. **〈快速統一術〉**（`F1 → F2 → F3 → A`）：宰相為王詡、大將軍為孫臏或龐涓 → 全圖 40 城瞬間歸屬我國。
