/**
 * Pluggable persistence layer.
 *
 * The default MemoryStore keeps every room and session in process memory for the
 * lifetime of the server — no external database, no setup. This is ideal for a
 * game night on a laptop (and for a single-instance Vercel Function while the
 * instance stays warm), but state is lost when the process/instance goes away.
 *
 * ── Adding a database ────────────────────────────────────────────────────────
 * Implement the same small interface and pass it to createAppServer({ store }):
 *
 *   const store = {
 *     // Rooms are plain JSON-serializable snapshots: { code, gameId, createdAt, tvToken,
 *     //   phase, options, gameState, players: [{ id, name, token, isHost, drawn, joinedAt }] }
 *     async getRoom(code)                -> snapshot | null
 *     async putRoom(snapshot)            -> void      (upsert by snapshot.code)
 *     async deleteRoom(code)             -> void
 *     async getPlayerSession(token)      -> { roomCode, playerId } | null
 *     async putPlayerSession(token, s)   -> void
 *     async deletePlayerSession(token)   -> void
 *     async getTvSession(token)          -> roomCode | null
 *     async putTvSession(token, roomCode)-> void
 *     async deleteTvSession(token)       -> void
 *   };
 *
 * For example a Redis adapter is ~20 lines: putRoom → SET room:<code> JSON,
 * putPlayerSession → SET session:p:<token> JSON, getTvSession → GET tv:<token>.
 * A Postgres adapter needs two tables (rooms, sessions) and upserts.
 *
 * Writes are issued through a per-room promise chain, so async stores keep the
 * latest state in order. On a cache miss the server rehydrates a live room from
 * store.getRoom() and reschedules its timer, so an existing game survives a
 * restart (with a database) or a cold start (if the store is shared).
 */
export class MemoryStore {
  constructor() {
    this.rooms = new Map();
    this.playerSessions = new Map();
    this.tvSessions = new Map();
  }

  async getRoom(code) {
    return this.rooms.get(code) ?? null;
  }

  async putRoom(snapshot) {
    this.rooms.set(snapshot.code, snapshot);
  }

  async deleteRoom(code) {
    this.rooms.delete(code);
  }

  async getPlayerSession(token) {
    return this.playerSessions.get(token) ?? null;
  }

  async putPlayerSession(token, session) {
    this.playerSessions.set(token, session);
  }

  async deletePlayerSession(token) {
    this.playerSessions.delete(token);
  }

  async getTvSession(token) {
    return this.tvSessions.get(token) ?? null;
  }

  async putTvSession(token, roomCode) {
    this.tvSessions.set(token, roomCode);
  }

  async deleteTvSession(token) {
    this.tvSessions.delete(token);
  }
}
