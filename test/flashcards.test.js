import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { listGameMetas } from '../src/games.js';
import { GAME_FLASHCARDS, flashcardsForGame, gameExploreDetails, plainRulesHTML } from '../public/js/shared/flashcards.js';

const BANNED_JARGON = [
  /\bderangement\b/i,
  /\ball-pay\b/i,
  /\bprecedence\b/i,
  /\bmanitto\b/i,
  /\bkarat\b/i,
  /\bsemantic similarity\b/i,
  /\bcumulative\b/i,
  /\btelemetry\b/i,
];

function wordCount(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

describe('Pre-game How It Works visual flashcards', () => {
  it('covers every registered game with exactly 4 cards and authentic visual scenes', () => {
    const games = listGameMetas();
    assert.ok(games.length >= 8, `Expected at least 8 games, got ${games.length}`);
    for (const g of games) {
      const cards = flashcardsForGame(g.id);
      assert.ok(Array.isArray(cards), `Missing flashcards for game "${g.id}"`);
      assert.equal(cards.length, 4, `Game "${g.id}" should have 4 flashcards, got ${cards.length}`);
      for (const [idx, card] of cards.entries()) {
        assert.ok(card.tag && card.tag.length > 0, `${g.id}[${idx}] missing tag`);
        assert.ok(card.title && card.title.length > 0, `${g.id}[${idx}] missing title`);
        assert.ok(card.body && card.body.length > 0, `${g.id}[${idx}] missing body`);
        assert.ok(card.scene && card.scene.includes('fc-scene'), `${g.id}[${idx}] missing visual scene`);
      }
    }
  });

  it('keeps copy short, punchy, and free of technical jargon', () => {
    for (const [gameId, cards] of Object.entries(GAME_FLASHCARDS)) {
      for (const [idx, card] of cards.entries()) {
        const titleWords = wordCount(card.title);
        const bodyWords = wordCount(card.body);
        assert.ok(
          titleWords <= 8,
          `${gameId}[${idx}] title too long (${titleWords} words): "${card.title}"`,
        );
        assert.ok(
          bodyWords <= 24,
          `${gameId}[${idx}] body too long (${bodyWords} words): "${card.body}"`,
        );
        const text = `${card.title} ${card.body}`;
        for (const rx of BANNED_JARGON) {
          assert.doesNotMatch(
            text,
            rx,
            `${gameId}[${idx}] contains jargon matching ${rx}: "${text}"`,
          );
        }
      }
    }
  });

  it('provides plain-English intros, in-play notes, and detailed jargon-free full rules for every registered game', () => {
    const games = listGameMetas();
    for (const g of games) {
      const details = gameExploreDetails(g.id);
      assert.ok(details && details.intro && details.inPlay, `Missing explore details for "${g.id}"`);
      const rulesHtml = plainRulesHTML(g.id);
      assert.ok(rulesHtml.includes('plain-rule-sec'), `Missing plainRulesHTML sections for "${g.id}"`);
      assert.ok(rulesHtml.length >= 400, `Full rules for "${g.id}" should be detailed (>=400 chars)`);
      for (const rx of BANNED_JARGON) {
        assert.doesNotMatch(
          `${details.intro} ${details.inPlay} ${rulesHtml}`,
          rx,
          `Plain rules for "${g.id}" contain banned jargon ${rx}`,
        );
      }
    }
  });
});
