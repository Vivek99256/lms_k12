// Guards the HYBRID look (the first Chapter 1 video, project 1, rendered before any visual-style switch existed) so the Cinematic work can never change it.
// Static checks only: no browser, no rendering, a few seconds.
//
//   node scripts/hybrid-regression.mjs            run the static checks
//   node scripts/hybrid-regression.mjs --update   refresh the colour/font tokens and source hashes in qa/hybrid-reference/style-profile.json
//                                                 (only after the owner approved a Hybrid change)
//
// Checks: (1) the colour, font and layout tokens equal the reference, (2) no Hybrid style is ever compiled into 3D, (3) Hybrid files do not import the Cinematic
// character system, (4) the reference manifest has no 3D data. Source-file hashes are reported (informational only).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareManifest} from './direct.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ref = path.join(root, 'qa', 'hybrid-reference');
const HYBRID_STYLES = [undefined, 'animated_visual_explanation', 'diagram_whiteboard', 'hybrid_2d_3d', 'cinematic_video_explanation'];
const HASHED = ['src/templates', 'src/components', 'src/lib', 'src/motion'];

const update = process.argv.slice(2).includes('--update');

export function themeTokens() {
  const t = fs.readFileSync(path.join(root, 'src/lib/theme.ts'), 'utf8');
  const colours = [...t.matchAll(/^\s{2}(\w+): '(#[0-9A-Fa-f]{6})',?$/gm)].map((m) => `${m[1]}=${m[2]}`);
  const fonts = [...t.matchAll(/^export const (FONT_\w+) = (.+);$/gm)].map((m) => `${m[1]}=${m[2]}`);
  const layout = [...t.matchAll(/^export const (W|H|CAPTION_Y) = (\d+);/gm)].map((m) => `${m[1]}=${m[2]}`);
  return {colours, fonts, layout};
}

function hashFiles() {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(root, d), {withFileTypes: true})) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.(tsx?|css)$/.test(e.name)) out[rel] = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, rel))).digest('hex').slice(0, 16);
    }
  };
  HASHED.forEach(walk);
  return out;
}

function staticChecks(profile) {
  const problems = [];
  const manifest = JSON.parse(fs.readFileSync(path.join(ref, 'manifest.json'), 'utf8'));
  if ('visualStyle' in manifest) problems.push('The reference manifest must have no visualStyle (it is the original Chapter 1 manifest).');
  if (manifest.scenes.some((s) => s.scene3d || s.plan3d)) problems.push('The reference manifest contains 3D data.');
  const now = themeTokens();
  for (const k of ['colours', 'fonts', 'layout']) {
    if (JSON.stringify(now[k]) !== JSON.stringify(profile.theme[k])) problems.push(`Hybrid ${k} changed: expected ${profile.theme[k].join(', ')} but found ${now[k].join(', ')}.`);
  }
  // No style except the experimental 3D one may ever be compiled into 3D scenes; the plan data would otherwise turn a Hybrid video into a character video.
  for (const style of HYBRID_STYLES) {
    const m = {...manifest, visualStyle: style, scenes: manifest.scenes.map((s) => ({...s, plan3d: {id: s.id}}))};
    if (prepareManifest(m, root) !== m) problems.push(`prepareManifest changed a manifest with style ${style ?? '(none)'}: it must only touch cinematic_3d_experimental.`);
  }
  const offenders = [];
  const scan = (d) => {
    for (const e of fs.readdirSync(path.join(root, d), {withFileTypes: true})) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) scan(rel);
      else if (/\.tsx?$/.test(e.name) && /from\s+['"][^'"]*(cinematic3d|\/science\/)/.test(fs.readFileSync(path.join(root, rel), 'utf8'))) offenders.push(rel);
    }
  };
  ['src/templates', 'src/components', 'src/lib', 'src/motion', 'src/intro'].forEach(scan);
  if (offenders.length) problems.push(`Hybrid files import the Cinematic character system: ${offenders.join(', ')}.`);
  const hashes = hashFiles();
  const changed = Object.keys({...hashes, ...profile.files}).filter((f) => hashes[f] !== profile.files[f]);
  return {problems, changedFiles: changed};
}

function main() {
  const profilePath = path.join(ref, 'style-profile.json');
  if (update) {
    const profile = {
      about: 'The Hybrid reference: the first Chapter 1 video (project 1). Change it only with the owner\'s approval, then run --update.',
      createdAt: new Date().toISOString(), theme: themeTokens(), files: hashFiles(),
    };
    fs.writeFileSync(profilePath, JSON.stringify(profile, null, 1));
    console.log('UPDATED the Hybrid style profile (tokens and source hashes)');
    return 0;
  }
  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  const {problems, changedFiles} = staticChecks(profile);
  if (changedFiles.length) console.log(`INFO source files changed since the reference: ${changedFiles.join(', ')}`);
  if (problems.length) { problems.forEach((p) => console.log(`PROBLEM ${p}`)); console.log('HYBRID REGRESSION: FAILED'); return 1; }
  console.log('HYBRID REGRESSION: OK');
  return 0;
}

try { process.exit(main()); } catch (e) { console.error(`ERROR ${e && e.message ? e.message : e}`); process.exit(2); }
