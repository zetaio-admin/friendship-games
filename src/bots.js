// Optional simulated-player brains for the Admin → Game tester (server-side only).
//
// To make a game testable from the admin console without real phones, add
// `public/games/<id>/bot.js` exporting `actions(view, ctx)` (see the contract in
// public/games/virus/bot.js) and register it below. Games without an entry can
// still be played normally — they just don't offer simulated players.
import virusBot from '../public/games/virus/bot.js';
import removeOneBot from '../public/games/remove-one/bot.js';
import hiddenWordBot from '../public/games/hidden-word/bot.js';
import rulesRaceBot from '../public/games/rules-race/bot.js';
import gemBlackMarketBot from '../public/games/gem-black-market/bot.js';
import timeAuctionBot from '../public/games/time-auction/bot.js';
import russianRouletteBot from '../public/games/russian-roulette/bot.js';
import equationHighLowBot from '../public/games/equation-high-low/bot.js';
import winningStreakRpsBot from '../public/games/winning-streak-rps/bot.js';

const bots = {
  virus: virusBot,
  'remove-one': removeOneBot,
  'hidden-word': hiddenWordBot,
  'rules-race': rulesRaceBot,
  'gem-black-market': gemBlackMarketBot,
  'time-auction': timeAuctionBot,
  'russian-roulette': russianRouletteBot,
  'equation-high-low': equationHighLowBot,
  'winning-streak-rps': winningStreakRpsBot,
};

export function getBot(gameId) {
  return bots[gameId] || null;
}

export function hasBot(gameId) {
  return !!getBot(gameId);
}
