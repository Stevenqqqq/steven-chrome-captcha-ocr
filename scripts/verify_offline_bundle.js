#!/usr/bin/env node
"use strict";

/**
 * Verifies that a standalone extracted release `extension/` directory can initialize
 * and run offline ONNX WASM inference without StevenCaptchaOCR.exe or repository files.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const REQUIRED_FILES = [
  "manifest.json",
  "offscreen.html",
  "browser_ocr.js",
  "vendor/ort/ort.wasm.min.js",
  "vendor/ort/ort-wasm-simd-threaded.mjs",
  "vendor/ort/ort-wasm-simd-threaded.wasm",
  "models/bundle_manifest.json",
  "models/official/common_old.onnx",
  "models/official/charset.json",
  "models/fusion_v7/config.json",
  "models/fusion_v7/direct.onnx",
  "models/fusion_v7/crop.onnx",
];

// Minimal crisp 5x7 pixel font for rendering a clean synthetic test image ("A7K9").
const GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  "9": ["01110", "10001", "10001", "01111", "00001", "10001", "01110"],
};

function renderSyntheticTextRgba(text = "A7K9") {
  const scale = 6;
  const width = 200;
  const height = 72;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = 247;
    rgba[i * 4 + 1] = 250;
    rgba[i * 4 + 2] = 249;
    rgba[i * 4 + 3] = 255;
  }
  const startX = 24;
  const startY = 15;
  const advance = 40;
  for (let c = 0; c < text.length; c += 1) {
    const glyph = GLYPHS[text[c]];
    if (!glyph) continue;
    for (let gy = 0; gy < glyph.length; gy += 1) {
      for (let gx = 0; gx < glyph[gy].length; gx += 1) {
        if (glyph[gy][gx] !== "1") continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            const x = startX + c * advance + gx * scale + sx;
            const y = startY + gy * scale + sy;
            const idx = (y * width + x) * 4;
            rgba[idx] = 23;
            rgba[idx + 1] = 34;
            rgba[idx + 2] = 38;
            rgba[idx + 3] = 255;
          }
        }
      }
    }
  }
  return { rgba, width, height };
}

async function verifyOfflineBundle(extensionDir, { requirePublicRelease = true } = {}) {
  const root = path.resolve(extensionDir);
  for (const rel of REQUIRED_FILES) {
    const full = path.join(root, rel);
    assert.ok(fs.existsSync(full), `Missing required release file: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty required release file: ${rel}`);
  }

  const offscreenHtml = fs.readFileSync(path.join(root, "offscreen.html"), "utf8");
  assert.match(offscreenHtml, /vendor\/ort\/ort\.wasm\.min\.js/, "offscreen.html must load ort.wasm.min.js");

  const manifest = JSON.parse(fs.readFileSync(path.join(root, "models", "bundle_manifest.json"), "utf8"));
  assert.ok(manifest.bundles?.official, "bundle_manifest.json missing official bundle");
  assert.ok(manifest.bundles?.fusion_v7, "bundle_manifest.json missing fusion_v7 bundle");
  if (requirePublicRelease) {
    assert.equal(manifest.public_redistributable, true, "public release manifest must set public_redistributable=true");
    assert.equal(Object.hasOwn(manifest.bundles, "universal"), false, "public release must not list universal model");
    assert.equal(fs.existsSync(path.join(root, "models", "universal")), false, "public release must not contain models/universal");
  }

  const ort = require(path.join(root, "vendor", "ort", "ort.wasm.min.js"));
  const BrowserOcr = require(path.join(root, "browser_ocr.js"));
  ort.env.wasm.wasmPaths = pathToFileURL(path.join(root, "vendor", "ort")).href + "/";
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;

  const modelsRoot = path.join(root, "models");
  const fetchImpl = async (url) => {
    const rel = String(url).replace(/^local:\/\/models\//, "");
    const target = path.join(modelsRoot, rel);
    if (!fs.existsSync(target)) return { ok: false, status: 404 };
    const buf = fs.readFileSync(target);
    return {
      ok: true,
      status: 200,
      json: async () => JSON.parse(buf.toString("utf8")),
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  };

  const runtime = BrowserOcr.createBrowserOcrRuntime({
    ort,
    modelBaseUrl: "local://models",
    fetchImpl,
  });

  try {
    const status = await runtime.warmUp();
    assert.equal(status.ok, true);
    assert.equal(status.ready, true);
    assert.ok(status.models.includes("official"));
    assert.ok(status.models.includes("fusion_v7"));

    const sample = renderSyntheticTextRgba("A7K9");
    const result = await runtime.recognizeRgba({
      ...sample,
      expectedLength: 4,
      lengthMode: "exact",
      charsetHint: "alphanumeric",
    });
    assert.equal(result.ok, true);
    assert.equal(result.engine, "browser_onnx");
    assert.match(result.answer, /^[A-Z0-9]{4}$/, `Unexpected offline OCR output: ${result.answer}`);
    return {
      ok: true,
      models: status.models,
      sampleAnswer: result.answer,
      latencyMs: result.latency_ms,
    };
  } finally {
    await runtime.dispose();
  }
}

if (require.main === module) {
  const targetDir = process.argv[2];
  if (!targetDir) {
    console.error("Usage: node scripts/verify_offline_bundle.js <extension-dir>");
    process.exit(2);
  }
  verifyOfflineBundle(targetDir)
    .then((summary) => {
      console.log(JSON.stringify(summary));
    })
    .catch((err) => {
      console.error(err?.stack || String(err));
      process.exit(1);
    });
}

module.exports = { verifyOfflineBundle, REQUIRED_FILES };
