// Game registry — one entry per game folder under public/games/<id>/.
// To add a game: create public/games/<id>/ with engine.js + player.js + tv.js (+ css/content),
// then import its engine here. Every game shares this server, TV picker, and Vercel deployment.
import virus from '../public/games/virus/engine.js';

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
