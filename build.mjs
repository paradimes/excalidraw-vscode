import * as esbuild from "esbuild";
import { rmSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const watch = process.argv.includes("--watch");
const root = dirname(fileURLToPath(import.meta.url));

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

// Vendor Excalidraw's runtime assets (fonts, locales, vendor chunks) so the
// webview has zero external dependencies.
// Excalidraw's runtime appends `excalidraw-assets/<file>` to EXCALIDRAW_ASSET_PATH,
// so the folder name must be preserved in the destination.
const assetSrc = join(root, "node_modules/@excalidraw/excalidraw/dist/excalidraw-assets");
const assetDest = join(root, "dist/assets/excalidraw-assets");
cpSync(assetSrc, assetDest, { recursive: true });

const extensionConfig = {
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["vscode"],
  sourcemap: true,
  logLevel: "info",
};

const webviewConfig = {
  entryPoints: ["webview/main.tsx"],
  outfile: "dist/webview.js",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2020",
  sourcemap: true,
  logLevel: "info",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "process.env.IS_PREACT": JSON.stringify("false"),
  },
};

if (watch) {
  const ext = await esbuild.context(extensionConfig);
  const web = await esbuild.context(webviewConfig);
  await Promise.all([ext.watch(), web.watch()]);
  console.log("watching…");
} else {
  await Promise.all([esbuild.build(extensionConfig), esbuild.build(webviewConfig)]);
  console.log("build ok");
}
