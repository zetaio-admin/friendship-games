#!/usr/bin/env node
// Packages a Microsoft Teams sideload/AppSource `.zip` bundle:
//   manifest.json + color.png (192x192) + outline.png (32x32)
// Usage:
//   node scripts/build-teams-package.mjs staging
//   node scripts/build-teams-package.mjs prod

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const envArg = (process.argv[2] || 'staging').toLowerCase();
if (!['staging', 'prod'].includes(envArg)) {
  console.error('Usage: node scripts/build-teams-package.mjs <staging|prod>');
  process.exit(1);
}

const manifestSrc = path.join(ROOT, 'deploy/teams', `manifest.${envArg}.json`);
const colorSrc = path.join(ROOT, 'public/icons/icon-192.png');
const outlineSrc = path.join(ROOT, 'public/icons/favicon-32.png');
const distDir = path.join(ROOT, 'deploy/teams/dist');
const tmpDir = path.join(distDir, `.tmp-${envArg}`);
const zipOut = path.join(distDir, `whisoo-teams-${envArg}.zip`);

for (const file of [manifestSrc, colorSrc, outlineSrc]) {
  if (!fs.existsSync(file)) {
    console.error(`Missing required file: ${file}`);
    process.exit(1);
  }
}

// Validate JSON before packaging
const manifest = JSON.parse(fs.readFileSync(manifestSrc, 'utf8'));
if (!manifest.id || !manifest.configurableTabs?.length) {
  console.error('Invalid Teams manifest: missing id or configurableTabs.');
  process.exit(1);
}

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });
fs.copyFileSync(manifestSrc, path.join(tmpDir, 'manifest.json'));
fs.copyFileSync(colorSrc, path.join(tmpDir, 'color.png'));
fs.copyFileSync(outlineSrc, path.join(tmpDir, 'outline.png'));
fs.rmSync(zipOut, { force: true });

execFileSync('zip', ['-j', '-q', zipOut, path.join(tmpDir, 'manifest.json'), path.join(tmpDir, 'color.png'), path.join(tmpDir, 'outline.png')]);
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`Built ${path.relative(ROOT, zipOut)} (${manifest.name.short}, manifest v${manifest.manifestVersion})`);
