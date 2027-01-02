// Game registry — one entry per game folder under public/games/<id>/.
// To add a game: create public/games/<id>/ with engine.js + player.js + tv.js (+ css/content),
// then import its engine here. Every game shares this server, TV picker, and Vercel deployment.
import virus from '../public/games/virus/engine.js';
import removeOne from '../public/games/remove-one/engine.js';
import hiddenWord from '../public/games/hidden-word/engine.js';
import rulesRace from '../public/games/rules-race/engine.js';
import gemBlackMarket from '../public/games/gem-black-market/engine.js';
import timeAuction from '../public/games/time-auction/engine.js';
import russianRoulette from '../public/games/russian-roulette/engine.js';
import equationHighLow from '../public/games/equation-high-low/engine.js';
import winningStreakRps from '../public/games/winning-streak-rps/engine.js';
import { hasBot } from './bots.js';

export const games = {
  [virus.meta.id]: virus,
  [removeOne.meta.id]: removeOne,
  [hiddenWord.meta.id]: hiddenWord,
  [rulesRace.meta.id]: rulesRace,
  [gemBlackMarket.meta.id]: gemBlackMarket,
  [timeAuction.meta.id]: timeAuction,
  [russianRoulette.meta.id]: russianRoulette,
  [equationHighLow.meta.id]: equationHighLow,
  [winningStreakRps.meta.id]: winningStreakRps,
};

export function getGame(id) {
  return games[id] ?? null;
}

export function listGameMetas() {
  return Object.values(games).map((g) => ({
    id: g.meta.id,
    title: g.meta.title,
    tagline: g.meta.tagline,
    description: g.meta.description,
    minPlayers: g.meta.minPlayers,
    maxPlayers: g.meta.maxPlayers,
    playersLabel: g.meta.playersLabel,
    durationLabel: g.meta.durationLabel,
    accent: g.meta.accent,
    series: g.meta.series || null,
    seriesTitle: g.meta.seriesTitle || null,
    tournament: g.meta.tournament || null,
    // Games with a registered public/games/<id>/bot.js brain can be run from
    // the admin test bench without real phones.
    bots: hasBot(g.meta.id),
  }));
}
