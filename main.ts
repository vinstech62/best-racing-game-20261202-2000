// AURORA DRIFT — make.fun program/v1 entry point (Node 22, stdlib only).
// Copies game/ and screenshots/ from beside this file to /output (or
// $MAKEFUN_OUTPUT_DIR outside the grader) and writes /output/dossier.json
// with buildDossier from vendor/makefun-game.ts, the kit's library.
// /output is mode 0755 and every file 0644 before exit — for entries the
// program itself creates inside /output (skill 1.5.342). The output root
// itself is NOT chmodded: in the grader it is a root-owned 0777 mount and
// chmod on it fails EPERM (run_completes, 3 Des 2026).
//
// Local check:
//   MAKEFUN_OUTPUT_DIR=out1 node main.ts && MAKEFUN_OUTPUT_DIR=out2 node main.ts
//   diff -r out1 out2   # byte-identical

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
// Never chmod `out` itself: the grader's /output is a root-owned mount
// (chmod on it throws EPERM and fails the run). Only entries created
// inside it are chmodded, in fixModes below.

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse (game/ over 993 entries or
// 48 MiB, a path over 1000 bytes; more than 4 screenshots or one over
// 256 KiB; dossier.json over 1.5 MiB via text_max_bytes).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// Permissions the grader needs: every directory under /output 0755
// (including game/ and screenshots/ themselves — cpSync preserves the
// source modes, which may be group-only), every file 0644.
if (process.exitCode !== 1) {
  const fixModes = (dir) => {
    chmodSync(dir, 0o755);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        fixModes(path);
      } else if (entry.isFile()) {
        chmodSync(path, 0o644);
      }
    }
  };
  chmodSync(join(out, 'dossier.json'), 0o644);
  fixModes(join(out, 'game'));
  fixModes(join(out, 'screenshots'));
  console.log(`main.ts: wrote ${out} (dossier.json ${statSync(join(out, 'dossier.json')).size} bytes)`);
}
