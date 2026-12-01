# Steven 的 Chrome 驗證碼 OCR 助手

> Beta：適合人工在場時，按一下頁面浮動按鈕或快捷鍵辨識並填入。它不會自動送出，也不保證適用所有驗證碼。

這是一個 Windows／Chrome 本機 OCR 工具（另附 iPhone Safari Userscript）。為了在輸入框旁顯示浮動按鈕，擴充功能預設會在一般 `http`／`https` 頁面自動載入輕量腳本 `page_button.js`（可在彈窗內一鍵關閉 `頁面按鈕：關`）；實際擷取圖片與 OCR 辨識僅在你點擊按鈕或按下快捷鍵後才開始，所有圖片均僅在本機處理。

## 目前狀態

目前仍為 Beta：核心功能已通過本機與 GitHub 自動測試，但跨網站準確率尚未達專案的正式版門檻。實際表現會依網站的字型、背景與干擾方式而不同。

<details>
<summary>查看驗證數據與發布門檻</summary>

- ToolWeb 四字母固定測試：exact `50/55 = 90.91%`、character `97.73%`、no-answer `0%`。
- 外部 CC0 四字英數 final：exact `568/689 = 82.44%`、character `93.72%`。
- 同一外部 final 的純數字子集：exact `184/193 = 95.34%`、character `98.58%`。

外部數據只用來檢查一般英數能力，不能當成指定網站的效果保證。正式版門檻如下：

- ToolWeb 四字母：test exact accuracy 至少 `95%`、character accuracy 至少 `98.5%`、no-answer 不超過 `1%`。
- 英數混合：test exact accuracy 至少 `92%`、character accuracy 至少 `98%`、no-answer 不超過 `2%`。
- 英數 test 至少 `200` 張；每個數字 `0–9` 與主要易混淆字元至少出現 `20` 次。

詳細的評估、資料切分與 release gate 工具請見 [training/README.md](training/README.md)。

</details>

## 系統需求

- Windows 10／11 64-bit
- Chrome 127 或更新版本
- 約 1 GB 可用空間

## 一般使用者：下載 ZIP 或使用純瀏覽器離線模式

### 方式一：下載 Windows 發布版 ZIP（內含純瀏覽器離線 ONNX 與本機 EXE，推薦）

1. 到 GitHub **Releases** 下載 `StevenCaptchaOCR-Windows-x64-v版本.zip`。
2. 將 ZIP **完整解壓縮**到桌面、文件或 D 槽的一般資料夾；不要直接在 ZIP 內執行，也不要放到 `Program Files`。
3. 雙擊 `開啟Chrome擴充功能頁.bat`（或手動開啟 `chrome://extensions`），開啟右上角「開發人員模式」→ 點「載入未封裝項目」→ 選擇解壓後的 `extension` 資料夾。
4. **免開黑窗即可使用**：發布包內的 `extension/` 已預先打包純 WASM 版 `onnxruntime-web`（`ort.wasm.min.js`，約 11.9 MB）以及 `official` 與 `fusion_v7` 離線模型，載入後**不必執行 `StevenCaptchaOCR.exe`** 即可直接使用純瀏覽器離線辨識（可先開隨附的 `測試頁面.html` 確認）。
5. **選用本機 Python EXE 模式**：若想切換到本機多模型服務或保存錯題，再雙擊 `StevenCaptchaOCR.exe`（保持視窗開啟或最小化），並在擴充功能彈窗右上角膠囊切換 **離線 ONNX ↔ 本機 Python**。

一般使用者不需要安裝 Python。發布包內的 `_internal` 是 EXE 必要檔案，請勿只把 EXE 單獨移走。Windows 對未簽章的新 EXE 可能顯示 SmartScreen 警告；請只從本專案的 GitHub Release 下載，並用同頁的 SHA-256 檔核對下載內容。

辨識錯題會寫在解壓目錄內的 `training/samples/` 與 `training/feedback/`，不會寫進 PyInstaller 暫存目錄（離線模式糾正的錯題則暫存於本機並可一鍵匯出 JSON）。

GitHub 發布版已包含 `official` 與 `fusion_v7` 模型（同時供 EXE 與 Chrome 離線模式使用），不需要另外下載 ONNX。選用的 custom ONNX（`models/universal/`）僅供從原始碼執行的開發流程使用，不會放進發布 ZIP。

### 方式二：從原始碼直接啟用純瀏覽器離線 ONNX（開發者）

1. 執行一次資產準備腳本，拉取鎖定版本純 WASM `onnxruntime-web` 與同步 MIT 授權的 `official`（`common_old.onnx`）及本機模型清單至 `extension/`（相關大型資產預設不提交到 Git）：
   ```powershell
   py -3.10 scripts\prepare_browser_bundle.py
   ```
2. 雙擊 `開啟Chrome擴充功能頁.bat`，載入未封裝項目 `extension` 資料夾即可離線使用。

### 方式三：iPhone / iPad Safari 手機版（Userscript 免電腦離線模式）

1. 在 iPhone App Store 安裝免費開源的 **Userscripts**（或 **Stay**），並於「設定 → App → Safari → 延伸功能」開啟權限。
2. 用 Safari 開啟一鍵安裝連結：`https://raw.githubusercontent.com/Stevenqqqq/steven-chrome-captcha-ocr/main/mobile/steven_captcha_ocr.user.js`，點擊彈出的安裝按鈕。
3. 開啟含驗證碼的網頁時，輸入框旁會浮現可拖曳（`⋮⋮`）的 **「🔍 辨識驗證碼」** 按鈕，點一下即可在手機本地辨識並填入（首次點擊會下載並快取模型至 IndexedDB，之後離線秒開；閒置 **90 秒**或 Safari 切至背景／換頁即自動釋放記憶體，也可從選單手動立即釋放）。注意：部分設有機制禁止外部 module script 或 WebAssembly 的嚴格 CSP 網站，在 Safari 網頁注入型 Userscript 下會受瀏覽器安全策略限制。

## 使用

1. **頁面浮動按鈕（桌面與手機通用）**：網頁出現相符輸入框時會顯示可拖曳的 **`🔍 辨識`** 按鈕（無常駐 `MutationObserver`，無輸入框頁面零掃描；游標移上按鈕或點進目標輸入框才觸發臨門預熱）。點一下即填入並保留焦點、支援 Top-2/3 候選改填與 `🔄` 重試，按 `Enter` 進入下一題或圖片重新載入時會自動切回 **`🔍 辨識`**。
2. **快捷鍵流程**：按 `Ctrl+Shift+Y` 辨識並填入後，頁面輸入框旁會浮現**不搶焦點的輕量浮動小條**（3.5 秒自動淡出、滑鼠懸停暫停），可直接按 `Enter` 送出或點一下切換 Top-2/3 候選。若 OCR 字元數與網頁要求不同，擴充功能會拒絕自動填入並保留該題供人工回報。
3. **工具列彈窗與記憶體控制**：點擊擴充功能圖示可檢視**擷取縮圖預覽、逐字信心格、Top-3 候選（支援鍵盤 `1/2/3` 快切）**、收合式錯題糾正抽屜，以及 **`頁面按鈕：開／關`** 與 **`🧹 釋放記憶體`**（離線 Offscreen WASM 引擎平常不啟動，使用後閒置 **90 秒**也會自動釋放歸零）。
4. **手動點選綁定（Element Picker）**：遇到特殊版面抓不到時，點彈窗「點選目標」依序點選圖片與輸入框，即可記住該網域規則（Site Profile）與字數／字元集提示。
5. 若使用本機 Python 服務模式，發布版啟動 `StevenCaptchaOCR.exe`，開發版啟動 `啟動OCR服務.bat`；純離線 ONNX 模式免開終端。

產生本地互動式資料集與錯題審查儀表板：

```powershell
py -3.10 training\dashboard.py --output tests\results\dataset_dashboard.html
```

<details>
<summary>進階：錯題回報與模型資料</summary>

### 回報辨識錯題

每次辨識後，擴充功能會保留該題的短期回報代碼：

1. 如果答案正確，按「答案正確／下一題」繼續，不會保存圖片。
2. 如果答案錯誤，輸入畫面顯示的正確答案，按「保存錯題」。
3. 錯題圖片會保存到 `training/samples/`，模型投票紀錄會保存到 `training/feedback/`。

相同圖片與正解不會重複寫入，只會累加出現次數。同圖如被輸入不同正解，會拒絕保存，避免污染訓練資料。每筆錯題會標記漏字、多字、字元誤判或相鄰調換等類型。

產生錯題統計報告：

```powershell
py -3.10 ocr_server.py --feedback-report --report-output "$env:TEMP\steven_ocr_feedback_report.json"
```

### 主動學習資料

本機 API v6 支援將 ToolWeb 練習頁「已被網站判定正確」的答案存為 `site_accepted` 樣本，並在辨識回應加入 `active_learning` 分歧評分。網站未確認、答錯或來源不明的資料不會寫入。完整操作與採樣規則請見 `training/ACTIVE_LEARNING.md`。

產生去重後的訓練、驗證與測試清單：

```powershell
py -3.10 ocr_server.py --dataset-manifest --manifest-seed 20260809 --manifest-output "$env:TEMP\steven_ocr_dataset_manifest.json"
```

新一輪獨立評估應使用 label-grouped split，避免相同完整答案跨越 train 與 validation/test：

```powershell
py -3.10 ocr_server.py --dataset-manifest --manifest-seed 20260811 --manifest-split-strategy label_grouped --manifest-output "$env:TEMP\steven_ocr_dataset_manifest_label_grouped.json"
```

手動流程只有按下「保存錯題」才會寫入；主動學習流程則只在 ToolWeb 練習頁明確接受答案後，透過 `/verified-sample` 寫入。不保存完整網頁、網址、姓名或其他欄位。短期回報代碼保存在目前 Chrome 工作階段，OCR 服務重新啟動後，尚未確認的題目會失效。保存資料不會立即訓練或修改 ONNX 模型。

資料集達 200 張後，可使用 `training/trial_pipeline.py` 匯出 train split 與建立現行模型基準。完整命令與候選模型 gate 請見 `training/README.md`；validation/test 不會交給 trainer，候選也不會自動覆蓋正式模型。

</details>

若快捷鍵與其他擴充功能衝突，可在 `chrome://extensions/shortcuts` 自訂按鍵。

可先用 `測試頁面.html` 驗證操作。Chrome 內建頁面、Chrome 線上應用程式商店及部分跨網域 iframe 不允許擴充功能注入，這些頁面不適用。

<details>
<summary>技術細節：OCR 邏輯</summary>

### OCR 邏輯

- `official`：ddddocr 內建模型。
- `universal`：通用自訂 ONNX 模型。
- `tixcraft_tm`：另一組自訂 ONNX 模型。
- 網頁提供安全的 PNG/JPEG/WebP Base64，或瀏覽器允許讀取同網域 `<img>` 像素時，優先辨識精確原圖；跨網域安全限制下才使用畫面裁切。
- 深色背景搭配亮色文字時會先正規化明暗極性，並加入以邊界背景亮度補邊 2 px 的灰階版本，再送入 OCR。
- 每組模型會嘗試原圖、灰階、強化對比、二值化及放大版本。
- 最終答案優先採用不同模型都同意的結果，不是直接使用第一個答案。
- 單一 preferred 預處理版本通常保有優先權；只有其他答案至少取得 4 票且領先至少 4 票時，才以強共識覆寫，避免一張 noisy preferred 圖壓過多個一致變體。

OCR 圖片只傳到本機 `http://127.0.0.1:8765`，服務不接受一般網站跨來源呼叫。

</details>

## 安全、隱私與使用界線

- 僅在你有權操作的網站與測試環境使用，並遵守網站條款與適用法律。
- 本專案不會自動按下最終送出，也不提供繞過網站存取控制的保證。
- `training/samples/`、`training/feedback/` 與 `tests/results/` 都是本機生成資料，預設不會提交到 Git。
- 請勿保存姓名、證件、電話、Email、完整頁面截圖、Cookie 或登入憑證。
- 安全性問題請依 [SECURITY.md](SECURITY.md) 使用 GitHub 私密漏洞回報。

## 開發與測試

原有 `.bat + Python` 流程保留給開發者。先安裝 Python 3.10 64-bit，再雙擊 `安裝依賴.bat`；它會在專案內建立 `.venv`，不會把依賴直接裝進全域 Python。啟動服務仍可使用 `啟動OCR服務.bat`。

雙擊 `執行測試.bat`，或手動執行：

```powershell
py -3.10 -B -m unittest discover -s tests -p "test*.py" -v
py -3.10 -B scripts\build_mobile_userscript.py --check
node --test tests\test_background.js tests\test_browser_ocr.js tests\test_captcha_image.js tests\test_detect_helpers.js tests\test_feedback_helpers.js tests\test_floating_pill.js tests\test_mobile_userscript.js tests\test_page_button.js tests\test_picker.js tests\test_popup_startup.js tests\test_site_profiles.js
py -3.10 -B ocr_server.py --check
```

### 建立 Windows 發布包

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-build.txt
powershell -ExecutionPolicy Bypass -File scripts\build_windows_release.ps1 -PythonExecutable .\.venv\Scripts\python.exe
```

腳本會先跑 Python／Node 測試、在暫存發布目錄內自動準備純 WASM `onnxruntime-web` 與公開離線模型（`official` + `fusion_v7`，排除選用的 `universal`），建立 `dist/release/` 內的 ZIP 與 SHA-256 後，再解壓 ZIP 到乾淨暫存目錄跑一次**不開 EXE 的純離線 ONNX 驗證**（`scripts/verify_offline_bundle.js`）。推送與擴充功能版本相同的 `v*` tag（例如 `v2.0.5`）時，GitHub Actions 會在 Windows runner 重建、測試並附加 ZIP 到 GitHub Release；也可從 Actions 手動執行只取得 artifact。

授權：本專案原始碼採 [MIT License](LICENSE)。第三方套件與模型請見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
