// Build script: bundles the TypeScript entry points with esbuild and copies the
// static files (manifest, HTML, CSS) into dist/, which is the directory to load
// unpacked in chrome://extensions. Pass --watch to rebuild on change.

import { cp, mkdir, rm } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const OUT_DIR = 'dist';

/** Static files copied verbatim, as [source, destination under dist/]. */
const STATIC_FILES = [
  ['src/manifest.json', 'manifest.json'],
  ['src/popup/index.html', 'popup/index.html'],
  ['src/popup/popup.css', 'popup/popup.css'],
  ['src/options/index.html', 'options/index.html'],
  ['src/options/options.css', 'options/options.css'],
];

const BUILD_OPTIONS = {
  entryPoints: {
    'popup/main': 'src/popup/main.ts',
    'options/main': 'src/options/main.ts',
  },
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  outdir: OUT_DIR,
  sourcemap: true,
  logLevel: 'info',
};

/** Copy every static file into dist/. */
async function copyStatic() {
  for (const [from, to] of STATIC_FILES) {
    await cp(from, `${OUT_DIR}/${to}`);
  }
}

const watch = process.argv.includes('--watch');

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });

if (watch) {
  // Static files are copied once at start-up; restart the watcher after
  // editing the manifest, HTML or CSS.
  const context = await esbuild.context(BUILD_OPTIONS);
  await copyStatic();
  await context.watch();
} else {
  await esbuild.build(BUILD_OPTIONS);
  await copyStatic();
}
