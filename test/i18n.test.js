import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LANGS, normalizeLang } from '../public/js/shared/i18n.js';
import en from '../public/js/shared/locales/en.js';
import fr from '../public/js/shared/locales/fr.js';
import zh from '../public/js/shared/locales/zh.js';
import es from '../public/js/shared/locales/es.js';
import ko from '../public/js/shared/locales/ko.js';
import ja from '../public/js/shared/locales/ja.js';
import pt from '../public/js/shared/locales/pt.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const LOCALES = { en, fr, zh, es, ko, ja, pt };
const GAME_IDS = [
  'virus',
  'remove-one',
  'hidden-word',
  'rules-race',
  'gem-black-market',
  'time-auction',
  'russian-roulette',
  'equation-high-low',
  'winning-streak-rps',
];

test('normalizeLang maps browser locale variants cleanly to all 7 supported languages', () => {
  assert.equal(SUPPORTED_LANGS.length, 7);
  assert.equal(normalizeLang('en-US'), 'en');
  assert.equal(normalizeLang('fr-CA'), 'fr');
  assert.equal(normalizeLang('zh-CN'), 'zh');
  assert.equal(normalizeLang('zh_TW'), 'zh');
  assert.equal(normalizeLang('es-MX'), 'es');
  assert.equal(normalizeLang('ko-KR'), 'ko');
  assert.equal(normalizeLang('ja-JP'), 'ja');
  assert.equal(normalizeLang('pt-BR'), 'pt');
  assert.equal(normalizeLang('pt-PT'), 'pt');
  assert.equal(normalizeLang('xx-ZZ'), '');
});

test('all 7 locale modules include every required UI key and all 7 games', () => {
  const enKeys = Object.keys(en.keys);
  assert.ok(enKeys.length >= 40, 'expected full set of canonical UI keys');

  for (const [code, loc] of Object.entries(LOCALES)) {
    assert.equal(loc.meta?.code, code);
    for (const k of enKeys) {
      assert.equal(typeof loc.keys[k], 'string', `missing key ${k} in locale ${code}`);
      assert.ok(loc.keys[k].trim().length > 0, `empty key ${k} in locale ${code}`);
    }
    for (const gid of GAME_IDS) {
      const g = loc.games?.[gid];
      assert.ok(g && g.title && g.tagline && g.description, `missing game ${gid} in locale ${code}`);
    }
    if (code !== 'en') {
      assert.ok(Object.keys(loc.phrases || {}).length >= 80, `expected rich phrase map in ${code}`);
      assert.ok(Array.isArray(loc.patterns) && loc.patterns.length >= 4, `expected dynamic patterns in ${code}`);
    }
  }
});

test('Google Workspace Marketplace Store Listing i18n file has all 7 languages within field limits', () => {
  const md = fs.readFileSync(
    path.join(ROOT, 'docs', 'marketplaces', 'google-meet', 'GOOGLE-MEET-STORE-LISTING-I18N.md'),
    'utf8',
  );
  const sections = [...md.matchAll(
    /## \d+\. ([^\n]+)[\s\S]*?### Application name\n```text\n([^\n]+)\n```[\s\S]*?### Short description\n```text\n([^\n]+)\n```[\s\S]*?### Detailed description\n```text\n([\s\S]*?)\n```/g,
  )];
  assert.equal(sections.length, 7, 'expected 7 language sections in store listing doc');
  for (const [, lang, appName, shortDesc, longDesc] of sections) {
    assert.ok(appName.length >= 1 && appName.length <= 50, `${lang} app name exceeds 50 chars`);
    assert.ok(shortDesc.length >= 10 && shortDesc.length <= 80, `${lang} short description exceeds 80 chars (${shortDesc.length})`);
    assert.ok(longDesc.length >= 400 && longDesc.length <= 16000, `${lang} detailed description out of bounds`);
    assert.ok(longDesc.includes('https://whisoo.com/support'), `${lang} detailed description missing support URL`);
  }
});
