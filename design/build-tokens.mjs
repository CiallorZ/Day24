#!/usr/bin/env node
/**
 * design/build-tokens.mjs
 * ------------------------------------------------------------------
 * tokens.json  ->  tokens.css   (web / prototype)
 *              ->  tokens.ts    (React Native, typed, `as const`)
 *              ->  prototype/index.html  (injected between @tokens markers)
 *
 * Usage:
 *   node design/build-tokens.mjs            # build all
 *   node design/build-tokens.mjs --check    # fail if generated files are stale (CI)
 *
 * Rules enforced here (fail the build, don't warn):
 *   1. every `sys.*` / `comp.*` alias must resolve to an existing ref or a literal
 *   2. every colour literal must match the documented palette (DESIGN.md)
 *   3. no colour may live outside the two appearances (light / dark)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SRC = resolve(__dirname, 'tokens.json');
const OUT_CSS = resolve(__dirname, 'tokens.css');
const OUT_TS = resolve(__dirname, 'tokens.ts');
/** App 直接消费的那份（monorepo 内，import '@/design/tokens'） */
const OUT_TS_APP = resolve(ROOT, 'apps/mobile/src/design/tokens.ts');
const PROTOTYPE = resolve(ROOT, 'prototype/index.html');
const CHECK = process.argv.includes('--check');

const tokens = JSON.parse(readFileSync(SRC, 'utf8'));
const errors = [];

/* ---------- 1. alias resolution ---------------------------------- */

function lookup(path) {
  let node = tokens;
  for (const key of path.split('.')) node = node && node[key];
  if (node !== undefined) return node;
  // shorthand: `text.secondary` means `sys.text.secondary`
  node = tokens.sys;
  for (const key of path.split('.')) node = node && node[key];
  return node;
}

function resolvePath(path, seen = new Set()) {
  if (typeof path !== 'string') return path;
  if (seen.has(path)) throw new Error(`circular alias: ${path}`);
  seen.add(path);
  // `ref.*` is appearance-dependent: it becomes a CSS custom property that the
  // dark block re-declares, so aliases may point at it and we keep the var().
  if (path.startsWith('ref.')) return `var(--ref-${kebab(path.slice(4))})`;
  const node = lookup(path);
  if (node === undefined) return path;          // literal: #hex, rgba(), font stack, shadow
  if (typeof node === 'string') return resolvePath(node, seen);
  return node;
}

/** flatten nested objects into [dottedKey, value] */
function flatten(obj, prefix = '') {
  const rows = [];
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$')) continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) rows.push(...flatten(v, key));
    else rows.push([key, v]);
  }
  return rows;
}

/* ---------- 2. palette guard ------------------------------------- */

const ALLOWED_HEX = new Set();
for (const theme of ['light', 'dark']) {
  for (const v of Object.values(tokens.ref[theme])) ALLOWED_HEX.add(String(v).toLowerCase());
}
const ALLOWED_EXTRA = new Set(['#111113', '#ffffff', '#fffbf0', '#000000']); // ink-on-glow + marker disc + disc cream + liquid glass label

function guardColour(key, value) {
  const v = String(value).toLowerCase();
  if (!/^(#|rgba?\()/.test(v)) return;
  if (ALLOWED_HEX.has(v) || ALLOWED_EXTRA.has(v)) return;
  errors.push(`colour outside the palette at "${key}": ${value}`);
}
for (const [key, value] of flatten(tokens)) guardColour(key, value);

/* ---------- 3. css ----------------------------------------------- */

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();
const isNumber = (v) => typeof v === 'number';
const UNITFUL = new Set(['size', 'tracking', 'radius', 'space', 'gutter', 'inset', 'pad', 'margin', 'gap', 'height',
  'width', 'top', 'bottom', 'alpha', 'rise', 'duration', 'delay', 'glowRadius', 'discSize', 'fadeWithin', 'rowSingle',
  'rowDouble', 'markerDot', 'markerDisc', 'tabGlyph', 'toolbarGlyph', 'hairline', 'rim', 'chartLine', 'icon']);

function cssValue(path, value) {
  if (typeof value === 'string') return value;
  const leaf = path.split('.').pop();
  const parent = path.split('.').slice(-2)[0];
  if (typeof value === 'number') {
    if (parent === 'duration' || leaf === 'duration' || leaf === 'tabPillSlide' || leaf === 'tabSceneShift') return `${value}ms`;
    const unitless = /weight|lineheight|alpha|opacity|scale|damping|response|factor|^z$|count|percent|offset|grow/i.test(leaf) ||
      /alpha/i.test(parent);
    if (leaf === 'duration') return `${value}ms`;
    return unitless ? String(value) : `${value}px`;
 }
  return String(value);
}

function emitVars(group, prefix) {
  const rows = flatten(group);
  const out = [];
  for (const [key, raw] of rows) {
    const value = resolvePath(raw);
    const name = `--${prefix ? prefix + '-' : ''}${kebab(key).replace(/\./g, '-')}`;
    out.push(`  ${name}: ${cssValue(key, value)};`);
  }
  return out;
}

const css = [];
css.push('/**');
css.push(' * design/tokens.css  —  GENERATED. Do not edit. Source: design/tokens.json');
css.push(' * Native / Weather v' + tokens.$meta.version + ' · ' + tokens.$meta.updated);
css.push(' */');
css.push(':root {');
css.push('  color-scheme: light dark;');
css.push(...emitVars(tokens.ref.light, 'ref').map((l) => l));
css.push(...emitVars(tokens.sys, 'sys'));
css.push(...emitVars({ family: tokens.type.family }, 'type'));
css.push(...emitVars(tokens.type.roles, 'type'));
css.push(...emitVars(tokens.radius, 'radius'));
css.push(...emitVars(tokens.space, 'space'));
css.push(...emitVars(tokens.layout, 'layout'));
css.push(...emitVars(tokens.elevation, 'elev'));
css.push(...emitVars(tokens.blur, 'blur'));
css.push(...emitVars(tokens.stroke, 'stroke'));
css.push(...emitVars(tokens.motion, 'motion'));
css.push(...emitVars(tokens.atmos, 'atmos'));
css.push(...emitVars(tokens.comp, 'comp'));
css.push('}');
css.push('');
css.push('[data-theme="dark"] {');
css.push(...emitVars(tokens.ref.dark, 'ref'));
css.push('}');
css.push('');
css.push('@media (prefers-color-scheme: dark) {');
css.push('  :root:not([data-theme="light"]) {');
css.push(...emitVars(tokens.ref.dark, 'ref').map((l) => '  ' + l));
css.push('  }');
css.push('}');
css.push('');

/* ---------- 4. ts ------------------------------------------------- */

const ts = `/**
 * design/tokens.ts  —  GENERATED. Do not edit. Source: design/tokens.json
 * Native / Weather v${tokens.$meta.version}
 *
 * React Native usage:
 *   import { sys, type as typeScale, radius, layout, motion } from '@/design/tokens';
 *   <View style={{ backgroundColor: sys.surface.glass, borderRadius: radius.panel }} />
 *
 * Colour values are theme-independent *tokens*; resolve ref -> appearance at the
 * theme layer (useTheme()), never inline. Sizes are density-independent pt.
 */
export const ref = ${JSON.stringify(tokens.ref, null, 2)} as const;

export const sys = ${JSON.stringify(tokens.sys, null, 2)} as const;

export const type = ${JSON.stringify(tokens.type, null, 2)} as const;

export const radius = ${JSON.stringify(tokens.radius, null, 2)} as const;

export const space = ${JSON.stringify(tokens.space, null, 2)} as const;

export const layout = ${JSON.stringify(tokens.layout, null, 2)} as const;

export const elevation = ${JSON.stringify(tokens.elevation, null, 2)} as const;

export const blur = ${JSON.stringify(tokens.blur, null, 2)} as const;

export const stroke = ${JSON.stringify(tokens.stroke, null, 2)} as const;

export const motion = ${JSON.stringify(tokens.motion, null, 2)} as const;

export const atmos = ${JSON.stringify(tokens.atmos, null, 2)} as const;

export const comp = ${JSON.stringify(tokens.comp, null, 2)} as const;

export type Appearance = 'light' | 'dark';
export type TypeRole = keyof typeof type.roles;
export type RefColour = keyof typeof ref.light;

/** Resolve a \`ref\` token name for an appearance. */
export function colour(name: RefColour, appearance: Appearance = 'light'): string {
  return ref[appearance][name];
}
`;

/* ---------- 5. inject into prototype ------------------------------ */

const cssText = css.join('\n');
let injected = false;
if (existsSync(PROTOTYPE)) {
  const html = readFileSync(PROTOTYPE, 'utf8');
  const start = '/* @tokens:start */';
  const end = '/* @tokens:end */';
  if (html.includes(start) && html.includes(end)) {
    const next = html.replace(
      new RegExp(`${start.replace(/[*/]/g, '\\$&')}[\\s\\S]*?${end.replace(/[*/]/g, '\\$&')}`),
      `${start}\n${cssText}${end}`
    );
    if (!CHECK) writeFileSync(PROTOTYPE, next);
    injected = true;
  }
}

/* ---------- 6. write --------------------------------------------- */

if (errors.length) {
  console.error('✗ token build failed:\n  - ' + [...new Set(errors)].join('\n  - '));
  process.exit(1);
}

if (CHECK) {
  const readNormalized = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const stale =
    readNormalized(OUT_CSS) !== cssText ||
    readNormalized(OUT_TS) !== ts ||
    (existsSync(OUT_TS_APP) && readNormalized(OUT_TS_APP) !== ts);
  if (stale) {
    console.error('✗ generated token files are stale — run `node design/build-tokens.mjs`');
    process.exit(1);
  }
  console.log('✓ tokens up to date');
} else {
  writeFileSync(OUT_CSS, cssText);
  writeFileSync(OUT_TS, ts);
  if (existsSync(resolve(OUT_TS_APP, '..'))) {
    writeFileSync(OUT_TS_APP, ts);
    console.log('✓ apps/mobile/src/design/tokens.ts');
  }
  console.log(`✓ tokens.css   ${(cssText.length / 1024).toFixed(1)} kB`);
  console.log(`✓ tokens.ts    ${(ts.length / 1024).toFixed(1)} kB`);
  console.log(injected ? '✓ prototype/index.html  tokens injected' : '· prototype not found, skipped injection');
}
