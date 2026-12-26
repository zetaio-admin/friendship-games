# Hidden Word — S3 · Day 5

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 5 main match |
| **Players** | 6 in the show (5 survivors + a returning exile) → **2+ via rotating setters (no upper limit)** |
| **Tier** | B (show count < 8; scales naturally) |
| **Priority** | 6 — one of the purest TV + phone fits in the whole franchise |
| **Effort** | S–M (needs an embeddings API) |
| **Suggested id** | `hidden-word` |

## Premise
An AI-judged word-association game: a setter hides one common noun and feeds related nouns as clues; a similarity model rates each clue. Only when a clue gets close enough may the table guess — and if nobody gets it, the setter scores instead.

## Show rules (from the S03E11 transcript)
- Each setter gets an **envelope of 5 common nouns** (not proper nouns) and secretly chooses the **hidden word**.
- The setter gives **up to 10 clue words** (nouns) within a **15-minute** limit. Each clue is scored by an AI language model (semantic distance + contextual co-occurrence + relational structure) against the hidden word.
- Once a clue reaches **95%+**, no further clues are given (the table may now guess). If 10 clues pass without 95%, the highest-scoring clue is auto-revealed.
- **Guessing phase:** 5 minutes to write answers, revealed simultaneously. A player can spend **1 Piece** for one additional answer.
- **Scoring:** a correct guess = **1 point**. If nobody guesses, the **setter** scores **1 / 2 / 3 points** across up to 3 stages; **round 2 points are doubled** (two rounds total). The highest total ranks first (in the show, top score earned 4 Pieces).

## Party adaptation
- **Scoring threshold must be calibrated per embedding model** — the show's 95% is specific to their model. Pick an embedding model (e.g. an embeddings API using env vars) and calibrate a threshold from a test set of clue→target pairs (aim for the difficulty the show had: roughly the top 1–3% most similar words in a common-noun vocabulary). Put the chosen threshold in `optionDefs` (e.g. `threshold` default after calibration) and document it.
- **Scaling to 8+:** either
  - **two tables of 4–5 players** in one room, each with its own setter rotation and hidden word (independent scoring), or
  - **rotating setters:** 4–6 setters each take one word while the rest of the table guesses (more players just means more guessers; keep rounds short).
  The simplest build: one shared table, setters rotate through each player once or twice (configurable `rounds`), everyone else guesses each round.
- **TV:** big similarity gauge (0–100%), the clue ladder being built, hidden-word reveal, guess-table reveal, leaderboard. This is the star of the show.
- **Phone:** setter → hidden word + clue input + result of each clue (score only); guessers → clue history + answer input + optional extra-answer purchase (deduct 1 game point / Piece from your delta by `extraAnswerCost`).
- **Payout:** by cumulative Hidden Word points ranking: suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**; `winnerName` = top cumulative score; setter points feed the same total.

## Engine sketch
- Setup: pick a word list (common nouns, ~300–1000 entries); each round the setter receives 5 random nouns (one is the hidden word? In the show the setter *chooses* from the envelope; implement: setter sees 5 nouns and picks one, or we auto-pick 1 of 5 to keep pacing if the setter doesn't choose in time).
- State: `round`, `setterId`, `envelope[5]`, `hiddenWord` (server-only until reveal), `clues[{ word, score?, at }]`, `phase: 'clue' | 'guess' | 'reveal'`, `guesses[playerId] = [{ word, correct }]` (extra answers after spending), totals, timer per phase.
- Actions: setter `{ type:'choose_word', word }`, `{ type:'clue', word }`; guesser `{ type:'guess', word }`, `{ type:'buy_answer' }`.
- **Similarity service:** engine calls an injected `scorer(targetWord, clueWord) → 0..1` (default implementation uses the embeddings API via a server-side key; tests inject a fake scorer so all logic is deterministic). Cache embeddings of the word list. Reject non-noun/unknown words per the word list or accept anything and let the score speak.
- When a clue's score crosses the threshold (or after 10 clues), switch to the guess phase automatically; setter's clue is shown with its score. Guess phase: each guesser submits one answer; extra answers via `buy_answer`; if nobody is correct, the setter scores by stage (1/2/3; round 2 doubled).
- Result: cumulative scores → payout; `players[{ id, name, roundPoints, total, points }]`; `headline` = "<name> reads minds".
- Redaction: `hiddenWord` server-only until reveal; setter's phone gets the envelope + hidden word; other phones only see clues and the gauge.

## Build notes
- Latency: call the embedding API on the server when a clue is submitted (expect ~100–400 ms); keep the phone in a "checking…" state. Batch/cache target-word embeddings per round.
- Env vars on Vercel: e.g. `EMBEDDINGS_API_KEY` (+ provider URL/model); fall back to a small local synonym fallback only for dev/tests.
- Setter fairness: setters can't play guesser in their own round; everyone else can guess; make the order rotate.
- The exact model in the show is not public — document our model/threshold in the rules overlay.

## Test checklist
- Word choosing & envelope privacy; clue cap (10) and threshold trigger; stage point rules (1/2/3, round 2 doubled); guess simultaneous reveal; extra answer purchase & cost; cumulative scoring + payout; no hidden-word leakage in public/other-player views; fake scorer tests; socket test + browser QA of a mock-scorer game.

## ✅ Implemented (this repo)

Shipped as `public/games/hidden-word/` (`words.js`, `engine.js`, `content.js`, `player.js`, `player.css`, `tv.js`, `tv.css`) + `src/similarity.js`, registered in `src/games.js`.

- **Players:** 2+ with **rotating setters** (one shared table). The dealing phase draws a private setter position 1–N; setter order follows the draw. Every player takes one setter run with **5 given words** (an envelope of 5 common nouns) and works through all 5, one word-round at a time, choosing the order from their remaining given words. A setter's run ends after their 5th word — or early if they fail a clue stage; the next player in draw order then sets with a fresh envelope of 5. The game ends after every player's setter run (one pass, no round-2 multiplier).
- **Word flow (host-paced):** pick (configurable pick timer, default 40 s — 20/30/40/60/90/120 s; from remaining given words; timeout auto-picks) → clue stages (up to 3 stages per word) → guess (configurable, default 10 minutes / minimum 10 minutes — 10, 14 or 20 min; simultaneous lock-in; one extra slot purchasable for 1 point per guess phase) → result screen with the hidden word, answers, bank/penalty, waiting for the host's **Start next word** (or the next setter when a run ends).
- **Clue stage rules (v2 user tweaks):** the setter **must keep giving clues until a clue reaches 95%** (fixed threshold; no stop button, no auto-revealed word). Each stage allows **20 clues** and an overall clue clock (default **10 minutes**, configurable 4/6/10/14/20 min). A clue ≥95% opens guessing immediately. If 20 clues pass without 95%, the clock runs out, or the host forces the clue stage, the stage **fails**: setter **−2 points**, setter run ends (remaining given words forfeited), next player starts (word revealed on result screen).
- **Guess scoring & setter bank:** correct guessers **+1** (word ends; setter keeps any points already banked for that word). If nobody guesses correctly, the setter's bank for the word grows cumulatively by stage: **stage 1 → 1**, **stage 2 → previous ×2 = 2**, **stage 3 → previous ×3 = 6**. After stage 1 or 2 fails the **same word continues** into the next stage with a fresh clue stage (new 20-clue budget + clock); the setter must reach 95% again to reopen guessing. After stage 3 fails the setter has 6 and moves to their next given word. Final ranking pays 4/2/1/0…/−1/−2 minus 1 per extra answer bought.
- **AI score (`src/similarity.js`):** embeddings via any OpenAI-compatible `/embeddings` endpoint (Vercel AI Gateway `AI_GATEWAY_API_KEY`, OpenAI `OPENAI_API_KEY`, or `HIDDEN_WORD_EMBEDDINGS_*`), cosine similarity placed on a **percentile scale against a ~500-word common-noun reference vocabulary** (`words.js`) — 95% ≈ closer than 95% of common nouns; exact word = 100 (rejected as a clue), non-exact capped 99.9%. Cached in memory + warmed via `prepare(target)`. On no key/provider failure: keyless **WordNet relatedness** (Datamuse `ml=`, forward rank mapping ≈96.8 dropping ~1.15/rank, reverse capped 93.8) → **lexical** last resort (≤60%). Band colours: 90+ flame, 70–89 spot, 45–69 mint, 20–44 sky, <20 paper (always printed with the %).
- **UI:** TV focal = giant similarity gauge with threshold marker + band-coloured clue ladder + lock-in progress; showdown reveals for word start, every scored clue, guessing open, stage advance, word reveal and clue-stage failure (`bigReveal`); final payout board. Phone = stage bar + 5-step stepper + one task per step (given-word picker with run progress chips / hidden word + clue input + points note + score feedback / guess form + extra slot / reveal); sound/haptic cues only (big-reveal alerts stay on the TV — no blocking phone alert overlays); standings sheet, rules overlay, waiting slides. Word pool = 500 everyday common nouns (no rare/trick words).
- **Tests/QA:** `test/hidden-word-engine.test.js` (28, incl. host excludePlayer), `test/similarity.test.js` (15), `test/hidden-word-socket.test.js` (2, injected scorer through the real server); `npm run qa:hidden-word` browser QA with a scripted scorer (screenshots in `qa/hidden-word/`).
- **No bot brain yet:** Hidden Word is not in the admin test bench (`bots: false`); the server's async hook support works for future bot brains if added.

## Sources
- [S03E11 transcript — Hidden Word rules](https://scrapsfromtheloft.com/tv-series/the-devils-plan-s03e11-episode-11-transcript/)
- [devilsplan.jaehan.blog — Hidden Word](https://devilsplan.jaehan.blog/en/hidden-word)
- [Fan party adaptation: StevenGin/hidden-word](https://github.com/StevenGin/hidden-word)
- [Einverne — Hide a Word rules](https://games.einverne.info/en/g/hide-a-word/rules)
