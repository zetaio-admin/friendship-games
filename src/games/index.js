// Game registry. Add new games here — each module exports a default object with:
//   meta, createGame, beginRound1, handleAction, handleHostAction, onTimer,
//   isEnded, publicView, playerView
// and ships client UIs at public/games/<id>/player.js and public/games/<id>/tv.js.
import virus from './virus/engine.js';

export const games = {
  [virus.meta.id]: virus,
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
  }));
}
