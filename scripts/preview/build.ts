// Builds the preview harness into scripts/preview/out/ (git-ignored): the real
// usage components with fixture data, bb's theme CSS and the plugin's built
// CSS. Dev only, never part of the plugin bundle.
//
//   bb plugin build . && node scripts/preview/build.ts
//   then open scripts/preview/out/index.html?scenario=critical&theme=dark
//
// bb's theme CSS comes from the installed bb app. Set BB_APP_CSS to its
// index-*.css when bb lives somewhere else.

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { build } from "esbuild";

const here = import.meta.dirname;
const root = path.join(here, "..", "..");
const out = path.join(here, "out");

function bbThemeCss(): string {
  if (process.env.BB_APP_CSS) return process.env.BB_APP_CSS;
  const assets = path.join(
    homedir(),
    "AppData/Local/Programs/bb-nightly/resources/app.asar.unpacked/node_modules/bb-app/app/dist/assets",
  );
  const file = existsSync(assets) ? readdirSync(assets).find((name) => /^index-.*\.css$/.test(name)) : undefined;
  if (file === undefined) throw new Error("bb's theme CSS was not found: set BB_APP_CSS to bb's assets/index-*.css.");
  return path.join(assets, file);
}

const pluginCss = path.join(root, "dist", "app.css");
if (!existsSync(pluginCss)) throw new Error("dist/app.css is missing: run `bb plugin build .` first.");

mkdirSync(out, { recursive: true });
copyFileSync(bbThemeCss(), path.join(out, "bb.css"));
copyFileSync(pluginCss, path.join(out, "plugin.css"));

await build({
  entryPoints: [path.join(here, "main.tsx")],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  target: "chrome130",
  outfile: path.join(out, "preview.js"),
  alias: { "@get-bb/plugin-sdk/app": path.join(here, "sdk-stub.tsx") },
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"development"' },
  logLevel: "warning",
});

writeFileSync(
  path.join(out, "index.html"),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Usage preview</title>
    <link rel="stylesheet" href="bb.css" />
    <link rel="stylesheet" href="plugin.css" />
  </head>
  <body style="margin:0">
    <div id="root"></div>
    <script src="preview.js"></script>
  </body>
</html>
`,
);
console.log(`Preview written to ${path.relative(root, out)}/index.html`);
