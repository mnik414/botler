#!/usr/bin/env node
// Minifies public/widget.js into a content-hashed standalone loader, updates
// src/lib/widget-snippet.ts, and rewrites legacy hashed loader URLs as small
// forwarding shims so stale installs still receive the current widget.
import { transform } from "esbuild";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourcePath = path.join(root, "public/widget.js");
let source = fs.readFileSync(sourcePath, "utf8");

const versionMatch = /var VERSION = "([^"]+)"/.exec(source);
const version = versionMatch ? versionMatch[1] : "3.1.0";

// Keep the offline fallback avatar asset in sync with the avatar build.
let avatarFile = "/widget-avatar-95aa48fb0b.js";
try {
  const asset = fs.readFileSync(path.join(root, "src/lib/avatar/asset.ts"), "utf8");
  const m = /AVATAR_FILE = "([^"]+)"/.exec(asset);
  if (m) avatarFile = m[1];
} catch {}
const updatedSource = source.replace(/var FALLBACK_AVATAR_ASSET = "[^"]+";/, `var FALLBACK_AVATAR_ASSET = "${avatarFile}";`);
if (updatedSource !== source) {
  source = updatedSource;
  fs.writeFileSync(sourcePath, source);
}

const banner = `/*! Botler Widget Loader v${version} */\n`;
const result = await transform(source, {
  minify: true,
  target: ["es2018"],
  legalComments: "none",
  charset: "utf8",
});
const code = banner + result.code;
const hash = crypto.createHash("sha256").update(code).digest("hex").slice(0, 10);
const filename = `widget-${hash}.js`;
const outDir = path.join(root, "public");
const outPath = path.join(outDir, filename);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, code);

const snippetPath = path.join(root, "src/lib/widget-snippet.ts");
let snippet = fs.readFileSync(snippetPath, "utf8");
const legacySet = new Set([
  "widget-c62f91e81d.js",
  "widget-05489a9749.js",
  "widget-9efbdece70.js",
  "widget-7984c7e6a1.js",
  "widget-2a110963f9.js",
  "widget-eec81eaaf4.js",
  "widget-517d840926.js",
  "widget-1d46821a73.js",
  "widget-cb02be1ab3.js",
]);
const listed = /export const LEGACY_WIDGET_FILES = \[([^\]]*)\];/.exec(snippet);
if (listed) for (const m of listed[1].matchAll(/"(widget-[a-f0-9]{10}\.js)"/g)) legacySet.add(m[1]);
for (const f of fs.readdirSync(outDir)) {
  if (/^widget-[a-f0-9]{10}\.js$/.test(f) && f !== filename) legacySet.add(f);
}
legacySet.delete(filename);

// Update single-source snippet constants.
snippet = snippet.replace(/export const WIDGET_VERSION = "[^"]+";/, `export const WIDGET_VERSION = "${version}";`);
snippet = snippet.replace(/export const WIDGET_CONTENT_HASH = "[^"]+";/, `export const WIDGET_CONTENT_HASH = "${hash}";`);
snippet = snippet.replace(/export const WIDGET_FILE = `[^`]+`;/, `export const WIDGET_FILE = \`widget-${hash}.js\`;`);
const legacy = Array.from(legacySet);
snippet = snippet.replace(/export const LEGACY_WIDGET_FILES = \[[^\]]*\];/, `export const LEGACY_WIDGET_FILES = ${JSON.stringify(legacy)};`);
fs.writeFileSync(snippetPath, snippet);

// Remove obsolete current hashed loaders; every previously released URL stays
// available as a forwarding shim so updated widgets keep loading everywhere.
for (const f of fs.readdirSync(outDir)) {
  if (/^widget-[a-f0-9]{10}\.js$/.test(f) && f !== filename && !legacySet.has(f)) {
    try { fs.unlinkSync(path.join(outDir, f)); } catch {}
  }
}
const shim = `/*! Botler Widget Loader legacy alias -> v${version} (${filename}) */\n(function (w, d) {\n  "use strict";\n  if (w.AIReceptionist && w.AIReceptionist.__loaded) return;\n  var cur = d.currentScript;\n  var src = (cur && cur.src) || "";\n  var base = src ? src.replace(/\\/widget(?:-[a-z0-9]+)?\\.js(\\?.*)?$/, "") : (w.location ? w.location.origin : "");\n  if (!w.AIReceptionist) {\n    w.AIReceptionist = {\n      _q: [],\n      init: function (o) { (this._q = this._q || []).push(o); if (this.__ready && this._init) this._init(o); },\n      open: function () { (this._q = this._q || []).push({ __open: true }); if (this.__ready && this._open) this._open(); },\n      close: function () { (this._q = this._q || []).push({ __close: true }); if (this.__ready && this._close) this._close(); }\n    };\n  }\n  if (!w.BotlerWidget) w.BotlerWidget = w.AIReceptionist;\n  var s = d.createElement("script");\n  s.src = base + "/${filename}?v=${version}";\n  s.async = true;\n  (d.head || d.documentElement).appendChild(s);\n})(window, document);\n`;
for (const f of legacy) fs.writeFileSync(path.join(outDir, f), shim);

console.log(`Built ${filename} (${(Buffer.byteLength(code) / 1024).toFixed(1)} KB)`);
