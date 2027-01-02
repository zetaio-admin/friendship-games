// Structured content for the /games/<slug> rules, specs and strategy pages.
// Consumed by scripts/gen-seo-pages.mjs. Keep facts in sync with
// public/games/<id>/engine.js + content.js and src/billing.js.

const ALL_PASSES = 'Included in every pass — from the $0 Free First Night (up to 10 players) to the $19.99 Big Party Pass (up to 40).';
const SETUP = 'About 60 seconds on any TV; guests scan the QR code and join in ~15 seconds. No app, no account.';

export const GAMES = [
  {
    id: 'remove-one',
    slug: 'remove-one',
    title: 'Remove One',
    metaTitle: 'Remove One Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Remove One rules and strategy for 2–40 players (heats of 2–8): play two cards face down, secretly keep one, and score the lowest unique number on your TV and phones.',
    kicker: 'Game guide · Bluffing opener',
    h1: 'Remove One rules, strategy &amp; how to play on TV and phones',
    lead: 'Remove One is a fast bluffing card game for 2+ players: play two numbers face down, then secretly keep one and hope it is the lowest unique number left on the table. A full game runs 15–30 minutes on a shared TV with phones as private hands, which makes it the ideal first game of the night.',
    quickAnswer:
      'In Remove One, duplicate kept numbers are void and the lowest unique kept number scores its value in points plus a victory mark. Every game in Whisoo includes a 60-second TV briefing, so the table starts in under a minute without a moderator or printed rules.',
    schemaDescription:
      'Fast bluffing opener for 2+ players (heats of 2–8). Play two number cards face down, see the table, secretly keep one; duplicate numbers are void and the lowest unique kept number scores points plus a victory mark. 15–30 minutes.',
    genre: ['Party game', 'Bluffing', 'Card game'],
    minPlayers: 2,
    specs: [
      ['Players', '2+ in a room (heats of 2–8; up to 40 with Tournament Batches)'],
      ['Duration', '15–30 min (1, 2 or 3 deck cycles = 6, 12 or 18 rounds; 3 cycles is the full game)'],
      ['Best vibe', 'Fast, talkative opener — friends, family, warm-ups'],
      ['Setup time', SETUP],
      ['What you need', 'Any TV, laptop or projector + every player’s phone browser. No app, no cards.'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Remove One',
        directAnswer:
          'Each round has two decisions: which two cards to put down, and which one to keep after you see the whole table. Duplicate numbers cancel, so the winning move is often to dodge the popular number rather than play the lowest one.',
        html: `
<ol class="steps">
  <li><strong>Play two cards face down.</strong> Everyone holds one card of each number 1–8. Each round, secretly pick two available cards and lock them in.</li>
  <li><strong>See the table, then keep one.</strong> All pairs flip on the TV. Each player then secretly keeps one of their two cards and returns the other.</li>
  <li><strong>Score the lowest unique number.</strong> Any number kept by two or more players is void. The lowest number kept by exactly one player scores that number in points plus 1 victory mark. If every kept number is void, nobody scores.</li>
  <li><strong>Run checkpoints and add it up.</strong> Every 3 rounds the highest tally (points since the last checkpoint + 1 per victory mark held) is Safe and earns +2 toward the final score. After the last round, final score = card points + victory marks + 2 per checkpoint title. 1st–3rd place earn +4/+2/+1 game-night points; second-last and last lose −1/−2.</li>
</ol>
<h3>Card economy and timers</h3>
<ul>
  <li>The card you <strong>keep</strong> is used up until your deck resets. The card you <strong>return</strong> sits out the next round, then comes back.</li>
  <li>All 8 cards return after rounds 6, 12 and 18 (every 6 rounds). In the 6th round of a cycle only 2 cards remain, so the play is forced.</li>
  <li>Timeout default: if the play timer expires, your two lowest available cards are played; if the keep timer expires, the lower of the two cards you played is kept.</li>
</ul>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Remove One rewards card counting and patience more than low numbers. Track what is out of circulation, use mid-range cards while the table is busy, and remember that victory marks pay at every checkpoint.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Count the dead cards</h3>
    <p>The deck resets every 6 rounds. Round 6 is forced because only two cards remain in everyone’s hand — so rounds 4 and 5 are where you set up a unique low number, not where you gamble.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Play mid-range numbers early</h3>
    <p>1 is almost always contested and therefore void. Cards like 3–5 have far more room to be the lowest unique keep; save a low card for a round after the table has burned its high cards.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Play the checkpoints, not just the round</h3>
    <p>A victory mark counts +1 at every checkpoint and is worth +2 in the final score. Winning a round with a 6 or 7 can be worth more than a quiet 2 because the mark compounds.</p>
  </article>
</div>`,
      },
      {
        id: 'group-size',
        heading: 'Remove One for bigger groups',
        directAnswer:
          'Remove One plays best at 3–8 players at one table, but the same rules run for any group up to 40 through Tournament Batches. The TV deals players into heats of 2–8 and carries qualifiers into a Grand Final on one scoreboard.',
        html: `
<p>For example, a 25-player party splits into four qualifying heats of 6–7 players; the top three from each heat advance to a 12-player semifinal round (two heats of 6), and the top three from each reach a 6-player Grand Final. Every round is still the same fast two-card bluff.</p>
<p><a href="/for/large-groups">See how Tournament Batches work for 15–40 players →</a></p>`,
      },
    ],
    faqs: [
      [
        'How many players can play Remove One?',
        '2+ players in one room. Heats run 2–8 players each, and groups up to 40 are split automatically into Tournament Batches with a Grand Final.',
      ],
      [
        'How long does a game of Remove One take?',
        '15–30 minutes. Hosts choose 1, 2 or 3 deck cycles (6, 12 or 18 rounds); the 3-cycle game is the full default, while 1 cycle makes a quick opener of about 10–15 minutes.',
      ],
      [
        'What happens if two players keep the same number?',
        'That number is void for the round. The lowest number kept by exactly one player scores its value plus a victory mark; if every kept number is void, nobody scores.',
      ],
      [
        'Do players need cards or an app?',
        'No. Hands live on players’ phones in Safari or Chrome after scanning the TV QR code, and there is no download or account to create.',
      ],
      [
        'What is a checkpoint in Remove One?',
        'Every 3 rounds the player with the highest tally (round points since the last checkpoint + 1 per victory mark) is Safe and earns a +2 bonus toward their final score.',
      ],
    ],
    related: [
      { href: '/games/russian-roulette', title: 'Russian Roulette', desc: 'High-nerve elimination for 3–12 players.' },
      { href: '/games/time-auction', title: 'Time Auction', desc: 'Blind bidding with your own countdown clock.' },
      { href: '/for/mind-game-night', title: 'TV mind-game night at home', desc: 'A 3-game run-of-show for 7–40 friends.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Playlists and Tournament Batches math.' },
    ],
  },

  {
    id: 'russian-roulette',
    slug: 'russian-roulette',
    title: 'Russian Roulette',
    metaTitle: 'Russian Roulette Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Russian Roulette rules and strategy for 3–12 players: snake turns, open and secret cylinder moves, and clockwise firing. Peek, rotate or move live bullets before the host fires.',
    kicker: 'Game guide · Elimination strategy',
    h1: 'Russian Roulette rules, strategy &amp; how to play on TV and phones',
    lead: 'Russian Roulette is a high-nerve cylinder-strategy elimination game for 3–12 players. Before the host fires clockwise around the table, everyone takes two passes of open or secret moves — peeking chambers, rotating the cylinder, or sliding live bullets — and every extra move is settled against your game-night points.',
    quickAnswer:
      'The cylinder always has one chamber per surviving player, loaded with 2 live bullets at 6+ players and 1 bullet at 5 or fewer. The last player standing wins, and any extra moves you buy cost cumulative game points at settlement.',
    schemaDescription:
      'Cylinder-strategy elimination game for 3–12 players. Take snake turns to peek, rotate, or move live bullets openly or in secret before the host fires clockwise around the table; the last player standing wins. 15–30 minutes.',
    genre: ['Party game', 'Social deduction', 'Strategy'],
    minPlayers: 3,
    specs: [
      ['Players', '3–12 in a room (heats of 3–8; up to 40 with Tournament Batches)'],
      ['Duration', '15–30 min'],
      ['Best vibe', 'High-stakes late-night tension and table-wide bluffing'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones. No props, cards or toy gun required.'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Russian Roulette',
        directAnswer:
          'Each round has two phases: a snake turn order where players spend free and paid moves to change the cylinder, then a clockwise firing pass from seat #1 to #N. Where the live bullets end up — not just who sat where — decides who survives.',
        html: `
<ol class="steps">
  <li><strong>Draw seats and load the cylinder.</strong> Every player privately draws seat #1–#N around the central revolver. The cylinder has one chamber per survivor (A–H); Chamber A starts at seat #1. With 6+ alive, 2 live bullets are loaded (2 players eliminated per round); with 5 or fewer, 1 live bullet is loaded.</li>
  <li><strong>Take snake turns and make your moves.</strong> Turns run #1→#N and then immediately back #N→#1. Every round each survivor gets 1 free Open move and 1 free Secret move. You may also spend cumulative game-night points for extra moves: Extra Open costs 1 point, Extra Secret costs 2 points — and all spent points are deducted at the end so nobody knows who bought secret moves during play.</li>
  <li><strong>Pick one of three moves.</strong> <em>Peek Chambers</em> (2 chambers when 2 bullets are loaded, 1 when only 1 bullet is loaded), <em>Rotate Cylinder</em> one notch clockwise or anticlockwise, or <em>Move 1 Bullet</em> one step into a neighbouring chamber. Open moves are announced to the room; Secret moves show only on your phone, and the table hears only that you made a Secret move.</li>
  <li><strong>The host fires clockwise.</strong> After the #1→#N→#1 cycle finishes, the host starts firing from #1 to #N. Because of open and secret rotations, Chamber A may no longer point at #1. A blank click survives; a live chamber eliminates you. Survivors reload a smaller cylinder until the last player standing wins.</li>
</ol>
<p>Final ranking: last player standing, then reverse elimination order, then blank clicks survived, then seat number. Game-night payouts are 1st +4, 2nd +2, 3rd +1, second-last −1, last −2, with every extra move cost deducted at settlement.</p>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'The cylinder is information warfare: the table knows a Secret move happened but never which one. Bluff the uncertainty, use seat #1’s double turn, and budget points for a late secret rotation.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Bluff your Secret move</h3>
    <p>The table sees that you made a Secret move, never whether you peeked, rotated or slid a bullet. Let them panic over a secret peek that never happened.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Seat #1 moves first and last</h3>
    <p>Because pass 2 reverses #N→#1, Seat #1 has the final move right before firing begins. Save your Secret move for the return pass if you draw #1.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Secret peek → extra secret rotate</h3>
    <p>Have 2+ cumulative game points? Secretly peek your own chamber: if it is live, silently buy an Extra Secret Move (2 points) and rotate it onto a neighbour. The table never knows why you spent.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Russian Roulette?',
        '3–12 players in one room. Larger groups split into Tournament Batches with heats of 3–8, up to 40 players on the Big Party Pass.',
      ],
      [
        'Is there a real gun or prop?',
        'No. It is entirely a digital game on the TV and phones; the revolver, chambers and bullets are visual and managed by the server.',
      ],
      [
        'How is the cylinder loaded?',
        'One chamber per surviving player, labeled A–H, with Chamber A pointing at seat #1 at the start of each round. 6+ survivors load 2 live bullets; 5 or fewer load 1 live bullet.',
      ],
      [
        'What is the difference between Open and Secret moves?',
        'Open moves are announced publicly to the room. Secret moves show only on your phone, and the TV announces only that a Secret move was made — never whether it was a peek, rotation or bullet move.',
      ],
      [
        'How are final rankings decided?',
        'Last player standing first, then reverse elimination order, then blank clicks survived, then seat number. Extra Open and Secret move costs are deducted from game-night points at settlement.',
      ],
    ],
    related: [
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Hidden-role social deduction for 7+ players.' },
      { href: '/vs/blood-on-the-clocktower', title: 'Whisoo vs Blood on the Clocktower', desc: 'Hidden roles with no Storyteller required.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'How big groups play in heats.' },
    ],
  },

  {
    id: 'virus',
    slug: 'the-virus-game',
    title: 'The Virus Game',
    metaTitle: 'The Virus Game Rules, Roles & Strategy | Whisoo',
    metaDescription:
      'The Virus Game rules for 7+ players: secret Terrorists, Researchers, Journalist, Officer and Fanatic roles, how the virus spreads around the circle, and how to win the two-sample cure.',
    kicker: 'Game guide · Hidden-role deduction',
    h1: 'The Virus Game rules, roles &amp; strategy (TV + phones)',
    lead: 'The Virus Game is a hidden-role social deduction game for 7+ players. Secret Terrorists spread a virus along a circle of numbered seats while Citizens, Researchers, a Journalist, an Officer and a Fanatic use private phone actions, whisper across the room, and race to complete a two-sample cure.',
    quickAnswer:
      'Everyone gets a public seat number and a secret role on their phone. Citizens win by killing both Terrorists or completing the cure; Terrorists win when everyone except the secret antibody holder is dead. The TV is the only official source for infections, deaths and cure progress, and there is no in-app chat — all bluffing happens face to face.',
    schemaDescription:
      'Hidden-role social deduction for 7+ players. Secret Terrorists spread a virus along a circle of numbered seats while Citizens, Researchers, a Journalist, an Officer, and a Fanatic bluff, investigate, and race to complete a two-sample cure. 45–120 minutes.',
    genre: ['Party game', 'Social deduction', 'Bluffing'],
    minPlayers: 7,
    specs: [
      ['Players', '7+ in a room (heats of 7–12; up to 40 with Tournament Batches)'],
      ['Duration', '45–120 min (host sets round length from 10 to 60 minutes)'],
      ['Best vibe', 'Large groups that enjoy arguing, alliances and long cons'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + phones. No cards, moderator or printed role sheets.'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play The Virus Game',
        directAnswer:
          'The game runs in timed rounds. During each round everyone may use their private phone abilities at any moment while talking in the room; at round end the virus jumps one seat in each direction and the TV reveals what actually happened.',
        html: `
<ol class="steps">
  <li><strong>Deal roles and numbers.</strong> Each player gets a public number 1–N in a circle and a secret role: 2 Terrorists, Researchers, a Journalist, an Officer, a Fanatic in 9+ player games, and Ordinary Citizens (one secretly carries the antibodies). Role counts scale automatically with player count — for example, an 8-player table has 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer and 2 Ordinary Citizens.</li>
  <li><strong>Use private abilities during the round.</strong> On your phone: Terrorists share one Virus and each has a Bullet and an Antidote; Researchers run cure missions on the antibody holder; the Officer can shoot; the Journalist investigates; everyone can test and every player can seal one role guess per game.</li>
  <li><strong>The virus spreads on the circle.</strong> At each round’s end the infection jumps to neighbouring numbers (wrapping from #N to #1). An infected player dies two rounds later unless cured. The TV announces deaths, infected count and cure progress — never private roles or the antibody holder.</li>
  <li><strong>Win as a team.</strong> Citizens win when both Terrorists are dead or the two-sample cure is completed; Terrorists win when everyone except the antibody holder is dead (in an 8-player game, if round 7 ends with any Terrorist alive, they win). Sealed role guesses pay +2 to a correct guesser and −1 to the target; the least-guessed roles earn the +3 Secret Keeper bonus.</li>
</ol>
<h3>Roles at a glance</h3>
<ul>
  <li><strong>Terrorists (2):</strong> know each other, share one Virus per game, and each holds a Bullet and an Antidote.</li>
  <li><strong>Ordinary Citizens:</strong> no powers; one of them secretly carries the antibodies that Researchers need for the cure.</li>
  <li><strong>Researchers:</strong> run cure missions on the antibody holder to complete the two-sample cure.</li>
  <li><strong>Journalist:</strong> investigates a player each round for information only they see.</li>
  <li><strong>Officer:</strong> can shoot a suspected Terrorist, with points scaled to how early they do it.</li>
  <li><strong>Fanatic (9+ players):</strong> a neutral who wants to die and scores by timing their own elimination.</li>
</ul>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Win by separating verifiable TV facts from table claims. Learn the seat geometry, compare every public claim with the official cure and infection count, and treat your role as a secret asset because sealed guesses punish loose lips.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Learn the circle</h3>
    <p>Everyone’s number is public: if #4 is infected, #3 and #5 are next, then #2 and #6. Use the geometry to check whether someone’s claim about the spread is even possible.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Trust the TV, not the claims</h3>
    <p>Cure progress, deaths and the infected count are the only official truth. Nobody’s role claim can be verified while they are alive — anyone can claim to be the Officer, Journalist or a plain citizen.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Price every reveal</h3>
    <p>Each player can seal one role guess per game (+2 for a correct guess, −1 for the target) and the least-guessed roles earn +3. Share the minimum that gets you what you want, and never show your phone.</p>
  </article>
</div>`,
      },
      {
        id: 'group-size',
        heading: 'The Virus Game for bigger groups',
        directAnswer:
          'A single heat works best at 7–12 players; larger parties use Tournament Batches to advance qualifiers into a Grand Final on the same TV and scoreboard. The role table recalculates for every heat automatically.',
        html: `
<ul>
  <li><strong>16 players:</strong> two 8-player heats, top four from each advance, 8-player Grand Final.</li>
  <li><strong>24 players:</strong> two 12-player heats, six advance from each, 12-player Grand Final.</li>
  <li><strong>40 players:</strong> four 10-player heats (top five advance) → two 10-player semifinal heats (top five advance) → 10-player Grand Final.</li>
</ul>
<p>Waiting players see their live turn status on their phones, so nobody has to stand around wondering when they play next. <a href="/for/large-groups">See all large-group playlists →</a></p>`,
      },
    ],
    faqs: [
      [
        'How many players can play The Virus Game?',
        '7+ players in one room. A heat runs best at 7–12, and groups up to 40 can play a full tournament through automatic Tournament Batches with a Grand Final.',
      ],
      [
        'How long does The Virus Game take?',
        '45–120 minutes depending on the round length the host sets (from 10 to 60 minutes per round). The host can also end a round early.',
      ],
      [
        'What roles are in play?',
        'Two Terrorists, Researchers, one Journalist, one Officer, a Fanatic in 9+ player games, and Ordinary Citizens (one of whom secretly holds the antibodies). The exact counts scale automatically with player count.',
      ],
      [
        'Do players have to talk out loud?',
        'Yes — by design there is no in-app chat. Whispering, bluffing and reading faces across the room are the core of the game.',
      ],
      [
        'Is there a moderator or Storyteller?',
        'No. The TV runs the briefings, timers, virus spread, deaths, cure progress and scoring, so every player gets a secret role and plays.',
      ],
      [
        'How do sealed role guesses work?',
        'Each player can seal one guess per game on another living player. The TV announces only that a guess was made; guesses are revealed and scored at the end (+2 correct, −1 wrong for the guesser, −1 for a correctly guessed target), and the least-guessed roles earn the +3 Secret Keeper bonus.',
      ],
    ],
    related: [
      { href: '/for/mind-game-night', title: 'TV mind-game night at home', desc: 'Run The Virus Game, Time Auction and Gem Black Market in one night.' },
      { href: '/games/gem-black-market', title: 'Gem Black Market', desc: 'Forced swaps and secret partners for 8+ players.' },
      { href: '/vs/blood-on-the-clocktower', title: 'Whisoo vs Blood on the Clocktower', desc: 'Hidden-role deduction with no Storyteller.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Heats, advancement math and playlists.' },
    ],
  },

  {
    id: 'time-auction',
    slug: 'time-auction',
    title: 'Time Auction',
    metaTitle: 'Time Auction Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Time Auction rules for 2–40 players: bid seconds from your private clock in a blind all-pay auction for gemstone lots. Gem value = type × karat; longest hold wins, every second is spent.',
    kicker: 'Game guide · Blind bidding game',
    h1: 'Time Auction rules, strategy &amp; how to play on TV and phones',
    lead: 'Time Auction is a blind all-pay auction for 2+ players where the currency is your own countdown clock. Hold your phone button to bid seconds for gemstone lots; the longest hold wins the gem, and every second you held is gone whether you win or lose.',
    quickAnswer:
      'Each player starts with a private clock (10:00 by default) and can preview every gemstone token before any bidding begins. Gem value is type multiplier × karat — Gold ×2, Ruby ×3, Emerald ×4, Sapphire ×5, Diamond ×6 — and the player with the highest total gem value wins, not the player with the most tokens.',
    schemaDescription:
      'Blind all-pay auction for 2+ players. Hold your phone button to bid seconds from your private clock for gemstone lots; the longest hold wins the gem, and every second spent is gone whether you win or lose. 15–35 minutes.',
    genre: ['Party game', 'Bidding game', 'Strategy'],
    minPlayers: 2,
    specs: [
      ['Players', '2+ in a room (ideal heat 8, max 10; up to 40 with Tournament Batches)'],
      ['Duration', '15–35 min'],
      ['Best vibe', 'Tense, quiet, psychological bidding — works well for mixed groups'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Time Auction',
        directAnswer:
          'You are not bidding points — you are spending your own clock in an all-pay auction. Every lot resolves in seconds once all holds are locked in, and the final ranking is decided by the total value of the gemstones you won.',
        html: `
<ol class="steps">
  <li><strong>Preview the catalogue and get your clock.</strong> Every player starts with a private clock (10:00 default) and a secret tie-break draw. Before any bidding starts, your phone privately shows every gemstone token on auction — the auction order stays hidden.</li>
  <li><strong>Hold to bid.</strong> When a lot opens, press and hold HOLD TO BID. Your hold length is your bid; release to lock it in. One hold per lot, or tap Pass (0s). Once every player has released or passed, the lot resolves immediately without waiting for the timer.</li>
  <li><strong>The longest hold wins the gemstone.</strong> The longest positive bid wins the lot. Ties go to whoever has more time remaining after the bids, then to the lower secret draw. If nobody bids above 0, the lot is passed in. Every second you held is deducted from your clock immediately — win or lose.</li>
  <li><strong>Highest total gem value wins the night.</strong> Value = type multiplier × karat (Diamond 2K = 12, Emerald 4K = 16, Gold 6K = 12). After the last lot, players rank by total gem value, then remaining time, then secret draw. 1st–3rd place pay +4/+2/+1 game-night points; the bottom two lose −1/−2.</li>
</ol>
<h3>What the table sees</h3>
<ul>
  <li>The TV never shows who is holding or how long they have held — only that the bidding window is open, then every bid length and remaining clock at the reveal.</li>
  <li>Each lot has a 45-second bid window by default (the host can set up to 2 minutes), and your budget can never go below 0:00.</li>
  <li>At 0:00 you can no longer bid, but you keep every gemstone you already won.</li>
</ul>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Time Auction is budget math under pressure. Decide which high-value tokens deserve your seconds before the lot opens, protect your remaining-time tiebreaker, and respect that the best gemstones can appear at any moment.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Price value per second first</h3>
    <p>You cannot win many big gems with a 10-minute clock. Decide which two or three tokens are worth a long hold and let small lots pass — every second burned on a Copper 1 is missing from your Diamond bid.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Hold for the tiebreak too</h3>
    <p>Equal-length bids are broken by remaining time. A long hold that wins the lot can still cost you the endgame tiebreak; keeping a spare cushion matters when two players are close on total gem value.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Use the hidden order</h3>
    <p>Your phone shows the full catalogue before bidding, but not when each token appears. Budget around the best tokens you know exist and be ready to hold long when a high-karat Diamond or Emerald opens.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Time Auction?',
        '2+ players in one room. Tournament Batches run heats of up to 10 (ideal 8) and support groups up to 40 players.',
      ],
      [
        'How do you bid in Time Auction?',
        'Press and hold HOLD TO BID on your phone for as long as you want; the server measures the hold. Release to lock it in. Every second is spent even if you lose the lot.',
      ],
      [
        'What is a gemstone worth?',
        'Type multiplier × karat: Gold ×2, Ruby ×3, Emerald ×4, Sapphire ×5, Diamond ×6. Examples: Diamond 2K = 12 points, Emerald 4K = 16 points, Gold 6K = 12 points.',
      ],
      [
        'What happens when my clock reaches 0:00?',
        'You cannot bid on any more lots, but you keep every gemstone you already won. Each bid is clamped to your remaining time, so your budget never goes below zero.',
      ],
      [
        'How is a tie decided?',
        'The player with more time remaining after the bids wins; if they are still tied, the lower secret tie-break draw wins.',
      ],
    ],
    related: [
      { href: '/games/gem-black-market', title: 'Gem Black Market', desc: 'Trading, bombs and secret partners for 8+ players.' },
      { href: '/games/equation-high-low', title: 'Equation High-Low', desc: 'Poker-style betting meets quick math.' },
      { href: '/for/mind-game-night', title: 'TV mind-game night at home', desc: 'Where Time Auction fits in a 3-game night.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Playlists and heat sizes.' },
    ],
  },

  {
    id: 'equation-high-low',
    slug: 'equation-high-low',
    title: 'Equation High-Low',
    metaTitle: 'Equation High-Low Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Equation High-Low rules for 2–40 players: poker-style betting, four number cards, three operators and three targets — HIGH (20), LOW (1) or SWING (both) to sweep the pot.',
    kicker: 'Game guide · Math-poker betting',
    h1: 'Equation High-Low rules, strategy &amp; how to play (TV + phones)',
    lead: 'Equation High-Low is a math-poker showdown for 2+ players. Every hand you receive four number cards and three operators, bet across two streets, then secretly arrange an equation targeting 20 (High), 1 (Low), or both (Swing).',
    quickAnswer:
      'Everyone antes 1 chip and gets one hidden card plus one open card; after two betting streets you use all four numbers once and three distinct operators to get as close as possible to 20 or 1. High and Low each pay half the pot, while a Swing must build two separate equations and win both for 100% — miss one and it wins nothing.',
    schemaDescription:
      'Math-poker showdown for 2+ players. Bet across two streets, then arrange four number cards and three operators into an equation targeting 20 (High), 1 (Low), or both (Swing). 15–30 minutes.',
    genre: ['Party game', 'Betting game', 'Math game'],
    minPlayers: 2,
    specs: [
      ['Players', '2+ in a room (ideal heat 6, max 8; up to 40 with Tournament Batches)'],
      ['Duration', '15–30 min'],
      ['Best vibe', 'Competitive groups who like poker, numbers and pushing their luck'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Equation High-Low',
        directAnswer:
          'Each hand is a miniature poker game wrapped around one arithmetic puzzle. Bet with chips across two streets, then use the same four numbers and three operators to chase High, Low, or both with a Swing.',
        html: `
<ol class="steps">
  <li><strong>Ante and deal.</strong> Every active player posts a 1-chip ante and receives 1 Hidden card (on their phone) + 1 Open card (on the TV). Everyone starts each hand with +, − and ÷ operators.</li>
  <li><strong>Bet across two streets.</strong> Street 1 runs clockwise from the dealer’s left: check, bet/raise, call or fold. Then every contender receives 2 more open cards (4 numbers total) for the final betting round. If everyone else folds, the last player standing takes the pot without revealing their hidden card.</li>
  <li><strong>Build an equation and pick a target.</strong> Use all 4 number cards once and 3 distinct operators in the order <code>N1 op1 N2 op2 N3 op3 N4</code>, with standard order of operations (× and ÷ before + and −, left to right; division by zero is not allowed). Target <strong>HIGH</strong> (closest to 20, wins 50% of the pot), <strong>LOW</strong> (closest to 1, wins 50%), or <strong>SWING</strong> (two separate equations from the same 4 cards — win both for 100%, otherwise 0).</li>
  <li><strong>Resolve ties and count chips.</strong> Special draws add × (Multiply) to your operator pool, or √ to apply to one number card (√9 = 3) followed by a replacement number card so you always hold four numbers. Closer distance wins; ties break by card colour tier Gold &gt; Silver &gt; Bronze &gt; Dirt, then split evenly (odd chips carry to the next pot). After all hands, the highest chip count wins: 1st–3rd pay +4/+2/+1 game-night points, last two −1/−2.</li>
</ol>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Equation High-Low rewards reading your hidden card and knowing when a Swing is mathematically safe. Colour tiers and pot odds matter as much as raw arithmetic.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Swing only when both sides live</h3>
    <p>A Swing needs two legal equations from the same four cards. If one target is clearly out of reach, backing both risks winning nothing, while a single High or Low side still pays half the pot.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Track colour tiers for ties</h3>
    <p>Exact distance ties are common near 20 and 1. Gold beats Silver beats Bronze beats Dirt, so choosing a Gold 7 over a Silver 7 can be the difference between splitting the pot and taking it.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Value your hidden card</h3>
    <p>Opponents can see three of your numbers, never your hidden one. A hidden 0, 1 or 10 keeps both targets live and makes your final equation much harder to read.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Equation High-Low?',
        '2+ players in one room. Heats are ideally 6 and max 8, and Tournament Batches support groups up to 40 players.',
      ],
      [
        'How do you win a hand in Equation High-Low?',
        'Win the High half of the pot by getting closest to 20, win the Low half by getting closest to 1, or sweep the whole pot with a Swing that wins both sides.',
      ],
      [
        'What are the special cards?',
        'Drawing × adds multiplication to your operator pool; drawing √ lets you apply a square root to one number card (e.g. √9 = 3), and you immediately draw a replacement number card so you always hold four numbers.',
      ],
      [
        'What order of operations is used?',
        'Standard order: × and ÷ first, left to right, then + and −. Division by zero is not allowed.',
      ],
      [
        'How are ties broken?',
        'First by smaller distance to the target, then by card colour tier (Gold &gt; Silver &gt; Bronze &gt; Dirt), and finally the pot splits evenly with odd chips carried into the next hand.',
      ],
    ],
    related: [
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/games/time-auction', title: 'Time Auction', desc: 'Blind bidding with your own clock.' },
      { href: '/for/college-dorm-events', title: 'College & dorm events', desc: '90-minute floor program ideas.' },
      { href: '/vs/browser-party-games', title: 'Browser party games compared', desc: 'How Whisoo compares to Gartic Phone and more.' },
    ],
  },

  {
    id: 'hidden-word',
    slug: 'hidden-word',
    title: 'Hidden Word',
    metaTitle: 'Hidden Word Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Hidden Word rules for 2–40 players: give one-word clues until the AI similarity meter reaches 95%, then open a timed guessing window. Correct guesses +1; misses bank +2/+4/+6.',
    kicker: 'Game guide · Word-clue party game',
    h1: 'Hidden Word rules, strategy &amp; how to play on TV and phones',
    lead: 'Hidden Word is an AI-scored word game for 2+ players. On your turn you give one-word clues to a secret word until the similarity meter on the TV reaches 95%, which opens a timed guessing window for everyone else.',
    quickAnswer:
      'Every other player guesses simultaneously once a clue hits 95% — each correct guesser scores +1 and the turn ends. If nobody guesses, the clue-giver banks escalating bonuses of +2, then +4 extra, then +6 extra (12 total) and the same word continues.',
    schemaDescription:
      'AI-scored word game for 2+ players. Give one-word clues until an AI similarity meter reaches 95%, opening a timed simultaneous guessing window; misses bank escalating bonuses for the clue-giver. 20–45 minutes.',
    genre: ['Party game', 'Word game', 'Guessing game'],
    minPlayers: 2,
    specs: [
      ['Players', '2+ in a room (ideal heat 5, max 8; up to 40 with Tournament Batches)'],
      ['Duration', '20–45 min'],
      ['Best vibe', 'Creative, talkative groups; works across mixed vocabulary levels'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Hidden Word',
        directAnswer:
          'Hidden Word is a clue-giving game with a strict semantic finish line. The TV shows a live similarity gauge; you keep feeding one-word clues until it crosses 95%, then everyone else races to guess the secret word at the same time.',
        html: `
<ol class="steps">
  <li><strong>Draw turns and secret words.</strong> Players rotate in draw order #1→#N, and each gets a private hand of 2–5 secret words (the host sets the number of turns). On your turn, pick one word from your hand.</li>
  <li><strong>Give one-word clues.</strong> Type 1–3 plain-word clues; no repeats, and never include the hidden word. An AI scores every clue from 0–100% against the hidden word and shows the band on the TV.</li>
  <li><strong>Hit 95% to open guessing.</strong> Once a clue reaches 95% or higher, a timed guessing window opens for every other player, who submit guesses simultaneously. Exact words, simple plurals and collapsed compounds count. Each correct guesser scores +1, the clue-giver scores 0 for that stage, and the turn moves on.</li>
  <li><strong>Miss? Bank and go again.</strong> If nobody guesses, the clue-giver earns +2 for stage 1, +4 extra for stage 2 (6 total) and +6 extra for stage 3 (12 total), and the same word continues until someone guesses or stage 3 ends. Guessers with at least 1 point can spend 1 point for a second guess slot (max one per stage). Each clue stage allows 20 clues and a 10-minute clue clock by default; failing a stage costs the clue-giver −2 points.</li>
</ol>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'The 95% threshold rewards steady narrowing, not lucky leaps. Start broad to protect your escalation, then tighten once the guessing stages are worth more.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Climb the band, don’t leap</h3>
    <p>The meter rewards clues that narrow the category first (fruit → tropical → spiky). A clue that is too close can give the word away cheaply and end your turn before the bonuses grow.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Protect your escalation</h3>
    <p>A missed stage costs points only when the 20-clue limit or clock expires — a single low-scoring clue costs nothing. Use broad words while the clock is comfortable and save precise clues for stage 2 or 3.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Buy the second guess when it matters</h3>
    <p>Guessers can spend 1 point for a second guess slot in a guessing stage (once per stage). Spend it when the clue-giver is likely to bank a big bonus — not when you already know the word.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Hidden Word?',
        '2+ players in one room. Tournament Batches use heats of 2–8 (ideal 5) and support groups up to 40 players.',
      ],
      [
        'How does the AI score clues?',
        'Each clue is compared with the hidden word using a semantic similarity model and shown as a 0–100% score on the TV; 95% or higher opens the guessing window.',
      ],
      [
        'How many turns does each player get?',
        'The host sets 2, 3, 4 or 5 turns per player; each turn uses one word from that player’s private hand.',
      ],
      [
        'What if nobody guesses?',
        'The clue-giver banks +2 for stage 1, +4 extra for stage 2 (6 total) and +6 extra for stage 3 (12 total); after stage 3 the turn passes to the next player in draw order.',
      ],
      [
        'What happens if the clue clock runs out?',
        'If 20 clues pass without reaching 95% or the clue clock (10 minutes by default) expires, the clue-giver loses 2 points and the turn ends.',
      ],
    ],
    related: [
      { href: '/games/rules-race', title: 'Rules Race', desc: 'Board-race strategy where you write the rules.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/for/college-dorm-events', title: 'College & dorm events', desc: '90-minute floor program ideas.' },
      { href: '/vs/browser-party-games', title: 'Browser party games compared', desc: 'Gartic Phone, Codenames Online and more.' },
    ],
  },

  {
    id: 'rules-race',
    slug: 'rules-race',
    title: 'Rules Race',
    metaTitle: 'Rules Race Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Rules Race rules for 2–40 players: secretly draft a personal rule, roll the custom die (1, 1, 2, 3, PRISON, ESCAPE PRISON) and rewrite the public group rule at offices on the way to the finish.',
    kicker: 'Game guide · Board-race strategy',
    h1: 'Rules Race rules, strategy &amp; how to play on TV and phones',
    lead: 'Rules Race is a chaotic board-race strategy game for 2+ players. Everyone secretly sets a personal rule before the race and can rewrite the public group rule at offices on the TV track, so the rules change as fast as the dice do.',
    quickAnswer:
      'The custom die rolls 1, 1, 2, 3, PRISON or ESCAPE PRISON. After every roll the public group rule resolves first, then personal rules fire in seat order; the first to reach or pass the finish tile wins, and finish order pays +4/+2/+1 and −1/−2 game-night points.',
    schemaDescription:
      'Board-race strategy game for 2+ players. Secretly draft a personal rule, roll the custom die, trigger group and personal rules, and rewrite the shared group rule at offices on the way to the finish. 20–35 minutes.',
    genre: ['Party game', 'Board game', 'Strategy'],
    minPlayers: 2,
    specs: [
      ['Players', '2+ in a room (ideal heat 6, max 8; up to 40 with Tournament Batches)'],
      ['Duration', '20–35 min (20-tile track standard; 24, 28 or 32 tiles optional)'],
      ['Best vibe', 'Groups who love bending rules, light sabotage and loud reveals'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones. No board or physical dice to carry.'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Rules Race',
        directAnswer:
          'You are racing a token along a tile track while secretly writing the rules that move it. Every roll can trigger the shared group rule and any matching personal rules, and offices along the track let a racer rewrite the group rule for everyone.',
        html: `
<ol class="steps">
  <li><strong>Secretly draft your personal rule.</strong> Each phone shows 4 personal rule cards plus a “Build your own” option (choose who it watches, the trigger — rolling 1, 2, 3, prison, escape, office — and a helpful or sabotage effect). Set one rule in secret. Turn order is the number of letters in your rule: shorter rules act first, and ties break by seat draw.</li>
  <li><strong>Roll the custom die and move.</strong> The die has six faces: 1, 1, 2, 3, PRISON and ESCAPE PRISON. Numbers move forward; PRISON sends you to the prison cell (safe while still on START); ESCAPE PRISON frees you and lets you roll again immediately. Reach or pass the finish tile to finish.</li>
  <li><strong>Resolve rules in order.</strong> After every roll the public group rule fires first from #1→#n, then matching personal rules fire from #1→#n. Personal rules announce that a rule fired without revealing its text; if a personal rule conflicts with the group rule, the group rule wins.</li>
  <li><strong>Use offices and rule-change windows.</strong> Landing on one of the 3 offices by dice lets you choose an escape ticket, a bonus roll, or a new group rule. Every 3 rounds a rule-change window opens: everyone secretly swaps to a fresh card, a rule they built, or keeps their current rule. First to finish wins the race and the finish order pays out.</li>
</ol>
<h3>Prison and escape tickets</h3>
<ul>
  <li>While in prison you roll each turn as normal, but numbers do not move you and PRISON keeps you in; only ESCAPE PRISON — or spending an escape ticket before rolling — frees you, after which you roll again immediately.</li>
  <li>You can still collect escape tickets from rules while in prison.</li>
</ul>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Rules Race is won before the first die is rolled and at every office. Rule length sets turn order, escape tickets buy you out of the worst tiles, and group rules outrank everyone’s personal tricks.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Count letters before you lock in</h3>
    <p>Your rule’s length sets your place in the turn order, and shorter rules act first. A short rule can fire before a rival’s longer rule on the same roll — the difference between moving first and getting sabotaged first.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Keep an escape ticket for prison</h3>
    <p>Prison costs entire turns unless you roll ESCAPE PRISON or spend a ticket before rolling. Taking a ticket at an office is usually safer than a single bonus roll.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Use rule-change windows to break the leader</h3>
    <p>Group rules take precedence over personal rules. If someone is close to the finish, build or pick a group rule that retreats rollers, strips tickets or makes them miss a turn.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Rules Race?',
        '2+ players in one room. Heats are ideally 6 and max 8, and Tournament Batches support groups up to 40 players.',
      ],
      [
        'How long is a game of Rules Race?',
        '20–35 minutes on the standard 20-tile track. Hosts can choose a 20, 24, 28 or 32-tile race.',
      ],
      [
        'Can I change my personal rule during the race?',
        'Yes. Every 3 complete rounds a rule-change window opens and you can swap to a fresh card, build a new rule, or keep the one you have — nobody is told what you chose.',
      ],
      [
        'What do offices do?',
        'Landing on one of the 3 offices by dice roll gives one of three choices: gain an escape ticket, take a bonus roll immediately, or replace the shared group rule. Landing there via a rule gives no benefit.',
      ],
      [
        'What is on the die?',
        'The die has six faces: 1, 1, 2, 3, PRISON and ESCAPE PRISON.',
      ],
    ],
    related: [
      { href: '/games/hidden-word', title: 'Hidden Word', desc: 'AI-scored word-clue guessing game.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches and playlists.' },
      { href: '/for/board-game-cafes-and-coliving', title: 'Café & coliving nights', desc: 'Midweek zero-staff events.' },
    ],
  },

  {
    id: 'gem-black-market',
    slug: 'gem-black-market',
    title: 'Gem Black Market',
    metaTitle: 'Gem Black Market Rules, Strategy & How to Play | Whisoo',
    metaDescription:
      'Gem Black Market rules for 8+ players: two forced swap passes, gems and bombs, paid peeks at buyer slots, and a secret Manitto multiplier revealed at the end of the final round.',
    kicker: 'Game guide · Trading & betrayal',
    h1: 'Gem Black Market rules, strategy &amp; how to play (TV + phones)',
    lead: 'Gem Black Market is a dealmaking and forced-swap game for 8+ players. Every round is dealt fresh, two mandatory swap passes send gems and bombs around the table, and after the final round your score is multiplied by a secret ally’s total.',
    quickAnswer:
      'Every player holds one hidden card — a gem or a bomb — and must swap it twice each round, once clockwise and once in reverse. At reveal, gems score their value times the number of matching cards in the Buyers’ slot, bombs subtract their value, and a secret Manitto multiplies your total at the end.',
    schemaDescription:
      'Forced-swap trading game for 8+ players. Pass gems and bombs around the table in two mandatory swap passes, pay to peek at hidden buyer slots, then multiply your score by a secret ally’s total. 30–45 minutes.',
    genre: ['Party game', 'Trading game', 'Bluffing'],
    minPlayers: 8,
    specs: [
      ['Players', '8+ in a room (heats of 8–12; up to 40 with Tournament Batches)'],
      ['Duration', '30–45 min (2, 3 or 4 rounds; 3 rounds is standard)'],
      ['Best vibe', 'Big groups who enjoy negotiating, lying and dramatic final reveals'],
      ['Setup time', SETUP],
      ['What you need', 'Any big screen + players’ phones'],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Gem Black Market',
        directAnswer:
          'Each round is a short trading floor: everyone starts with one hidden card, two swap passes force you to trade it, and the reveal scores your card against the three Buyer slots. Do it three times, then the secret Manitto multiplier decides the night.',
        html: `
<ol class="steps">
  <li><strong>Deal and bid for first player.</strong> Each round is dealt fresh: one card per player, 3 cards in the Buyers’ slot and 1 in the trash. Gems are Copper, Silver, Gold and Diamond; the two bombs are −6 and −4. On a standard 9-player table the gem values run Copper 1, 1, 2, 2 · Silver 2, 3, 4 · Gold 4, 5 · Diamond 5, 6. Before Round 1 everyone secretly bids points to lead; the highest bid leads and pays their bid, while losing bids cost nothing.</li>
  <li><strong>Make two mandatory swap passes.</strong> In order from the first player, then in reverse, every player must swap their card with another player, a Buyers’ slot card, or the trash. Bombs can only be swapped with another player — and whenever someone takes a bomb out of your hand, you immediately gain +3 points.</li>
  <li><strong>Peek if you can afford it.</strong> During the swap passes you can pay points to peek at any hidden card in the Buyers’ slot or the trash; only you see the result on your phone. At reveal, each gem scores its value × the number of matching types in the Buyers’ slot; no matching buyer type scores 0; scoring with a Diamond adds +1 immediately; holding a bomb subtracts its value.</li>
  <li><strong>Face the Manitto multiplier.</strong> The next round’s leader is the player holding the −6 bomb (or the −4 if −6 is in the slot/trash, otherwise the previous leader stays first). After the final round each player’s total is multiplied by the total of a secret Manitto revealed at the end — partners stay secret from everyone. Highest final score wins; 1st–3rd pay +4/+2/+1 game-night points and the bottom two lose −1/−2.</li>
</ol>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Gem Black Market is a reading game with a forced clock. Value your card against the Buyers’ slot, weaponise the bomb-passing bonus, and remember that the Manitto multiplier makes every point double-edged.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Read the Buyers’ slot first</h3>
    <p>A Copper 2 is worth 2 alone, but 6 with three Copper buyers. A single cheap peek at the slot is often worth more than a blind swap.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Dump bombs — and bank the +3</h3>
    <p>Any player who takes a bomb from your hand gives you +3 points. Offer bombs to players who can absorb the hit or are already deep in the hole.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Every point is multiplied later</h3>
    <p>Your total is multiplied by a secret partner’s total at the end. A strong score can be wasted with a weak Manitto, and the −6 holder leads the next round — control of the swaps matters as much as your own card.</p>
  </article>
</div>`,
      },
    ],
    faqs: [
      [
        'How many players can play Gem Black Market?',
        '8+ players in one room. Heats run 8–12 players, and groups up to 40 can play through Tournament Batches.',
      ],
      [
        'How long does Gem Black Market take?',
        '30–45 minutes. Hosts choose 2, 3 or 4 rounds; 3 rounds is the standard game.',
      ],
      [
        'What do the cards do?',
        'Gems (Copper, Silver, Gold, Diamond) score their value × the number of matching types in the Buyers’ slot. Bombs (−6 and −4) subtract their value if you still hold one at reveal.',
      ],
      [
        'What is a Manitto?',
        'A secret partner assigned to every player. At the end, your own total is multiplied by your Manitto’s total, and the highest combined total wins.',
      ],
      [
        'Can I pass a bomb to the Buyers’ slot or the trash?',
        'No. Bombs can only be swapped with another player, and taking one out of a player’s hand gives that player +3 points.',
      ],
    ],
    related: [
      { href: '/for/mind-game-night', title: 'TV mind-game night at home', desc: 'Run it as the negotiation centrepiece.' },
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Hidden-role social deduction for 7+ players.' },
      { href: '/for/board-game-cafes-and-coliving', title: 'Café & coliving nights', desc: 'Midweek events for groups of 8–40.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches and group playlists.' },
    ],
  },

  {
    id: 'winning-streak-rps',
    slug: 'winning-streak-rps',
    title: 'Winning Streak: Rock Paper Scissors',
    metaTitle: 'Winning Streak: Rock Paper Scissors Rules & How to Play | Whisoo',
    metaDescription:
      'Winning Streak: Rock Paper Scissors rules and strategy for 5–40 players: step up in turn order, face every rival one by one, and chase the longest undefeated streak.',
    kicker: 'Winning Streak Series · Head-to-head gauntlet',
    h1: 'Winning Streak: Rock Paper Scissors rules, tiebreakers &amp; how to play',
    lead: 'Winning Streak: Rock Paper Scissors is the first edition in Whisoo’s Winning Streak Series for 5+ players. Every player steps into the spotlight in seat order to challenge every other player one by one — one loss ends your run, and the longest streak wins.',
    quickAnswer:
      'Starting with Seat #1 facing #2, #3, #4, #5 in order (then Seat #2 facing #1, #3, #4, #5 and so on), each win extends your streak and moves you immediately to the next rival. If 2 players tie for 1st they play a Best of 3; if 3 or more tie for 1st, those tied players run their own mini Winning Streak.',
    schemaDescription:
      'Winning Streak Series head-to-head gauntlet for 5+ players (heats of 5–8; up to 40 with Tournament Batches). Step up in turn order to challenge every rival one by one at Rock Paper Scissors. Longest undefeated streak wins, with Best-of-3 (2-way) or mini-streak (3+-way) tiebreakers. 15–25 minutes.',
    genre: ['Party game', 'Bluffing', 'Head-to-head'],
    minPlayers: 5,
    specs: [
      ['Players', '5+ in a room (heats of 5–8; up to 40 with Tournament Batches)'],
      ['Duration', '15–25 min (10s, 15s, 20s or 30s throw timer; 15s default)'],
      ['Series', 'Winning Streak Series — more head-to-head editions coming soon'],
      ['Best vibe', 'Loud, rapid-fire 1v1 showdowns — house parties, offsites, warmups'],
      ['Setup time', SETUP],
      ['Pass', ALL_PASSES],
    ],
    sections: [
      {
        id: 'how-to-play',
        heading: 'How to play Winning Streak: Rock Paper Scissors',
        directAnswer:
          'Every player gets one full gauntlet run as the Challenger in seat order. Both active players secretly pick Rock, Paper, or Scissors on their phones while the TV reveals both hands live to the room.',
        html: `
<ol class="steps">
  <li><strong>Draw your Gauntlet Seat.</strong> Before Round 1, everyone taps their phone to draw a secret seat number from #1 to #N. That number sets the Challenger order.</li>
  <li><strong>Run the gauntlet in order.</strong> Seat #1 starts and faces #2, #3, #4, #5… one by one. After Seat #1 finishes, Seat #2 steps up and faces #1, #3, #4, #5… until every player has taken a turn.</li>
  <li><strong>Win to advance, draw to rethrow, lose to stop.</strong> Rock crushes Scissors, Scissors cuts Paper, Paper covers Rock. A win adds +1 to your streak and moves you straight to the next rival. A draw replays immediately. One loss ends your run and locks in your streak.</li>
  <li><strong>Settle 1st-place ties dramatically.</strong> The longest streak takes 1st place and +4 ◆ Gems. If exactly 2 players tie for 1st, they face off in a sudden-death <strong>Best of 3</strong> (first to 2 wins). If 3 or more tie for 1st, only those tied players run their own mini <strong>Winning Streak</strong> against each other!</li>
</ol>`,
      },
      {
        id: 'strategy-tips',
        heading: '3 pro strategy tips',
        directAnswer:
          'Because the whole table watches every earlier clash on the TV, Winning Streak: Rock Paper Scissors turns classic RPS into a live pattern-reading mind game.',
        html: `
<div class="card-grid">
  <article class="info-card">
    <span class="card-num">1</span>
    <h3>Study opening throws on the TV</h3>
    <p>Most players have a comfort opener when they feel pressured as a Defender. Watch what #3 and #4 throw when defending early runs — then counter it on your turn.</p>
  </article>
  <article class="info-card">
    <span class="card-num">2</span>
    <h3>Switch after a draw</h3>
    <p>When both hands clash in a draw, an immediate rethrow puts both players on the clock. Many players reflexively repeat or shift one step — break your own habit deliberately.</p>
  </article>
  <article class="info-card">
    <span class="card-num">3</span>
    <h3>Play loose when defending</h3>
    <p>As a Defender you have nothing to lose except letting a rival pad their streak. Stopping a leader at 2 or 3 wins directly protects your own chance to win the table.</p>
  </article>
</div>`,
      },
      {
        id: 'tiebreakers',
        heading: 'How 1st-place tiebreakers work',
        directAnswer:
          'Winning Streak never settles 1st place with a coin flip. Two tied leaders always play a Best of 3, while three or more tied leaders drop into a dedicated mini Winning Streak.',
        html: `
<p>If two players finish with the same longest streak (for example, both reach 3 wins), the TV immediately switches to a <strong>Best of 3 Final</strong> with a live match scoreboard — first to 2 wins takes 1st place (+4 ◆ Gems) and the runner-up takes 2nd (+2 ◆ Gems).</p>
<p>If three or more players share the top streak, the other players move to the sidelines while only the tied leaders run a fresh <strong>Tiebreaker Winning Streak</strong> facing just each other. If two of them remain tied after that round, it funnels cleanly into a Best of 3.</p>`,
      },
    ],
    faqs: [
      [
        'How many players can play Winning Streak: Rock Paper Scissors?',
        '5 or more players in one room. Single-table heats run 5–8 players, and groups up to 40 split automatically into Tournament Batches with a Grand Final.',
      ],
      [
        'What order do players face each other?',
        'Everyone draws a seat (#1 to #N). Player #1 faces #2, #3, #4, #5… in order. Then Player #2 faces #1, #3, #4, #5… and so on until every player has had a run.',
      ],
      [
        'What happens on a draw in Rock Paper Scissors?',
        'A draw replays immediately between the same two players. Your streak does not increase and does not end until one player wins the clash.',
      ],
      [
        'How are ties for 1st place broken?',
        'If 2 players tie for 1st, they play a Best of 3 face-off (first to 2 wins). If 3 or more players tie for 1st, those tied players run their own mini Winning Streak against each other.',
      ],
      [
        'What is the Winning Streak Series?',
        'Winning Streak is an upcoming Whisoo series of head-to-head gauntlet games built around the same chain-your-streak and tiebreaker format, starting with Rock Paper Scissors.',
      ],
    ],
    related: [
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast two-card bluffing warmup for 2–40 players.' },
      { href: '/games/russian-roulette', title: 'Russian Roulette', desc: 'Cylinder deduction and bluffing for 3–12 players.' },
      { href: '/games/time-auction', title: 'Time Auction', desc: 'Blind all-pay clock bidding for 2–40 players.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches and group playlists.' },
    ],
  },
];
