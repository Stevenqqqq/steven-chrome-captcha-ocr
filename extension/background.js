(function exposeShortcutBackground(root, factory) {
  const api = factory();
  root.ShortcutBackground = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const SHORTCUT_COMMAND = "recognize-current-page";
  const DEFAULT_POPUP = "popup.html";
  const SHORTCUT_POPUP = "shortcut_popup.html";
  const OFFSCREEN_DOCUMENT = "offscreen.html";
  const PYTHON_OCR_URL = "http://127.0.0.1:8765";
  const ENGINE_PREF_KEY = "enginePreference";

  let creatingOffscreen = null;

  function dataUrlToBlob(dataUrl) {
    if (typeof dataUrl !== "string") throw new Error("圖片資料無效");
    const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
    if (!match) throw new Error("不支援的圖片格式");
    const mime = match[1].toLowerCase();
    const binary = atob(match[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function buildPythonRecognizeUrl(baseUrl, options = {}) {
    const url = new URL("/recognize", baseUrl);
    if (Number.isInteger(options.expectedLength) && options.expectedLength >= 1 && options.expectedLength <= 12) {
      url.searchParams.set("expectedLength", String(options.expectedLength));
    }
    if (options.lengthMode === "exact" || options.lengthMode === "max") {
      url.searchParams.set("lengthMode", options.lengthMode);
    }
    if (["digits", "letters", "alphanumeric"].includes(options.charsetHint)) {
      url.searchParams.set("charsetHint", options.charsetHint);
    }
    if (options.caseSensitive) {
      url.searchParams.set("caseSensitive", "1");
    }
    return url.toString();
  }

  async function callPythonRecognize(payload, fetchImpl = globalThis.fetch) {
    const blob = dataUrlToBlob(payload.imageDataUrl);
    const url = buildPythonRecognizeUrl(PYTHON_OCR_URL, payload);
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/png" },
        body: blob,
        ...(controller ? { signal: controller.signal } : {}),
      });
      const data = await response.json();
      if (!response.ok || !data?.ok) throw new Error(data?.error || "本機 Python OCR 辨識失敗");
      return data;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function warmupFromPage(chromeApi, fetchImpl = globalThis.fetch) {
    let pref = "auto";
    try {
      const stored = await chromeApi?.storage?.local?.get?.(ENGINE_PREF_KEY);
      if (["auto", "browser", "python"].includes(stored?.[ENGINE_PREF_KEY])) {
        pref = stored[ENGINE_PREF_KEY];
      }
    } catch {
      // Default to auto if storage is unavailable.
    }
    if (pref === "python") {
      return { ok: true, skipped: true, reason: "python_preferred" };
    }
    if (await hasOffscreenDocument(chromeApi)) {
      return { ok: true, alreadyWarm: true };
    }
    if (typeof chromeApi?.runtime?.getURL === "function" && typeof fetchImpl === "function") {
      try {
        const res = await fetchImpl(chromeApi.runtime.getURL("models/bundle_manifest.json"), { cache: "no-store" });
        if (!res?.ok) return { ok: false, skipped: true, reason: "no_bundle_manifest" };
        const manifest = await res.json();
        const bundles = manifest?.bundles || {};
        if (!bundles.official && !bundles.fusion_v7 && !bundles.universal) {
          return { ok: false, skipped: true, reason: "no_bundled_models" };
        }
      } catch {
        return { ok: false, skipped: true, reason: "manifest_unreadable" };
      }
    }
    return forwardToOffscreen(chromeApi, { type: "OCR_HEALTH" });
  }

  async function recognizeFromPage(chromeApi, payload, fetchImpl = globalThis.fetch) {
    let pref = "auto";
    try {
      const stored = await chromeApi?.storage?.local?.get?.(ENGINE_PREF_KEY);
      if (["auto", "browser", "python"].includes(stored?.[ENGINE_PREF_KEY])) {
        pref = stored[ENGINE_PREF_KEY];
      }
    } catch {
      // Default to auto if storage is unavailable.
    }

    const runBrowser = async () => {
      const result = await forwardToOffscreen(chromeApi, {
        type: "OCR_RECOGNIZE",
        requestId: payload.requestId,
        imageDataUrl: payload.imageDataUrl,
        expectedLength: payload.expectedLength,
        lengthMode: payload.lengthMode,
        charsetHint: payload.charsetHint,
        caseSensitive: payload.caseSensitive,
      });
      if (!result?.ok) throw new Error(result?.error || "離線 ONNX 辨識失敗");
      return result;
    };

    const runPython = () => callPythonRecognize(payload, fetchImpl);

    if (pref === "python") {
      try {
        return await runPython();
      } catch (pythonErr) {
        try {
          return await runBrowser();
        } catch {
          throw pythonErr;
        }
      }
    }

    try {
      return await runBrowser();
    } catch (browserErr) {
      try {
        return await runPython();
      } catch {
        throw browserErr;
      }
    }
  }

  async function openShortcutPopup(chromeApi) {
    await chromeApi.action.setPopup({ popup: SHORTCUT_POPUP });
    try {
      await chromeApi.action.openPopup();
    } finally {
      await chromeApi.action.setPopup({ popup: DEFAULT_POPUP });
    }
  }

  async function hasOffscreenDocument(chromeApi, path = OFFSCREEN_DOCUMENT) {
    if (typeof chromeApi?.runtime?.getContexts !== "function") return false;
    const offscreenUrl = chromeApi.runtime?.getURL ? chromeApi.runtime.getURL(path) : path;
    const existing = await chromeApi.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl],
    });
    return existing.length > 0;
  }

  async function ensureOffscreenDocument(chromeApi, path = OFFSCREEN_DOCUMENT) {
    if (!chromeApi?.offscreen?.createDocument) {
      throw new Error("目前瀏覽器版本不支援 Offscreen Document");
    }
    if (await hasOffscreenDocument(chromeApi, path)) return true;
    if (!creatingOffscreen) {
      creatingOffscreen = chromeApi.offscreen.createDocument({
        url: path,
        reasons: ["WORKERS"],
        justification: "Run local offline onnxruntime-web WASM inference for user-triggered OCR",
      }).finally(() => {
        creatingOffscreen = null;
      });
    }
    await creatingOffscreen;
    return true;
  }

  async function disposeOffscreenDocument(chromeApi, path = OFFSCREEN_DOCUMENT) {
    if (!(await hasOffscreenDocument(chromeApi, path))) {
      return { ok: true, disposed: false, alreadyClosed: true };
    }
    try {
      const response = await chromeApi.runtime.sendMessage({
        type: "OCR_DISPOSE",
        target: "offscreen",
        requestId: `dispose-${Date.now()}`,
      });
      return response || { ok: true, disposed: true };
    } catch {
      if (typeof chromeApi?.offscreen?.closeDocument === "function") {
        await chromeApi.offscreen.closeDocument().catch(() => {});
      }
      return { ok: true, disposed: true };
    }
  }

  async function forwardToOffscreen(chromeApi, payload) {
    await ensureOffscreenDocument(chromeApi);
    return chromeApi.runtime.sendMessage({
      ...payload,
      target: "offscreen",
      requestId: payload.requestId || `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });
  }

  function registerShortcut(chromeApi) {
    chromeApi.commands.onCommand.addListener((command) => {
      if (command !== SHORTCUT_COMMAND) return;
      openShortcutPopup(chromeApi).catch((error) => {
        console.error("無法開啟 OCR 快捷鍵彈窗", error);
      });
    });
  }

  function registerOffscreenBridge(chromeApi) {
    if (!chromeApi?.runtime?.onMessage) return;
    chromeApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "OCR_BG_HEALTH") {
        forwardToOffscreen(chromeApi, { type: "OCR_HEALTH", requestId: message.requestId })
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, ready: false, error: error?.message || String(error) }));
        return true;
      }
      if (message?.type === "OCR_BG_RECOGNIZE") {
        forwardToOffscreen(chromeApi, {
          type: "OCR_RECOGNIZE",
          requestId: message.requestId,
          imageDataUrl: message.imageDataUrl,
          expectedLength: message.expectedLength,
          lengthMode: message.lengthMode,
          charsetHint: message.charsetHint,
          caseSensitive: message.caseSensitive,
        })
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
        return true;
      }
      if (message?.type === "OCR_BG_DISPOSE") {
        disposeOffscreenDocument(chromeApi)
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
        return true;
      }
      if (message?.type === "OCR_BG_WARMUP") {
        warmupFromPage(chromeApi)
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
        return true;
      }
      if (message?.type === "OCR_PAGE_RECOGNIZE") {
        recognizeFromPage(chromeApi, message)
          .then(sendResponse)
          .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
        return true;
      }
      return false;
    });
  }

  if (typeof chrome !== "undefined" && chrome.commands) registerShortcut(chrome);
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) registerOffscreenBridge(chrome);

  return {
    DEFAULT_POPUP,
    OFFSCREEN_DOCUMENT,
    SHORTCUT_COMMAND,
    SHORTCUT_POPUP,
    hasOffscreenDocument,
    ensureOffscreenDocument,
    disposeOffscreenDocument,
    forwardToOffscreen,
    warmupFromPage,
    recognizeFromPage,
    openShortcutPopup,
    registerOffscreenBridge,
    registerShortcut,
  };
}));
