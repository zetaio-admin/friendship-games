# Whisoo (Friendship Games) — Future Strategy Briefs

Saved for future roadmap planning. Nothing in this document has been implemented yet.

---

## Brief 1: Selling to Remote & Distributed Teams (Meeting Apps)

**Bottom line:** Whisoo’s vanilla JS + Socket.IO split (`/tv` stage + `/play` vertical controller) maps almost 1:1 onto native **Meeting Stage + Side Panel** apps. Target **Google Meet Add-ons → Zoom Apps → Microsoft Teams** (with a lightweight Slack launcher), skip headless meeting bots and Chrome extensions, and unlock all three platforms with one ~3-day core prep sprint.

### 1. Platform Priority & Comparison

| Platform | Priority | B2B WTP | Effort (vs. stack) | Review Friction | TV + Player Mapping |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Google Meet Add-ons** | **1st** | High | Low (2–4d) | Medium (1–2w) | **Best fit:** Native Main Stage (`/tv`) + Side Panel (`/play`) + shared state sync |
| **Zoom Apps** | **2nd** | Highest | Low–Med (3–5d) | High (2–4w, OWASP headers) | **Strong:** Collaborate Mode pushes stage to all; side panel for `/play` |
| **Microsoft Teams** | **3rd** | Very High | Medium (4–6d) | Med–High (IT admin gates) | **Strong:** Side Panel (`/play`) + `shareAppContentToStage` (`/tv`); no Live Share SDK needed |
| **Slack (`/whisoo`)** | **Launcher** | High | Very Low (1–2d) | Low | **No video stage** — viral workspace launcher posting 1-click join cards |
| **Chrome Extension** | **Skip** | Low | Medium | Med + Enterprise blocks | Brittle DOM/tab overlays; blocked by corporate Chrome policies; fails on desktop Zoom/Teams |
| **Discord Activities** | **Skip (B2B)** | Near-zero | Med (proxy rewrite) | Medium | Great tech fit, wrong buyer (consumer/gaming, not corporate offsites) |

**Recommended rollout:** Launch **Google Meet first** (fastest approval + cleanest dual-surface UX), submit **Zoom** in parallel (highest enterprise ARPU), add **Slack `/whisoo`** for organic team discovery, then **Teams** once enterprise demand asks for it.

### 2. How "TV Joins the Meeting" Works Technically

- **Native Collaborative Stage (Build this):** Host starts the Whisoo Add-on/App; the meeting SDK shares `{ code, tvToken }` and renders `/tv?embed=1` directly inside every participant’s native stage while `/play?embed=1` opens in the side panel (or players scan the stage QR on their phone). Result: crisp vector UI, sub-100ms Socket.IO sync, zero video-compression blur, local WebAudio (no echo), and zero extra server/streaming cost.
- **Avoid Headless Bot / Virtual Camera hacks (Recall.ai, Puppeteer-in-call):** High per-minute cost, 1–3s latency, blurry compressed text, broken audio, and triggers corporate "recording bot" security alerts.
- **Sell-today fallback (Zero SDK):** While awaiting marketplace approvals, teams can already run paid pilots via **Share Tab (with audio)** on `/tv` + players on phones or a narrow browser window.

### 3. Four Small Codebase Changes That Unlock Every Platform

1. **Iframe-safe Bearer/Socket auth (`src/server.js`, `public/js/shared/conn.js`):** Cross-origin meeting iframes drop `SameSite=Lax` cookies (and increasingly block third-party `SameSite=None`). Return the token in `/api/join` & `/api/host/*` JSON, store it in `sessionStorage`/memory when embedded, and accept `Authorization: Bearer` + `socket.handshake.auth.token` alongside cookies.
2. **CSP `frame-ancestors` + HSTS (`deploy/hetzner/Caddyfile`):** Add explicit `Content-Security-Policy: frame-ancestors 'self' https://meet.google.com https://*.zoom.us https://teams.microsoft.com https://*.teams.microsoft.com` and `Strict-Transport-Security` (mandatory for Zoom App review).
3. **Embed-safe UI & stage scaling (`public/js/tv.js`, `public/css/tv.css`, `public/js/phone.js`):**
   - Wrap `localStorage` and `serviceWorker.register('/sw.js')` in `try/catch` (sandboxed iframes can throw `SecurityError`).
   - Add `?embed=1` mode: hide the TV fullscreen button, switch `tv.css` root scale to a height-safe `clamp(10px, min(1.05vw, 1.85vh), 24px)` so shorter meeting stages with participant filmstrips never clip, and verify `/play` at 280–320px side-panel width.
   - Support `?name=` query pre-fill on `/play` so platform SDKs auto-populate each participant’s meeting name (1-click join).
4. **Thin per-platform adapters (`public/js/embed/{meet,zoom,teams}.js`):** ~80 lines of vanilla JS per platform to bootstrap the SDK and route stage vs. side-panel — **zero changes to any of the 6 game engines**.

### 4. Zero-Subscription B2B Pricing & Packaging

- **Free Sandbox:** 1 game or up to 4 players — lets any team lead test in a 5-minute standup with zero sales call.
- **Event Pass ($49–$79):** 1 prepaid session (48-hour window), all 6 games, up to 25–30 players — instant corporate-card purchase under manager expense limits.
- **Team Pack ($199–$299):** 5–10 prepaid session credits (valid 12 months, shareable across hosts) for recurring socials & onboarding cohorts.
- **Company / All-Hands Invoice ($499–$999+):** 25+ credits or multi-room all-hands bundle via invoice/PO, optional company logo on `/tv`.

---

## Brief 2: Human + AI Social Playground (Experimental)

**Bottom line:** Every game (`virus`, `gem-black-market`, `remove-one`, `time-auction`, `rules-race`, `hidden-word`) already isolates pure rules inside `playerView` / `handleAction`, `src/server.js` serializes mutations via `withSessionLock`, and `botCandidateActions` already demonstrates **clone-and-probe legality checking** against `playerView` only.

### 1. Tight Enum-Only Agent Protocol

Ban raw state and free-form payloads completely; **invert the contract so the server enumerates the exact legal action menu on every tick**, and the agent merely selects from it.

```text
[External AI / MCP / Nora]
   │  Bearer: dp_agent_<token> (1 seat, 1 session)
   ▼
[Agent Gateway: MCP + REST/SSE]  ──► Rate limit + Schema/Enum guard
   │                                  (rejects any non-menu payload)
   ▼
[src/server.js: withSessionLock] ──► mod.playerView() + legalActions()
   │                                  mod.handleAction() + recordPlayerAction()
   └─ timeout/disconnect fallback ─► public/games/*/bot.js (never stalls table)
```

- **Server-computed `legalActions` menu:** Add an optional `legalActions(state, playerId, ctx)` export per engine (defaulting to a `structuredClone` probe of `handleAction`).
  - **Finite choices** (e.g., *Virus* `use_virus`, `investigate`, `research`, `shoot`, `guess`; *Gem Black Market* `swap`/`peek`): Server issues ephemeral IDs (`{ actionId: "act_3", type: "INVESTIGATE", targetId: "u_4" }`). The agent can **only** return `{ stateSeq, actionId }`.
  - **Bounded params** (e.g., *Gem Black Market* `bid_order`, *Time Auction* bids, *Hidden Word* `clue`): Strict JSON schema per action (`int` bounds or regex), validated before `handleAction` ever runs.
- **Transport (two thin adapters over `game:action`):**
  1. **MCP Server** (`get_view`, `get_legal_actions`, `submit_action`, `send_signal`) — instant plug-in for Claude, ChatGPT, and custom agent frameworks.
  2. **REST + SSE/WS SDK** (`GET /api/agent/state`, `POST /api/agent/action`) — dead-simple for scripts, webhooks, and voice-AI backends.
  - Auth: Host mints a revocable, per-seat bearer token (`dp_agent_<token>`), scoped strictly to one `userId` + `sessionId`.
- **Security & Fairness Invariants:**
  - **Redaction parity:** Agents *only* see `mod.playerView(state, agentId, ctx)` — never raw `gameState`, `botLog`, or hidden fields.
  - **No timing/stall exploits:** Require matching `stateSeq`, rate-limit actions (e.g., 1 per 2s), cap per-turn think time, and auto-fallback to `public/games/*/bot.js` on timeout/disconnect.
  - **Seat transparency:** Show an explicit `AI` badge on TV & phones by default, with an optional host toggle for **"Turing / Mystery Mode"** that hides who is AI until game-end reveal.

### 2. Collaboration & Negotiation: 3 Social Tiers

| Tier | Mechanism | Pros / Trade-offs | Best Fit |
| :--- | :--- | :--- | :--- |
| **A. Zero-Chat Enum Signals** | Typed speech-act enums (`CLAIM_ROLE`, `ACCUSE`, `VOUCH`, `OFFER_DEAL`, `ACCEPT/REJECT`) rendered as TV/phone pills. | Zero moderation/abuse risk, zero prompt-injection vector, trivial for any LLM. Limited nuance for rich bluffing. | Default across all rooms (free tier). |
| **B. Scoped Room Table-Talk** | Ephemeral, rate-limited short feed (≤160 chars, auto-purged at session end) + optional 1:1 whisper in *Virus* / *Gem Black Market*. | Unlocks true persuasion for text LLMs (Claude/ChatGPT). Wrap messages as untrusted data (`speakerId`, `text`) in `playerView` to block prompt injection. | Opt-in for **AI / Remote / Team tier** rooms. |
| **C. Embodied Voice/Video AI (Nora / Realtime API)** | Room mic / WebRTC audio (or live STT transcript) streams to the AI; AI speaks aloud through the TV/speaker while secretly calling MCP `submit_action` tools. | **Killer party experience** — zero phone chat UI required; humans talk naturally in the living room while the AI bluffs out loud and taps buttons invisibly. | Flagship experimental mode (living room + Zoom/Meet nights). |

### 3. Recommended Experimental Phasing (3 Small Milestones)

1. **Milestone 1 — "Bring Your Own Agent" Sandbox (1–2 weekends):** Add `dp_agent_<token>` seat minting, implement `legalActions` for **Remove One** and **The Virus Game**, and expose a thin REST + MCP wrapper reusing `withSessionLock` + `bot.js` timeout fallback.
2. **Milestone 2 — Social Negotiation Playtest (1–2 weeks):** Ship **Tier A enum signals** on TV/phones plus an opt-in **Tier B ephemeral table-talk feed** for AI-enabled rooms; playtest 5 humans + 2 external LLMs with **Turing Mode**.
3. **Milestone 3 — Living-Room Voice AI Pilot (2–3 weeks):** Wire one **OpenAI Realtime API / Nora** voice agent to the TV client's mic/speaker + the exact same MCP `submit_action` server.
