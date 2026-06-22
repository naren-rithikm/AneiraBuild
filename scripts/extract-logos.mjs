#!/usr/bin/env node
/**
 * Extract base64-encoded Aneira logos from app/globals.css to PNG files
 * in public/. The two variants are:
 *
 *   --logo-light  → public/aneira-logo.png        (cream-on-navy ink)
 *   --logo-white  → public/aneira-logo-white.png  (white-on-navy)
 *
 * Run once after pulling a fresh CSS edit. The PDF renderer loads
 * these via fs at module init so the invoice header + watermark
 * carry the real wordmark, not a Helvetica approximation.
 *
 *   node scripts/extract-logos.mjs
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CSS_PATH = join(process.cwd(), 'app', 'globals.css');
const OUT_DIR = join(process.cwd(), 'public');
const TARGETS = [
  { varName: '--logo-light', file: 'aneira-logo.png' },
  { varName: '--logo-white', file: 'aneira-logo-white.png' },
];

const css = readFileSync(CSS_PATH, 'utf8');

for (const { varName, file } of TARGETS) {
  // Match e.g. --logo-white:url("data:image/png;base64,iVBORw0KGgoA...");
  const re = new RegExp(
    `${varName}\\s*:\\s*url\\(["']data:image/png;base64,([A-Za-z0-9+/=]+)["']\\)`,
    'i'
  );
  const m = css.match(re);
  if (!m) {
    console.warn(`✗ ${varName} not found in globals.css`);
    continue;
  }
  const buf = Buffer.from(m[1], 'base64');
  const out = join(OUT_DIR, file);
  writeFileSync(out, buf);
  console.log(`✓ wrote ${buf.length} bytes → ${out}`);
}
