# Whisoo — Experience & UI/UX Constitution (TV, Phone & Host)

> Distilled from founder direction across Sessions 1–3. Every future redesign, theme unification (`/host`, `/play`, `/tv` → `ON-AIR STUDIO`), and new game module MUST follow these principles without regressing them.

---

## 1. Visual Tone: Mature Broadcast Clarity ("Kahoot UX × *The Devil's Plan* Set")
- **Mature dark-mode broadcast aesthetic (`ON-AIR STUDIO`):** Warm matte obsidian (`#0C0B0A`), crisp chalk ink (`#F4EFE4`), studio brass (`#E6A83A`), and semantic crimson (`#E03C31`).
- **Never** childish, casino/betting flashy, overly colorful, or generic purple AI SaaS.
- **Kahoot-level stage intuition:** At any instant, every person in the room immediately knows what stage the game is in and what happens next — zero visual overwhelm.

---

## 2. Strict Screen Separation ("Eyes Up on TV, Secrets Down on Phone")
- **TV (cast from host laptop) is the shared theater:**
  - Owns lobby player list, live scoreboard/standings, game boards, timers, loud announcements, and soundtracks (lobby, gameplay, elimination, victory).
  - Use **60–80% of the center stage** for the primary game moment (e.g., giant selected cards in *Remove One*, scaling gracefully with larger tables; clear board track with large faint Office & Finish icons in *Rules Race*; gemstone artwork, karat × type multiplier, and a general green bidding-open window in *Time Auction* — never showing individual hold durations that let opponents gauge hold time).
  - Eliminated/dead players must look **unmistakably faint/disabled** from across the living room.
  - Keep a **Public Info Log on the right side of the TV** (grouped by round, latest first) for deaths, research, and key public events.
- **Phone is minimal, private, and anti-peeping:**
  - **Decluttered by default:** Before a game starts, show a calm `"Waiting…"` state with clean buttons to open Rules / Role Tips — do **not** duplicate the TV's player list or full leaderboard on the phone.
  - **One primary job on screen:** Surface only what the player needs *right now* (e.g., in *Rules Race*, prioritize current tile position + personal rules over global rules; keep secondary info like full rules or the public log one clean tap away in a tab/sheet).
  - **Shoulder-surfing protection:** Hide locked choices on the phone (e.g., in *Remove One*, mask the 2 selected cards & locked pick once confirmed so neighbors can't peek).
  - **No URL snooping:** Bind player screens via secure cookies (`dp_user`), never guessable URLs.
  - **No in-app chat (core game nights):** Encourage players to physically whisper and scheme in the room — explain this explicitly in private Tips cards. *(Optional higher-tier chat is reserved strictly for experimental AI Agent Play later.)*

---

## 3. Action First, Drama Second
- **Show the move before the banner:** On TV, animate/display the action that just occurred (e.g., the die roll and tile landed on in *Rules Race*) *before* firing a full-screen announcement/finish alert so players never lose track of what happened.
- **Dramatic reveals & audio:** Eliminations, role reveals, and round outcomes should hit hard with large TV cards, clear phone alerts, and unmistakable sound effects.
- **Calibrated secrecy signals:**
  - Secret actions (e.g., Virus hidden actions) emit only a **faint side alert** on TV (*"Secret action performed"*).
  - Non-secret public actions (e.g., Role Guesses) clearly state **who was guessed** — never who guessed.
  - In *Time Auction*, privately show all auction gems at game start so players can budget time, while keeping **auction order hidden**.

---

## 4. Pacing & Onboarding
- **Host owns the rhythm:** Start Game and Start Next Round are always explicitly triggered by the host (in both live games and bot test sessions) so nobody gets outpaced.
- **Live role draw at start:** Draw roles when the game begins so the entire room locks in together.
- **Zero-knowledge onboarding:** Assume first-time players know nothing. Include clear pre-game briefings and private phone **Tips cards** (including when to hide or strategically reveal your identity).
- **Flexible player counts:** Support variable group sizes cleanly (no brittle fixed player counts).
