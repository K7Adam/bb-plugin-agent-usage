// Loads app.tsx through the SDK's app test harness, which validates every
// registration the way bb does. Node cannot load .tsx, so the entry is bundled
// with esbuild first, into node_modules/.cache (ignored) so the bundle's
// external packages resolve from this project.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { build } from "esbuild";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";

const root = path.join(import.meta.dirname, "..");

async function loadApp() {
  const cache = path.join(root, "node_modules", ".cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "agent-usage-app-"));
  try {
    const outfile = path.join(dir, "app.mjs");
    await build({
      entryPoints: [path.join(root, "app.tsx")],
      bundle: true,
      splitting: true,
      format: "esm",
      platform: "neutral",
      jsx: "automatic",
      packages: "external",
      outdir: dir,
      entryNames: "app",
      outExtension: { ".js": ".mjs" },
      loader: { ".css": "empty" },
      logLevel: "silent",
    });
    // The bundle imports packages by name: resolve them from this project.
    return await loadPluginApp(() => import(pathToFileURL(outfile).href));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("app.tsx registers the pill, the thread rings, the composer action and the settings", async () => {
  const app = await loadApp();
  assert.deepEqual(
    app.appOverlays.map((overlay) => overlay.id),
    ["usage-pill"],
  );
  // The test runtime, like a bb without the legacy header slot, gets the
  // context-row segment instead.
  const usesLegacy = app.threadHeaderActions.length === 1;
  const usesSegment = app.threadContextSegments.length === 1;
  assert.ok(usesLegacy !== usesSegment, "exactly one header slot is registered");
  if (usesSegment) {
    const segment = app.threadContextSegments[0];
    assert.equal(segment?.id, "usage");
    assert.equal(segment?.group, "usage");
    assert.equal(typeof segment?.useVisible, "function");
  }
  assert.deepEqual(
    app.composerCustomizations.map((custom) => [custom.id, custom.scopes, custom.actions?.map((action) => action.id)]),
    [["new-thread-usage", ["new-thread"], ["usage"]]],
  );
  assert.deepEqual(
    app.settingsSections.map((section) => section.id),
    ["usage-pill"],
  );
});
