// Structured content for the /vs/* comparison pages and /for/* use-case pages.
// Consumed by scripts/gen-seo-pages.mjs. Competitor prices/features are
// public list prices checked January 2027 and carry a "verify current pricing"
// note on every page.

export const COMPARISON_PAGES = [
  {
    path: '/vs/jackbox',
    metaTitle: 'Whisoo vs Jackbox: Best Jackbox Alternative for 10–40 Players (2027)',
    metaDescription:
      'Honest comparison of Jackbox Party Packs vs Whisoo: price, player caps, installs, and game style. See when Jackbox is better and when Whisoo wins for 10–40 players on one TV.',
    kicker: 'Comparison · Jackbox alternative',
    h1: 'Whisoo vs Jackbox: which is better for a big game night?',
    lead: 'Jackbox Party Packs are the default comedy-and-drawing party game, while Whisoo is a browser TV stage for hidden-role bluffing and strategy for 2–40 players. Here is an honest side-by-side of price, player counts, setup, and the rooms where each one wins.',
    quickAnswer:
      'Choose Jackbox if your group wants silly drawing, trivia and comedy in packs of roughly 1–8 active players per game. Choose Whisoo if you want strategy, hidden roles and bluffing on one shared TV with 10–40 players, no installs, and a prepaid pass that includes every live game — starting free for up to 10 players.',
    sections: [
      {
        id: 'difference',
        heading: 'What is the difference between Jackbox and Whisoo?',
        html: `
<p class="direct-answer">Jackbox Party Packs are fixed collections of about five comedy, drawing, trivia and social-guessing games, sold one pack at a time for a device you already own. Whisoo is a browser TV stage for hidden-role bluffing and strategy: one shared screen, phones as private hands, and 2–40 players on one prepaid pass that includes every live game.</p>
<p>Both use phones as controllers and a big screen for the show, so the real difference is <strong>what the room is doing</strong>. Jackbox feeds prompts and jokes to the group; Whisoo hides roles, cards and bids on each phone so players have to whisper, lie, negotiate and read faces across the room.</p>`,
      },
      {
        id: 'compare',
        heading: 'Jackbox vs Whisoo at a glance',
        html: `
<p class="direct-answer">Jackbox wins on comedy, drawing and trivia packs for roughly 1–8 active players; Whisoo wins on strategy, hidden roles, large-group play and a single pass that includes every game. The table below compares the numbers that decide most game nights.</p>
<div class="table-wrap">
<table>
  <caption>Jackbox Party Packs vs Whisoo — checked January 2027; prices and features can change.</caption>
  <thead>
    <tr><th scope="col">Factor</th><th scope="col">Jackbox Party Packs</th><th scope="col" class="is-whisoo">Whisoo <span class="whisoo-tag">Browser TV stage</span></th></tr>
  </thead>
  <tbody>
    <tr><th scope="row">Price</th><td>About $29.99 per Party Pack (catalog $9.99–$29.99; each pack is a separate purchase)</td><td class="is-whisoo">$0 Free First Night (up to 10 players, 14 days) · $5.99 Game Night (12p) · $15.99 5-Night Bundle · $19.99 Big Party (up to 40p) · $69 Team · $99/90-day Venue</td></tr>
    <tr><th scope="row">Active players per game</th><td>Roughly 1–8 per game; some packs support up to 10 players, and select games add audience participants</td><td class="is-whisoo">2–40 players on one pass; automatic Tournament Batches split large rooms into heats and a Grand Final</td></tr>
    <tr><th scope="row">Where it runs</th><td>Host device (PC/Mac, console, Smart TV, Fire TV or similar) with the pack installed or streamed; players open jackbox.tv on their phones</td><td class="is-whisoo">Host opens the host link in any modern browser on a TV, laptop, projector or smart-TV browser; players scan the TV QR code and join in Safari or Chrome in about 15 seconds</td></tr>
    <tr><th scope="row">Player downloads</th><td>Players join free in a phone browser; no app</td><td class="is-whisoo">Players join free in a phone browser; no app, no guest account, no password</td></tr>
    <tr><th scope="row">Game style</th><td>Comedy, drawing, trivia, prompts and social guessing — five games per pack</td><td class="is-whisoo">Psychological bluffing, hidden roles, blind auctions, negotiation, board-race strategy and math-poker — all 8 live games included in every pass</td></tr>
    <tr><th scope="row">Room dynamic</th><td>Everyone reacts to prompts and shared jokes on the main screen</td><td class="is-whisoo">Secret roles, hands and bids live privately on phones; public reveals happen on the TV; no in-app chat, so the room negotiates and bluffs out loud</td></tr>
    <tr><th scope="row">Best for</th><td>Casual family and friend parties, kids and teens, groups under 10 who like silly prompts</td><td class="is-whisoo">Strategy-minded adults, 10–40 player parties, team offsites, campuses and venues, groups who like social deduction</td></tr>
    <tr><th scope="row">Free trial</th><td>No general free trial of paid packs (occasional demos and sales vary)</td><td class="is-whisoo">$0 Free First Night: every live game, up to 10 players, valid 14 days, no card required</td></tr>
    <tr><th scope="row">Time to start</th><td>Buy/install a pack, launch it on a device, explain the first game</td><td class="is-whisoo">Open a browser on the TV, scan the QR code (~15s), then a 4-card TV briefing teaches the first game in under 60 seconds</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Jackbox is a trademark of Jackbox Games, Inc. Whisoo is not affiliated with, endorsed by, or sponsored by Jackbox Games. Prices checked January 2027 — confirm current pricing on each vendor’s site.</p>`,
      },
      {
        id: 'when-jackbox',
        heading: 'When Jackbox is the better choice',
        html: `
<p class="direct-answer">Pick Jackbox when the goal is laughing at silly drawings, prompts and trivia rather than out-negotiating your friends. It is a polished comedy format with familiar named games and a large audience mode in select titles.</p>
<ul>
  <li><strong>Your group prefers comedy and drawing:</strong> Gartic Phone-style doodles, joke prompts, trivia and shouting answers.</li>
  <li><strong>You have fewer than 10 active players:</strong> a single ~$29.99 pack fits a table of 4–8 comfortably.</li>
  <li><strong>You already own a console or PC setup</strong> and like buying named packs one at a time.</li>
  <li><strong>You want audience modes</strong> for a large passive crowd in specific games.</li>
</ul>`,
      },
      {
        id: 'when-whisoo',
        heading: 'When Whisoo is the better choice',
        html: `
<p class="direct-answer">Pick Whisoo when everyone in the room needs to play at once, when the group wants strategy and bluffing instead of prompts, or when you want zero installs on any screen. One prepaid pass includes every live game and scales to 40 players with a single QR code.</p>
<ul>
  <li><strong>10–40 players:</strong> automatic Tournament Batches split big groups into heats and a Grand Final on one TV and scoreboard.</li>
  <li><strong>Strategy over comedy:</strong> hidden roles, blind auctions, forced swaps, negotiation and math-poker instead of drawing and prompts.</li>
  <li><strong>Zero friction:</strong> nothing to install on the TV, console or phones; guests scan once and are playing in about 15 seconds.</li>
  <li><strong>Events and venues:</strong> commercial keys include a PDF tax receipt, 24-hour rooms, printable QR table cards and a 60-minute Run-of-Show.</li>
  <li><strong>One pass, one library:</strong> every live game is included, with a cumulative scoreboard and a champion reveal at the end of the night.</li>
  <li><strong>Try it free:</strong> the $0 Free First Night covers up to 10 players for 14 days before you pay anything.</li>
</ul>`,
      },
      {
        id: 'price-math',
        heading: 'Price math: what a 20-player night actually costs',
        html: `
<p class="direct-answer">A single Jackbox Party Pack costs about $29.99 and includes five games for roughly 1–8 active players per game, so a 20-person party has to rotate players or use audience modes. Whisoo’s $19.99 Big Party Pass covers up to 40 players in one room for every live game, and the $0 Free First Night covers up to 10 players before you pay.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Night</th><th scope="col">Jackbox</th><th scope="col" class="is-whisoo">Whisoo</th></tr></thead>
  <tbody>
    <tr><th scope="row">8 friends, one night</th><td>~$29.99 for one Party Pack</td><td class="is-whisoo">$0 Free First Night (up to 10 players, 14 days) or $5.99 Game Night Pass</td></tr>
    <tr><th scope="row">12 friends, one night</th><td>~$29.99 per pack (active cap around 8 per game)</td><td class="is-whisoo">$5.99 Game Night Pass (up to 12 players, 12-hour room)</td></tr>
    <tr><th scope="row">12 friends, five nights</th><td>~$29.99 per pack; separate packs for variety</td><td class="is-whisoo">$15.99 5-Night Bundle = $3.20 per night (5 keys, up to 12 players each)</td></tr>
    <tr><th scope="row">20–40 people, one night</th><td>~$29.99 per pack; rotate players or use audience modes</td><td class="is-whisoo">$19.99 Big Party Pass (up to 40 players with Tournament Batches, 24-hour room)</td></tr>
    <tr><th scope="row">Recurring 20–40 person events</th><td>Additional packs for variety</td><td class="is-whisoo">$69 Team &amp; Offsite Pass (commercial, 365 days, PDF receipt) or $99 Venue &amp; Campus Season Pass (unlimited 40-player nights for 90 days)</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Only the host pays in Whisoo; friends always play free. Prices checked January 2027.</p>`,
      },
      {
        id: 'group-sizes',
        heading: 'Which Whisoo pass fits your group size?',
        html: `
<p class="direct-answer">Groups up to 10 start free; 11–12 need a $5.99 Game Night Pass; anything from 13 to 40 needs the $19.99 Big Party Pass for a single event, or a $69 Team Pass / $99 90-day Venue Pass for commercial and recurring hosting. Every pass unlocks the full live game library.</p>
<div class="table-wrap table-wrap--compact">
<table>
  <thead><tr><th scope="col">Group size</th><th scope="col">Best pass</th><th scope="col">Price</th><th scope="col">What you get</th></tr></thead>
  <tbody>
    <tr><th scope="row">2–10 players</th><td>Free First Night</td><td>$0</td><td>Every game, up to 10 players, 12-hour room, valid 14 days</td></tr>
    <tr><th scope="row">11–12 players</th><td>Game Night Pass</td><td>$5.99</td><td>1 single-use key, 12-hour room, valid 180 days</td></tr>
    <tr><th scope="row">11–12 players, recurring</th><td>5-Night Bundle</td><td>$15.99</td><td>5 shareable keys, valid 365 days (~$3.20/night)</td></tr>
    <tr><th scope="row">13–40 players, one night</th><td>Big Party Pass</td><td>$19.99</td><td>Up to 40 players with Tournament Batches, 24-hour room, valid 180 days</td></tr>
    <tr><th scope="row">13–40 coworkers, commercial</th><td>Team &amp; Offsite Pass</td><td>$69</td><td>24-hour room, valid 365 days, PDF tax receipt, 60-min Run-of-Show, printable QR table cards</td></tr>
    <tr><th scope="row">Recurring 40-player venue</th><td>Venue &amp; Campus Season</td><td>$99 / 90 days</td><td>Reusable commercial key, unlimited 40-player nights, 24-hour rooms, QR table cards, PDF receipt</td></tr>
  </tbody>
</table>
</div>`,
      },
    ],
    faqIntro:
      'The short version: both are browser-controller party games, but they serve different rooms. Here are the questions hosts ask most when comparing Jackbox and Whisoo.',
    faqs: [
      [
        'Is Whisoo a Jackbox alternative?',
        'Yes for strategy, bluffing and large groups: Whisoo runs hidden-role and negotiation games for 2–40 players on a shared TV. For silly drawing, trivia and comedy prompts, Jackbox Party Packs are the better fit.',
      ],
      [
        'How many players can Whisoo handle compared with Jackbox?',
        'Jackbox games generally support roughly 1–8 active players per game (some packs up to 10, with audience modes in select titles). Whisoo supports 2–40 players, using automatic Tournament Batches for larger rooms.',
      ],
      [
        'Is Whisoo cheaper than Jackbox?',
        'Whisoo starts free for up to 10 players, then costs $5.99 for a 12-player night or $19.99 for up to 40 players, with a $15.99 five-night bundle. A Jackbox Party Pack is about $29.99 per pack for roughly five games; which is cheaper depends on your group size and how often you play.',
      ],
      [
        'Do I need a console or PC to run Whisoo?',
        'No. Any TV, laptop or projector with a modern browser works — via HDMI, AirPlay, Chromecast, a smart-TV browser, or a projector. Players only need their phone browser.',
      ],
      [
        'Can we play Whisoo remotely over Zoom or Google Meet?',
        'Today you can screen-share the TV tab on Google Meet, Zoom or Teams while players join from their phones. Native Google Meet and Zoom apps are coming soon.',
      ],
      [
        'What if our group only wants drawing and comedy games?',
        'Use Jackbox or a free drawing game such as Gartic Phone. Whisoo deliberately focuses on bluffing, hidden roles, auctions and strategy rather than drawing or trivia.',
      ],
    ],
    related: [
      { href: '/vs/kahoot', title: 'Whisoo vs Kahoot!', desc: 'Team offsite game alternative for 8–40 coworkers.' },
      { href: '/vs/browser-party-games', title: 'Browser party games compared', desc: 'Gartic Phone, Codenames Online, Netgames.io, AirConsole.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Playlists and Tournament Batches math.' },
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'The flagship hidden-role game for 7+ players.' },
    ],
    disclaimer:
      'Jackbox is a trademark of Jackbox Games, Inc. Whisoo is not affiliated with, endorsed by, or sponsored by Jackbox Games, Inc. Prices and features were checked in January 2027 and may change.',
  },

  {
    path: '/vs/kahoot',
    metaTitle: 'Whisoo vs Kahoot! & Crowdpurr: Team Offsite Game Alternative (2027)',
    metaDescription:
      'Comparing Kahoot! and Crowdpurr pricing with Whisoo for in-person team offsites: $199 quiz events and $49.99/month trivia vs the $69 one-time Team & Offsite Pass for 40 coworkers.',
    kicker: 'Comparison · Kahoot alternative for adults',
    h1: 'Whisoo vs Kahoot! for corporate offsites and team building',
    lead: 'Kahoot! runs multiple-choice quizzes; Whisoo runs face-to-face bluffing and negotiation games for up to 40 coworkers. Compare event pricing, energy in the room, and setup for your next team social or offsite.',
    quickAnswer:
      'Choose Kahoot! if you need a quiz or training trivia event with 100+ participants answering silently on phones. Choose Whisoo if you want an in-person social game where 8–40 coworkers negotiate, bluff and talk face to face — a $69 one-time Team &amp; Offsite Pass covers up to 40 players with a PDF receipt and zero installs.',
    sections: [
      {
        id: 'difference',
        heading: 'What is the difference between Kahoot! and Whisoo?',
        html: `
<p class="direct-answer">Kahoot! is a quiz and presentation platform where players answer multiple-choice questions on their own phones while the questions show on a shared screen. Whisoo is a live social-game stage where phones hold secret roles and private bids while the TV runs a face-to-face bluffing game — no trivia knowledge required.</p>
<p>In practice, Kahoot! is an <em>assessment or trivia</em> format: fast, structured and mostly silent. Whisoo is a <em>social event</em> format: people argue, laugh, negotiate and make alliances across the table. Both are browser-based and phone-driven, so they sit side by side in an office IT environment.</p>`,
      },
      {
        id: 'compare',
        heading: 'Kahoot!, Crowdpurr and Whisoo at a glance',
        html: `
<p class="direct-answer">Kahoot! Event Standard is a one-time $199 quiz pass for up to 200 participants; Crowdpurr is a $49.99/month trivia platform for 100 participants; the Whisoo Team &amp; Offsite Pass is $69 one-time for up to 40 players with no subscription. They solve different jobs, so the table below compares the details that matter for an in-person team social.</p>
<div class="table-wrap">
<table>
  <caption>Prices checked January 2027; confirm current pricing and plan terms with each vendor.</caption>
  <thead>
    <tr><th scope="col">Factor</th><th scope="col">Kahoot! (Event)</th><th scope="col">Crowdpurr</th><th scope="col" class="is-whisoo">Whisoo Team &amp; Offsite <span class="whisoo-tag">$69 one-time</span></th></tr>
  </thead>
  <tbody>
    <tr><th scope="row">Typical event price</th><td>Event Standard listed at $199 (one-time, up to 200 participants, active 30 days); higher tiers up to $799 for larger audiences</td><td>Free plan (20 participants, 15 questions); paid plans from about $49.99/month for 100 participants, auto-renewing unless downgraded</td><td class="is-whisoo">$69 one-time for up to 40 players — no subscription, no per-seat fee</td></tr>
    <tr><th scope="row">Format</th><td>Multiple-choice quizzes, polls, word clouds and some open formats</td><td>Live trivia, bingo and audience polls</td><td class="is-whisoo">8 live bluffing and strategy games: hidden roles, auctions, forced swaps, negotiation, board-race strategy and math-poker</td></tr>
    <tr><th scope="row">Energy in the room</th><td>Players read the big screen and answer silently on phones; scoring rewards speed and accuracy</td><td>Trivia-night format; players answer silently on phones</td><td class="is-whisoo">Private cards and roles on phones, public reveals on the TV, no in-app chat — people negotiate and bluff face to face</td></tr>
    <tr><th scope="row">Knowledge required</th><td>Depends on the quiz you write</td><td>Depends on the trivia you write</td><td class="is-whisoo">None — every game is explained by 4 visual TV cards in under 60 seconds, with private tips on each phone</td></tr>
    <tr><th scope="row">Player cap</th><td>Up to 200 participants on Event Standard; higher tiers up to 5,000</td><td>20 on the free plan; 100+ on paid plans</td><td class="is-whisoo">Up to 40 coworkers with automatic Tournament Batches</td></tr>
    <tr><th scope="row">Room window</th><td>Event plan active for 30 days</td><td>Monthly subscription (auto-renews unless cancelled)</td><td class="is-whisoo">24-hour live room; key valid 365 days from purchase</td></tr>
    <tr><th scope="row">Setup</th><td>Write or pick a quiz, share the game PIN</td><td>Build a trivia game, share the join code</td><td class="is-whisoo">Open the host link on the conference-room TV, coworkers scan the QR code (~15s), 60-minute Run-of-Show included</td></tr>
    <tr><th scope="row">Commercial use &amp; receipt</th><td>Check current plan terms; commercial-use rights can be tier-dependent</td><td>Subscription terms apply</td><td class="is-whisoo">Commercial host key included with an instant Gumroad PDF tax receipt</td></tr>
    <tr><th scope="row">Best for</th><td>Training, classrooms, town halls, large trivia</td><td>Pub-style trivia and live quiz events</td><td class="is-whisoo">In-person team socials, offsites and company game nights for 8–40 coworkers</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Kahoot! and Crowdpurr are trademarks of their respective owners. Whisoo is not affiliated with, endorsed by, or sponsored by either company.</p>`,
      },
      {
        id: 'when-kahoot',
        heading: 'When Kahoot! is the better choice',
        html: `
<p class="direct-answer">Kahoot! is the right tool when the goal is knowledge, trivia or polling at scale — especially with remote or 100+ participant audiences. Keep it for training, all-hands quizzes and structured assessments.</p>
<ul>
  <li><strong>You need a quiz or assessment</strong> with right and wrong answers, points and a leaderboard.</li>
  <li><strong>You have 100+ participants</strong> attending from wherever they are; Event Standard supports up to 200 and higher tiers go much larger.</li>
  <li><strong>You want polls, word clouds or training modules</strong> rather than a social game.</li>
  <li><strong>Your audience expects trivia</strong> and enjoys shouting answers at a screen.</li>
</ul>`,
      },
      {
        id: 'when-whisoo',
        heading: 'When Whisoo is the better choice',
        html: `
<p class="direct-answer">Whisoo is built for the in-person part of a team social: a group of 8–40 coworkers in one room who need to talk, laugh and work the room together. The $69 Team &amp; Offsite Pass covers the whole event, includes a receipt for expenses and needs no IT installs.</p>
<ul>
  <li><strong>In-person, face-to-face energy:</strong> no trivia knowledge needed; the game is negotiation, bluffing and reading people.</li>
  <li><strong>Non-cringe icebreaking:</strong> remove the awkward “share a fun fact” round — people naturally talk while trying to win.</li>
  <li><strong>Budget certainty:</strong> $69 one-time for up to 40 coworkers versus a $199 quiz event or a recurring monthly subscription.</li>
  <li><strong>Expense-friendly:</strong> commercial key with an instant PDF tax receipt, valid 365 days, plus a 24-hour room window.</li>
  <li><strong>Zero friction:</strong> any conference-room TV or laptop, phones in Safari or Chrome, no app installs, no accounts, no SSO.</li>
  <li><strong>Everything included:</strong> all 8 live games, the 60-minute Run-of-Show guide and printable QR table cards.</li>
</ul>`,
      },
      {
        id: 'cost',
        heading: 'What a 40-person offsite actually costs',
        html: `
<p class="direct-answer">For 40 coworkers, Kahoot!’s Event Standard one-time pass is listed at $199, Crowdpurr’s paid plan starts around $49.99 per month, and the Whisoo Team &amp; Offsite Pass is $69 once. Whisoo is not a quiz replacement, but it is the least expensive of the three for a one-off social game with 40 players — and it includes a commercial receipt.</p>
<div class="table-wrap table-wrap--compact">
<table>
  <thead><tr><th scope="col">Option</th><th scope="col">Cost for a 40-person event</th><th scope="col">What it’s for</th></tr></thead>
  <tbody>
    <tr><th scope="row">Kahoot! Event Standard</th><td>~$199 one-time (up to 200 participants, active 30 days)</td><td>Quiz or training event</td></tr>
    <tr><th scope="row">Crowdpurr (paid plan)</th><td>~$49.99/month (100 participants, auto-renewing unless downgraded)</td><td>Live trivia</td></tr>
    <tr><th scope="row">Whisoo Team &amp; Offsite Pass</th><td class="is-whisoo">$69 one-time (up to 40 players, 24-hour room, valid 365 days, PDF receipt)</td><td>Face-to-face bluffing and strategy social</td></tr>
    <tr><th scope="row">Whisoo Free First Night</th><td>$0 (up to 10 players, 14 days) — ideal for a test with the organizing team</td><td>Try before you buy</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Prices checked January 2027; verify with each vendor. Whisoo passes are prepaid in USD via Gumroad, with VAT shown at checkout.</p>`,
      },
      {
        id: 'run-of-show',
        heading: 'The 60-minute offsite run-of-show',
        html: `
<p class="direct-answer">A 40-person Whisoo offsite fits comfortably in 60 minutes if you keep rounds short and play two games. The TV teaches the rules, the room joins by QR code, and the host just keeps things moving.</p>
<ol class="steps">
  <li><strong>0:00–0:05 · Set up the TV and join.</strong> Plug a laptop into the conference-room TV or cast the host link. Up to 40 coworkers scan the QR code on screen (about 15 seconds each, so 1–2 minutes total).</li>
  <li><strong>0:05–0:10 · TV briefing.</strong> Four visual cards explain the first game in under 60 seconds; everyone also enters a secret Winning Phrase on their phone.</li>
  <li><strong>0:10–0:25 · Warm-up: Remove One.</strong> Fast bluffing for any table size; it gets everyone talking before the bigger game.</li>
  <li><strong>0:25–0:55 · Main event: The Virus Game or Gem Black Market.</strong> For 20–40 people, the TV splits the room into heats automatically. Keep The Virus Game rounds to 10–15 minutes for an office slot.</li>
  <li><strong>0:55–1:00 · Podium and wrap.</strong> Press End Session to reveal the winner’s secret Winning Phrase on the TV with confetti and the victory theme — then head back to work.</li>
</ol>
<p>The <strong>$69 Team &amp; Offsite Pass</strong> includes a printable 60-minute Run-of-Show PDF, printable QR table cards and a 24-hour room window. <a href="/?kit=1">Email yourself the Host Kit</a> or <a href="/?plan=team#pricing">buy the Team Pass</a>.</p>`,
      },
    ],
    faqIntro:
      'These are the questions HR and office managers ask when comparing a quiz platform with a face-to-face team game. Prices were checked in January 2027 — verify current vendor pricing before purchasing.',
    faqs: [
      [
        'Is Whisoo a Kahoot! alternative?',
        'For team socials, offsites and icebreaking, yes — Whisoo gives 8–40 coworkers a face-to-face bluffing and strategy game. For quizzes, training assessments or polling, Kahoot! is the right tool.',
      ],
      [
        'How much does Whisoo cost for 40 coworkers?',
        'The $69 Team & Offsite Pass covers up to 40 coworkers for a 24-hour room, is valid for 365 days, includes a commercial license, a PDF tax receipt and the 60-minute Run-of-Show. You can test with up to 10 players for $0 first.',
      ],
      [
        'Do we need IT whitelisting or app installs?',
        'No app store installs, browser extensions, SSO or accounts are needed. The host opens the Whisoo site on a conference-room TV or laptop, and coworkers join by scanning the QR code in Safari or Chrome over normal web access.',
      ],
      [
        'Can we expense it?',
        'Yes. The Team & Offsite Pass and Venue & Campus Season Pass are commercial keys and come with an instant Gumroad PDF tax receipt. Whisoo is prepaid in USD, with VAT shown at checkout.',
      ],
      [
        'Will non-gamers understand the rules?',
        'Yes. Every game opens with four visual TV briefing cards that teach it in under 60 seconds, and each phone carries private strategy tips. Start with Remove One to warm up the room.',
      ],
      [
        'Does Whisoo work for remote teams on Zoom or Google Meet?',
        'In-person is the sweet spot. For distributed teams today you can screen-share the TV tab on Google Meet, Zoom or Teams while everyone joins from their phones; native Meet and Zoom apps are coming soon.',
      ],
    ],
    related: [
      { href: '/for/team-offsites', title: 'Team offsites & company socials', desc: 'The full $69 Team & Offsite Pass playbook.' },
      { href: '/vs/jackbox', title: 'Whisoo vs Jackbox', desc: 'Comedy party packs vs strategy and bluffing.' },
      { href: '/vs/blood-on-the-clocktower', title: 'Whisoo vs Blood on the Clocktower', desc: 'Hidden roles with no Storyteller.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'How Tournament Batches keep 40 people playing.' },
    ],
    disclaimer:
      'Kahoot! and Crowdpurr are trademarks of their respective owners. Whisoo is not affiliated with, endorsed by, or sponsored by Kahoot! or Crowdpurr. Prices and features were checked in January 2027 and may change.',
  },

  {
    path: '/vs/blood-on-the-clocktower',
    metaTitle: 'Whisoo vs Blood on the Clocktower: Social Deduction Without a Storyteller (2027)',
    metaDescription:
      'Blood on the Clocktower vs Whisoo: a $150 Storyteller-run tabletop box compared with Whisoo’s automated hidden-role game for 7–40 players, no Storyteller and 15-second phone join.',
    kicker: 'Comparison · Games like Blood on the Clocktower',
    h1: 'Whisoo vs Blood on the Clocktower: social deduction with no Storyteller',
    lead: 'Blood on the Clocktower is a premium in-person social deduction event with 99 characters and a human Storyteller. Whisoo’s The Virus Game delivers TV-run hidden-role deduction for 7+ players with no moderator, no prep, and a 15-second phone join.',
    quickAnswer:
      'Choose Blood on the Clocktower if you want a deep tabletop event with a dedicated Storyteller, a ~$150 box and 20–40 minutes of teaching. Choose Whisoo if you want hidden-role deduction tonight with no Storyteller, no rulebook reading, QR-code join in about 15 seconds and automatic rounds on the TV — plus seven other live games in the same pass.',
    sections: [
      {
        id: 'without-storyteller',
        heading: 'Can you play Blood on the Clocktower without a Storyteller?',
        html: `
<p class="direct-answer">Blood on the Clocktower officially needs a human Storyteller to run each night, wake players, arbitrate abilities and manage the Grimoire. Whisoo does not replace the Blood on the Clocktower box — instead, its flagship hidden-role game, The Virus Game, is designed from the ground up to let the TV automate the moderator so every person at the table gets a secret role and plays.</p>
<p>If what you love is <em>hidden roles, misinformation and arguing about who is lying</em>, The Virus Game scratches the same itch with zero setup and no Storyteller. If you want Blood on the Clocktower’s 99-character depth and the tactile Grimoire night phase, the box remains the better event.</p>`,
      },
      {
        id: 'compare',
        heading: 'Blood on the Clocktower vs Whisoo at a glance',
        html: `
<p class="direct-answer">Blood on the Clocktower is a ~$150 reusable tabletop box for 5–20 players plus a Storyteller; Whisoo is a prepaid browser service starting free for 10 players, with The Virus Game for 7+ players and automatic Tournament Batches up to 40. The biggest operational difference is that Whisoo needs no human moderator.</p>
<div class="table-wrap">
<table>
  <caption>Blood on the Clocktower vs Whisoo — prices and details checked January 2027.</caption>
  <thead>
    <tr><th scope="col">Factor</th><th scope="col">Blood on the Clocktower</th><th scope="col" class="is-whisoo">Whisoo <span class="whisoo-tag">No Storyteller needed</span></th></tr>
  </thead>
  <tbody>
    <tr><th scope="row">Price</th><td>About $150 for the retail box (MSRP around $170; street prices ~$135–$155); one purchase, reusable forever</td><td class="is-whisoo">$0 Free First Night (up to 10 players, 14 days) · $5.99 Game Night (12p) · $19.99 Big Party (up to 40p) · $69 Team · $99/90-day Venue</td></tr>
    <tr><th scope="row">Players</th><td>5–20 players plus 1 Storyteller (so 6–21 people)</td><td class="is-whisoo">The Virus Game: 7+ players (heats 7–12; up to 40 with Tournament Batches). Across the library: 2–40 players</td></tr>
    <tr><th scope="row">Moderator</th><td>A human Storyteller is required to run the night, wake players, arbitrate abilities and track the Grimoire</td><td class="is-whisoo">None — the TV runs briefings, timers, roles, virus spread, deaths, cure progress and scoring; every player gets a secret role</td></tr>
    <tr><th scope="row">Teach time</th><td>Commonly 20–40 minutes before the first game, plus character sheets</td><td class="is-whisoo">Under 60 seconds with 4 visual TV cards, plus private tips on each phone</td></tr>
    <tr><th scope="row">Setup</th><td>Box, Grimoire, tokens, character sheets and a quiet room for the night phase</td><td class="is-whisoo">Any TV/laptop/projector + phones; guests scan a QR code and join in ~15 seconds</td></tr>
    <tr><th scope="row">Session length</th><td>About 30–120 minutes per game</td><td class="is-whisoo">The Virus Game 45–120 min (host sets round length 10–60 min); other live games 15–45 min</td></tr>
    <tr><th scope="row">Content depth</th><td>99 characters, many scripts and a rich recurring group meta</td><td class="is-whisoo">The Virus Game has 6 role types that scale automatically, plus sealed role guesses and the Secret Keeper bonus; the pass adds 7 other live games</td></tr>
    <tr><th scope="row">Remote play</th><td>In-person by design</td><td class="is-whisoo">In-person TV stage; over video, screen-share the TV tab on Google Meet, Zoom or Teams today while native apps finish review</td></tr>
    <tr><th scope="row">Best for</th><td>Tabletop groups who love a dedicated Storyteller and deep scripted deduction</td><td class="is-whisoo">Groups of 7–40 who want hidden-role deduction tonight with zero prep and no moderator</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Blood on the Clocktower is published by The Pandemonium Institute. Whisoo is not affiliated with, endorsed by, or sponsored by The Pandemonium Institute.</p>`,
      },
      {
        id: 'shared-dna',
        heading: 'What The Virus Game shares with Blood on the Clocktower',
        html: `
<p class="direct-answer">Both games are about hidden teams, private information and convincing a room that you are telling the truth. The Virus Game turns those ideas into a phone-driven circle where the TV acts as the neutral narrator.</p>
<ul>
  <li><strong>Hidden roles with asymmetric knowledge:</strong> two secret Terrorists know each other while everyone else — including the secret antibody holder — must work out who to trust.</li>
  <li><strong>Private actions on phones:</strong> investigating, shooting, testing, spreading the virus or running a cure mission all happen privately on your phone, much like waking roles at night.</li>
  <li><strong>Misinformation is allowed and expected:</strong> nobody’s role claim can be verified while they are alive, and sealing a role guess is a real gamble (+2 for a correct guess, −1 for you if you are the target).</li>
  <li><strong>Eliminations and shifting power:</strong> infected players die two rounds later unless cured, and the Official TV record of deaths and cure progress is the only truth to argue from.</li>
  <li><strong>Large-group support:</strong> Tournament Batches let 16–40 people play the same hidden-role format in heats with a Grand Final.</li>
</ul>`,
      },
      {
        id: 'when-botc',
        heading: 'Where Blood on the Clocktower is still the better pick',
        html: `
<p class="direct-answer">Blood on the Clocktower is the deeper tabletop experience, and for small groups with a willing Storyteller it is hard to beat. Be honest with your group: if you want 99 characters, intricate scripts and a physical Grimoire event, buy the box.</p>
<ul>
  <li><strong>You have 5–6 players:</strong> Blood on the Clocktower supports 5+ players, while The Virus Game starts at 7 (Whisoo’s Russian Roulette covers 3–12 but is not a hidden-role game).</li>
  <li><strong>You love the tactile tabletop night:</strong> the Grimoire, tokens, whispering and a dedicated Storyteller are part of the charm.</li>
  <li><strong>You want deep scripted roles:</strong> 99 characters and a long-term group meta offer more variety than a single 6-role hidden-role game.</li>
  <li><strong>One purchase forever:</strong> a ~$150 box has no per-night pass and is reused for years.</li>
</ul>`,
      },
      {
        id: 'when-whisoo',
        heading: 'Where Whisoo wins',
        html: `
<p class="direct-answer">Whisoo wins when nobody wants to moderate, when the group is too big for one table, or when you want to play tonight without reading a rulebook. The TV carries the moderator’s job, the learning curve is under a minute, and the $0 trial lets a group test the format before paying.</p>
<ul>
  <li><strong>No Storyteller:</strong> the TV runs roles, timers, the circle of numbers, the virus spread, deaths, cure progress and scoring, so everyone plays.</li>
  <li><strong>Ready in a minute:</strong> 4 visual TV cards replace a 20–40 minute teach; guests scan a QR code and join in about 15 seconds.</li>
  <li><strong>Scales to 40 players:</strong> The Virus Game runs heats of 7–12 and advances qualifiers to a Grand Final on the same TV and scoreboard.</li>
  <li><strong>More than one game:</strong> the same pass includes 8 live games — from fast bluffing (Remove One) to auctions (Time Auction) and negotiation (Gem Black Market).</li>
  <li><strong>Low commitment:</strong> free for up to 10 players, then $5.99 for a night or $19.99 for up to 40.</li>
</ul>`,
      },
      {
        id: 'cost-per-night',
        heading: 'Cost per night for a recurring group',
        html: `
<p class="direct-answer">A Blood on the Clocktower box is about $150 once and is reusable forever, though it also needs a willing Storyteller every session. Whisoo is free for the first night (up to 10 players), $3.20 per night on the 5-Night Bundle, or $99 for unlimited 40-player nights across 90 days on the Venue &amp; Campus Season Pass.</p>
<div class="table-wrap table-wrap--compact">
<table>
  <thead><tr><th scope="col">Option</th><th scope="col">Upfront</th><th scope="col">Per-night math</th><th scope="col">Notes</th></tr></thead>
  <tbody>
    <tr><th scope="row">Blood on the Clocktower</th><td>~$150 box</td><td>~$150 ÷ nights played (reusable forever)</td><td>Plus a human Storyteller’s time and prep each session</td></tr>
    <tr><th scope="row">Whisoo Free First Night</th><td>$0</td><td>$0 for one 12-hour room</td><td>Up to 10 players, valid 14 days, every game</td></tr>
    <tr><th scope="row">Whisoo 5-Night Bundle</th><td>$15.99</td><td>$3.20 per night</td><td>Up to 12 players per room, 5 shareable keys, valid 365 days</td></tr>
    <tr><th scope="row">Whisoo Venue &amp; Campus Season</th><td>$99 / 90 days</td><td>Unlimited nights across 90 days</td><td>Up to 40 players per 24-hour room with Tournament Batches</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Whisoo is prepaid in USD via Gumroad; VAT is shown at checkout. Verified January 2027.</p>`,
      },
    ],
    faqIntro:
      'These are the questions hidden-role fans ask when comparing Blood on the Clocktower with Whisoo’s The Virus Game. Whisoo is an independent product and is not a licensed adaptation of Blood on the Clocktower.',
    faqs: [
      [
        'Are there games like Blood on the Clocktower that do not need a Storyteller?',
        'Yes — Whisoo’s The Virus Game is built as a Storyteller-free hidden-role game: the TV handles roles, timers, virus spread, deaths, cure progress and scoring for 7+ players.',
      ],
      [
        'Does Whisoo require a Storyteller or moderator?',
        'No. The TV runs every rule, timer and reveal automatically, so all players — including the host — can play with a secret role.',
      ],
      [
        'How many players can play The Virus Game?',
        '7+ players per heat; heats work best at 7–12 players, and groups up to 40 can play through automatic Tournament Batches with a Grand Final. The rest of the Whisoo library spans 2–40 players.',
      ],
      [
        'Can 5 or 6 friends play hidden-role games on Whisoo?',
        'The Virus Game requires 7+ players. At 5–6 players, Blood on the Clocktower (5+) is the better hidden-role pick; on Whisoo, Russian Roulette (3–12) is the closest tense social game at that size.',
      ],
      [
        'How long does it take to teach The Virus Game?',
        'Under 60 seconds using four visual TV briefing cards, with private role details and strategy tips on each player’s phone.',
      ],
      [
        'Is Whisoo affiliated with Blood on the Clocktower?',
        'No. Whisoo is independent and is not affiliated with, endorsed by, or sponsored by The Pandemonium Institute or Blood on the Clocktower.',
      ],
    ],
    related: [
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Full rules, roles and strategy for 7+ players.' },
      { href: '/vs/jackbox', title: 'Whisoo vs Jackbox', desc: 'Comedy party packs vs strategy and bluffing.' },
      { href: '/for/devils-plan-game-night', title: 'TV mind-game night at home', desc: 'A 3-game run-of-show for 7–40 friends.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches explained with real math.' },
    ],
    disclaimer:
      'Blood on the Clocktower is a trademark of The Pandemonium Institute. Whisoo is not affiliated with, endorsed by, or sponsored by The Pandemonium Institute. Prices were checked in January 2027 and may change.',
  },

  {
    path: '/vs/browser-party-games',
    metaTitle: 'Best Browser Party Games (2027): Gartic Phone, Codenames Online, Netgames.io, AirConsole & Whisoo',
    metaDescription:
      'Fair roundup of browser party games compared: Gartic Phone, Codenames Online, Netgames.io, AirConsole and Whisoo — player caps, shared TV stage, remote fit and price.',
    kicker: 'Comparison · Browser party games',
    h1: 'Best browser party games compared: Gartic Phone, Codenames Online, Netgames.io, AirConsole & Whisoo',
    lead: 'Five browser-based party options with no player downloads — compared honestly by player cap, shared TV stage, remote play and price. We say plainly where each one is better.',
    quickAnswer:
      'Gartic Phone and Codenames Online are free and excellent for remote or each-on-own-screen sessions; Netgames.io is a free room-code collection for small remote groups; AirConsole is a TV + phone controller arcade with a free 2-player tier and a paid Hero subscription; Whisoo is the pick for 10–40 people in one room playing bluffing and strategy on a shared TV.',
    sections: [
      {
        id: 'chooser',
        heading: 'Which browser party game is best for your group?',
        html: `
<p class="direct-answer">Match the tool to the room: remote friends should use Gartic Phone or Codenames Online; a small group that wants lots of quick games can use Netgames.io; a TV plus phones for arcade fun is AirConsole; and a big in-person room that wants strategy and bluffing is Whisoo. None of them requires players to install an app.</p>
<div class="card-grid">
  <article class="info-card">
    <h3>Remote friends who like drawing</h3>
    <p><strong>Gartic Phone.</strong> Free browser telephone-and-drawing game, typically around 4–16 players per room.</p>
  </article>
  <article class="info-card">
    <h3>Two teams, one word grid</h3>
    <p><strong>Codenames Online.</strong> Free official browser version of Codenames for two teams, remote or pass-and-play.</p>
  </article>
  <article class="info-card">
    <h3>A mixed bag for a small group</h3>
    <p><strong>Netgames.io.</strong> Free room-code collection of familiar party games; best for small remote groups.</p>
  </article>
  <article class="info-card">
    <h3>TV arcade with phones as pads</h3>
    <p><strong>AirConsole.</strong> Free tier with up to 2 players and a rotating catalog; Hero subscription unlocks the library and unlimited players.</p>
  </article>
  <article class="info-card">
    <h3>10–40 people in one room</h3>
    <p><strong>Whisoo.</strong> Shared TV stage + private phone hands for 8 strategy and bluffing games; automatic Tournament Batches up to 40 players.</p>
  </article>
</div>`,
      },
      {
        id: 'compare',
        heading: 'Browser party games compared',
        html: `
<p class="direct-answer">All five options run in a browser with no player app, but they differ sharply on player cap, price and whether the room shares one TV stage. Only AirConsole and Whisoo are built around a shared TV screen; the others put each player on their own device.</p>
<div class="table-wrap">
<table>
  <caption>Prices and features checked January 2027; features and limits can change, so confirm before a big event.</caption>
  <thead>
    <tr><th scope="col">Tool</th><th scope="col">Price</th><th scope="col">Players</th><th scope="col">Shared TV stage?</th><th scope="col">Best setting</th><th scope="col">Player downloads</th></tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">Gartic Phone</th>
      <td>Free (ad-supported, browser)</td>
      <td>Typically around 4–16 players per room (sources vary; check the live lobby)</td>
      <td>No — each player uses their own screen</td>
      <td>Remote friends, drawing and telephone-style laughs</td>
      <td>None (join by link or QR)</td>
    </tr>
    <tr>
      <th scope="row">Codenames Online</th>
      <td>Free (official browser version at codenames.game)</td>
      <td>Two teams (usually 4+ players; flexible team sizes)</td>
      <td>No — the word grid is on each player’s screen</td>
      <td>Remote teams and word-game fans</td>
      <td>None</td>
    </tr>
    <tr>
      <th scope="row">Netgames.io</th>
      <td>Free (browser room codes)</td>
      <td>Varies by mini-game; commonly small groups of about 3–10</td>
      <td>No dedicated TV stage</td>
      <td>Small remote groups playing Spyfall, Wavelength, Codenames and more</td>
      <td>None</td>
    </tr>
    <tr>
      <th scope="row">AirConsole</th>
      <td>Free tier: rotating games, up to 2 players, ad/subscription prompts. Hero subscription unlocks ~170+ games and unlimited players (web listed around $4.99/month; store prices vary — check your store)</td>
      <td>Free: max 2 players; Hero: unlimited (depends on the game)</td>
      <td>Yes — TV or laptop screen with phones as controllers</td>
      <td>In-person casual, action and quiz party games</td>
      <td>Host app on TV/console/browser; phones join as controllers via browser or optional controller app</td>
    </tr>
    <tr>
      <th scope="row" class="is-whisoo">Whisoo <span class="whisoo-tag">Strategy + bluffing</span></th>
      <td class="is-whisoo">$0 Free First Night (10 players); $5.99 Game Night (12p); $15.99 5-Night Bundle; $19.99 Big Party (40p); $69 Team; $99/90-day Venue</td>
      <td class="is-whisoo">2–40 players with automatic Tournament Batches</td>
      <td class="is-whisoo">Yes — shared TV stage + private phone hands</td>
      <td class="is-whisoo">In-person strategy and bluffing, large groups, teams, campuses and venues</td>
      <td class="is-whisoo">None for host or players (modern browser)</td>
    </tr>
  </tbody>
</table>
</div>
<p class="table-note">All product names and trademarks belong to their respective owners. Whisoo is not affiliated with, endorsed by or sponsored by any of the other tools listed.</p>`,
      },
      {
        id: 'tv-stage',
        heading: 'What is a shared TV stage — and why does it matter?',
        html: `
<p class="direct-answer">A shared TV stage puts the public game state — the board, timer, reveals and scoreboard — on one screen that the whole room looks at together, while each phone holds only private information. That keeps the room talking to each other instead of each player staring into their own device.</p>
<p>In remote-first tools like Gartic Phone, Codenames Online and Netgames.io, every player reads their own screen; that is perfect when players are in different houses, but in a living room it tends to split attention five ways. AirConsole and Whisoo both put the main screen on the TV: AirConsole for arcade-style controller games, Whisoo for hidden roles, bids, clues and reveals that make a room shout, whisper and bluff. Whisoo also has <strong>no in-app chat</strong>, so the negotiation happens face to face.</p>`,
      },
      {
        id: 'pricing',
        heading: 'Free vs paid: what each option actually costs',
        html: `
<p class="direct-answer">Gartic Phone, Codenames Online and Netgames.io are free; AirConsole is free for up to 2 players with a paid Hero subscription for the full library; Whisoo is free for up to 10 players on the first night, then prepaid passes from $5.99 with no subscription.</p>
<ul>
  <li><strong>Gartic Phone:</strong> free and ad-supported in the browser — no paid tier is required for a normal game.</li>
  <li><strong>Codenames Online:</strong> free official browser version of the board game.</li>
  <li><strong>Netgames.io:</strong> free browser party games joined by room code.</li>
  <li><strong>AirConsole:</strong> free tier caps at 2 players with a rotating selection; AirConsole Hero unlocks ~170+ games and unlimited players (web listed around $4.99/month; app-store prices vary, including monthly and lifetime options). One Hero subscriber benefits the whole session.</li>
  <li><strong>Whisoo:</strong> $0 Free First Night for up to 10 players (every live game, 14-day validity); $5.99 Game Night (12 players, 12-hour room); $15.99 5-Night Bundle; $19.99 Big Party (up to 40 players, 24-hour room); $69 Team &amp; Offsite; $99 Venue &amp; Campus Season (unlimited 40-player nights for 90 days). Friends always play free.</li>
</ul>`,
      },
      {
        id: 'where-each-wins',
        heading: 'Where each tool wins',
        html: `
<p class="direct-answer">There is no single best browser party game — each of these five is the right answer for a different room. Here is the honest verdict for each.</p>
<div class="card-grid">
  <article class="info-card">
    <h3>Gartic Phone wins for</h3>
    <p>Remote friends who want a free, silly drawing-and-telephone game with zero setup and lots of laughs.</p>
  </article>
  <article class="info-card">
    <h3>Codenames Online wins for</h3>
    <p>Two teams who want a free, thoughtful word-association game over a video call or across laptops.</p>
  </article>
  <article class="info-card">
    <h3>Netgames.io wins for</h3>
    <p>Small remote groups who want a free menu of familiar party games joined by a single room code.</p>
  </article>
  <article class="info-card">
    <h3>AirConsole wins for</h3>
    <p>In-person groups with a TV who want casual arcade or quiz games controlled from phones; Hero unlocks the full library and more players.</p>
  </article>
  <article class="info-card">
    <h3>Whisoo wins for</h3>
    <p>10–40 people in one room playing hidden-role bluffing, auctions and negotiation on a shared TV, with automatic Tournament Batches and one prepaid pass.</p>
  </article>
</div>`,
      },
      {
        id: 'whisoo-large',
        heading: 'How Whisoo compares for 10+ in one room',
        html: `
<p class="direct-answer">Once a group passes about 8 players, most browser party games either cap the room or ask players to rotate. Whisoo is the only option here built for 10–40 players at once, using automatic Tournament Batches to split a large room into heats and a Grand Final.</p>
<ul>
  <li><strong>Fast join:</strong> every guest scans one QR code on the TV and joins in about 15 seconds; no app, no account.</li>
  <li><strong>8 live games:</strong> Remove One, Russian Roulette, The Virus Game, Time Auction, Equation High-Low, Hidden Word, Rules Race and Gem Black Market — all included in every pass.</li>
  <li><strong>Big-group mechanics:</strong> heats of 2–12 players depending on the game, advancing to a Grand Final on the same TV and cumulative scoreboard.</li>
  <li><strong>Simple pricing:</strong> $0 for up to 10 players, $5.99 for up to 12, $19.99 for up to 40 (24-hour room).</li>
  <li><strong>Room-first design:</strong> no in-app chat, 4-card TV briefings under 60 seconds, and a 4-digit Recovery PIN if the host’s phone dies.</li>
</ul>`,
      },
    ],
    faqIntro:
      'These are the most common questions about browser party games — player caps, prices, downloads and which tool is best for a crowd. Details were checked in January 2027.',
    faqs: [
      [
        'What is the best browser party game for 20 people?',
        'Whisoo handles 20 people in one room through automatic Tournament Batches up to 40 players, with the $19.99 Big Party Pass. Gartic Phone rooms typically top out around 16 (check the live lobby), and AirConsole’s free tier caps at 2 players unless you subscribe to Hero.',
      ],
      [
        'Are these browser party games free?',
        'Gartic Phone, Codenames Online and Netgames.io are free. AirConsole has a free 2-player tier plus a paid Hero subscription. Whisoo is free for up to 10 players on the first night, then prepaid passes from $5.99 with no subscription.',
      ],
      [
        'Do players need to download an app for any of these?',
        'No — browser play works for all five. AirConsole offers an optional controller app but also works via phone browser; Whisoo has no downloads for the host or guests.',
      ],
      [
        'Which of these games use a shared TV screen?',
        'AirConsole and Whisoo are built around a shared TV stage with phones as controllers. Gartic Phone, Codenames Online and Netgames.io give each player their own screen.',
      ],
      [
        'Which browser party games work best over a video call?',
        'Gartic Phone, Codenames Online and Netgames.io are naturally remote. Whisoo and AirConsole are in-person formats; Whisoo can be played over video today by screen-sharing the TV tab on Google Meet, Zoom or Teams while native apps finish review.',
      ],
      [
        'Does Whisoo have drawing or trivia games?',
        'No. Whisoo focuses on bluffing, hidden roles, auctions, negotiation and strategy. For drawing or telephone-style comedy, Gartic Phone or Jackbox are the better picks.',
      ],
    ],
    related: [
      { href: '/vs/jackbox', title: 'Whisoo vs Jackbox', desc: 'Comedy packs vs strategy and bluffing.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches and playlists.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/games/hidden-word', title: 'Hidden Word', desc: 'AI-scored word-clue guessing game.' },
    ],
    disclaimer:
      'Gartic Phone (Onrizon), Codenames (Czech Games Edition), Netgames.io, AirConsole and Jackbox are trademarks of their respective owners. Whisoo is not affiliated with, endorsed by or sponsored by any of them. Prices and features were checked in January 2027 and may change.',
  },
];

export const USE_CASE_PAGES = [
  {
    path: '/for/devils-plan-game-night',
    metaTitle: 'How to Play The Devil’s Plan Games at Home with Friends (2027 Guide)',
    metaDescription:
      'Run a Devil’s Plan–style game night at home for 7–40 friends: The Virus Game rules, Time Auction and Gem Black Market, plus a DIY vs TV-automated comparison and 2-hour run-of-show.',
    kicker: 'Use case · TV mind-game night at home',
    h1: 'How to run a Devil’s Plan–style game night at home (7–40 friends)',
    lead: 'The Devil’s Plan turned hidden roles, blind auctions and high-stakes negotiation into appointment TV. Here is how to run the same kind of mind-game night at home — DIY tabletop vs. TV-automated with Whisoo — with the rules for The Virus Game, Time Auction and Gem Black Market.',
    quickAnswer:
      'A Devil’s Plan–style night needs three games: a quick warm-up (Remove One), an auction or negotiation centrepiece (Time Auction or Gem Black Market), and a long hidden-role finale (The Virus Game). With Whisoo the TV runs briefings, timers, roles and scoring while everyone plays from their phone — no moderator, no printed cards, and groups of 7–40 are split into heats automatically.',
    sections: [
      {
        id: 'format',
        heading: 'What makes a Devil’s Plan–style game night?',
        html: `
<p class="direct-answer">A Devil’s Plan–style night mixes three ingredients: a fast bluffing opener, a game built on secret bids or trades, and a long hidden-role social deduction finale. The format works because players hold secret information on their phones while public consequences play out on a shared screen.</p>
<p>The show’s signature ideas — hidden roles, numbered seats, blind auctions and secret alliances — map directly onto three Whisoo games: <a href="/games/the-virus-game">The Virus Game</a>, <a href="/games/time-auction">Time Auction</a> and <a href="/games/gem-black-market">Gem Black Market</a>. You can also run the games yourself with paper and a moderator; the table below shows what changes when Whisoo automates the host.</p>`,
      },
      {
        id: 'diy-vs-whisoo',
        heading: 'DIY vs TV-automated: what changes',
        html: `
<p class="direct-answer">A DIY version needs one person to moderate and print or deal cards for every round, which usually caps the table at 7–10 and keeps the host out of the game. Whisoo puts the moderator’s job on the TV, so every player gets a secret role, setup takes under two minutes and groups up to 40 can play.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Factor</th><th scope="col">DIY paper / tabletop</th><th scope="col" class="is-whisoo">Whisoo on a TV <span class="whisoo-tag">No moderator</span></th></tr></thead>
  <tbody>
    <tr><th scope="row">Moderation</th><td>One person runs roles, timers, night actions and scoring (and can’t fully play)</td><td class="is-whisoo">The TV runs briefings, roles, timers, virus spread, deaths, cure progress and the scoreboard — everyone plays</td></tr>
    <tr><th scope="row">Secret information</th><td>Printed role slips, cards and paper ballots that can be seen or lost</td><td class="is-whisoo">Private hands, roles, bids and notes on each player’s phone</td></tr>
    <tr><th scope="row">Round timers &amp; scoring</th><td>Phone stopwatches and a manual spreadsheet</td><td class="is-whisoo">Server-timed rounds, automatic scoring and one cumulative evening scoreboard</td></tr>
    <tr><th scope="row">Setup time</th><td>20–40 minutes to print, cut and sort</td><td class="is-whisoo">About 60 seconds on the TV; guests scan the QR code and join in ~15 seconds</td></tr>
    <tr><th scope="row">Player cap</th><td>Practical hidden-role table around 7–10</td><td class="is-whisoo">The Virus Game 7+; groups up to 40 via Tournament Batches with a Grand Final</td></tr>
    <tr><th scope="row">Rules teaching</th><td>Host explains from a rulebook for 10–20 minutes</td><td class="is-whisoo">4 visual TV briefing cards teach each game in under 60 seconds, with private tips on each phone</td></tr>
    <tr><th scope="row">Cost</th><td>Paper, printing, or buying several tabletop boxes</td><td class="is-whisoo">$0 Free First Night (up to 10 players) · $19.99 Big Party (up to 40) · $69 Team &amp; Offsite</td></tr>
  </tbody>
</table>
</div>`,
      },
      {
        id: 'run-of-show',
        heading: 'The 3-game run-of-show (about 2 to 2.5 hours)',
        html: `
<p class="direct-answer">Start with a 15-minute opener, move into blind bidding, then finish with hidden-role deduction as the main event. The whole night runs on one TV and one scoreboard, so points carry across all three games to a single winner.</p>
<ol class="steps">
  <li><strong>0:00–0:05 · TV setup and join.</strong> Open the host link on a TV, laptop or projector. Every friend scans the QR code (~15 seconds each) and enters a name plus a secret Winning Phrase.</li>
  <li><strong>0:05–0:25 · Warm-up: Remove One.</strong> 2+ players, 15–30 minutes. Fast bluffing: play two cards face down, secretly keep one, and score the lowest unique number. Use a 1-cycle (6-round) game for a quicker opener.</li>
  <li><strong>0:25–0:50 · Centrepiece: Time Auction.</strong> 2+ players, 15–35 minutes. Everyone gets a private countdown clock and holds their phone button to bid seconds for gemstones — the longest hold wins, and every second is spent.</li>
  <li><strong>0:50–2:10 · Finale: The Virus Game.</strong> 7+ players, 45–120 minutes (host sets round length from 10 to 60 minutes). Secret Terrorists spread a virus around the numbered circle while Citizens, Researchers, the Journalist, the Officer and the Fanatic bluff, investigate and race for the cure.</li>
  <li><strong>Swap option: Gem Black Market.</strong> 8+ players, 30–45 minutes. Use it instead of Time Auction if your group loves negotiation; after the final round every score is multiplied by a secret Manitto’s total.</li>
  <li><strong>End of night: podium.</strong> Press End Session to reveal the champion’s secret Winning Phrase on the TV with confetti and the victory theme.</li>
</ol>
<p><a href="/?trial=1">Host your first night free (up to 10 players) →</a></p>`,
      },
      {
        id: 'virus-rules',
        heading: 'How to play The Virus Game (rules summary)',
        html: `
<p class="direct-answer">The Virus Game is a hidden-role social deduction game for 7+ players. Everyone gets a public number in a circle and a secret role on their phone; Citizens win by killing both Terrorists or completing the two-sample cure, while Terrorists win when everyone except the secret antibody holder is dead.</p>
<div class="table-wrap table-wrap--compact">
<table>
  <tbody>
    <tr><th scope="row">Players</th><td>7+ (heats of 7–12; up to 40 via Tournament Batches)</td></tr>
    <tr><th scope="row">Duration</th><td>45–120 min with 10–60 minute rounds</td></tr>
    <tr><th scope="row">Roles</th><td>2 Terrorists, Researchers, 1 Journalist, 1 Officer, a Fanatic (9+ players), and Ordinary Citizens — one of whom secretly holds the antibodies</td></tr>
    <tr><th scope="row">How the virus spreads</th><td>At round end, infection jumps one seat left and one seat right around the circle; infected players die two rounds later unless cured</td></tr>
    <tr><th scope="row">Citizens win</th><td>Both Terrorists are dead, or the two-sample cure is completed</td></tr>
    <tr><th scope="row">Terrorists win</th><td>Everyone except the antibody holder is dead (in an 8-player game, if round 7 ends with any Terrorist alive)</td></tr>
    <tr><th scope="row">Extra points</th><td>Sealed role guesses: correct +2 for the guesser and −1 for the target; least-guessed roles earn the +3 Secret Keeper bonus</td></tr>
  </tbody>
</table>
</div>
<p>At an 8-player table the roles are 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer and 2 Ordinary Citizens — one of those ordinary citizens secretly carries the antibodies, and nobody knows who until the cure resolves. Full rules and tips live on the <a href="/games/the-virus-game">The Virus Game guide</a>.</p>`,
      },
      {
        id: 'auction-market',
        heading: 'Time Auction and Gem Black Market in one paragraph each',
        html: `
<p class="direct-answer">Time Auction is a blind all-pay auction where your own countdown clock is the currency; Gem Black Market is a forced-swap trading floor where gems and bombs change hands twice a round and a secret partner multiplies your score at the end.</p>
<div class="card-grid">
  <article class="info-card">
    <h3>Time Auction · 2+ players · 15–35 min</h3>
    <p>Each player gets a private 10:00 clock and previews every gemstone token before bidding. Hold your phone button to bid seconds; the longest hold wins the gemstone, and every second spent is gone. Gem value = type × karat (Gold ×2, Diamond ×6). <a href="/games/time-auction">Full rules →</a></p>
  </article>
  <article class="info-card">
    <h3>Gem Black Market · 8+ players · 30–45 min</h3>
    <p>Every round is dealt fresh with one hidden card per player, 3 Buyer cards and 1 trash card. Two mandatory swap passes move gems and bombs around the table; pay to peek, dump bombs for +3, then multiply your score by a secret Manitto’s total at the final reveal. <a href="/games/gem-black-market">Full rules →</a></p>
  </article>
</div>`,
      },
      {
        id: 'group-size-math',
        heading: 'Setup checklist and group-size math',
        html: `
<p class="direct-answer">For 7–10 friends, claim the free pass and play one table; from 11 to 40 you need the $19.99 Big Party Pass and the TV splits the room into heats automatically. Here is exactly how Whisoo batches The Virus Game at common party sizes.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Friends</th><th scope="col">Pass</th><th scope="col">The Virus Game bracket</th></tr></thead>
  <tbody>
    <tr><th scope="row">7–10</th><td>$0 Free First Night (12-hour room, valid 14 days)</td><td>One table; e.g. an 8-player game has 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer, 2 Ordinary Citizens</td></tr>
    <tr><th scope="row">11–15</th><td>$19.99 Big Party Pass (up to 40 players)</td><td>15 → two heats of 7–8; 4 advance from each heat → 8-player Grand Final</td></tr>
    <tr><th scope="row">16–24</th><td>$19.99 Big Party Pass</td><td>16 → two heats of 8 → 8-player Grand Final. 24 → two heats of 12 → 12-player Grand Final</td></tr>
    <tr><th scope="row">25–40</th><td>$19.99 Big Party Pass</td><td>40 → four heats of 10 (top five advance) → two semifinal heats of 10 (top five advance) → 10-player Grand Final</td></tr>
  </tbody>
</table>
</div>
<p><strong>Checklist:</strong> any TV/laptop/projector with a modern browser, Wi-Fi, phones in Safari or Chrome, a host laptop connected to the TV, and a 4-digit Recovery PIN in case the host’s phone dies. Waiting players see their live turn status on their phones during heats.</p>`,
      },
    ],
    faqIntro:
      'These are the questions friends ask before their first Devil’s Plan–style night at home. Whisoo is an independent product and is not affiliated with the show.',
    faqs: [
      [
        'How do you play The Devil’s Plan games at home?',
        'Run a three-game night on a TV with Whisoo: a quick warm-up (Remove One), an auction or negotiation centrepiece (Time Auction or Gem Black Market), and the hidden-role finale The Virus Game. The TV explains each game with 4 visual cards and tracks one cumulative scoreboard.',
      ],
      [
        'What is The Virus Game?',
        'A hidden-role social deduction game for 7+ players. Secret Terrorists spread a virus around a circle of numbered seats while Citizens, Researchers, a Journalist, an Officer and a Fanatic use private phone actions and face-to-face bluffing to complete a cure or kill both Terrorists.',
      ],
      [
        'Can I play The Virus Game with 8 friends?',
        'Yes. An 8-player table has 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer and 2 Ordinary Citizens; one ordinary citizen secretly carries the antibodies. The game starts at 7 players and scales roles automatically.',
      ],
      [
        'Do we need a moderator or Storyteller?',
        'No. The TV runs the briefings, timers, virus spread, deaths, cure progress and scoring, so the host plays too and every guest gets a secret role on their phone.',
      ],
      [
        'How long does a game night take?',
        'About 2 to 2.5 hours for three games: Remove One 15–30 minutes, Time Auction 15–35 minutes and The Virus Game 45–120 minutes. You can shorten the opener to one deck cycle (6 rounds).',
      ],
      [
        'Is Whisoo affiliated with The Devil’s Plan?',
        'No. Whisoo is an independent product and is not affiliated with, endorsed by or sponsored by Netflix or the producers of The Devil’s Plan. The game name and show references are used for descriptive comparison only.',
      ],
    ],
    related: [
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Full rules, roles and strategy.' },
      { href: '/games/time-auction', title: 'Time Auction', desc: 'Blind bidding with your own clock.' },
      { href: '/games/gem-black-market', title: 'Gem Black Market', desc: 'Forced swaps and secret partners.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Batches, playlists and group-size math.' },
    ],
    disclaimer:
      'The Devil’s Plan is a television format owned by its respective rights holders. Whisoo is an independent product and is not affiliated with, endorsed by or sponsored by Netflix or the producers of The Devil’s Plan.',
  },

  {
    path: '/for/large-groups',
    metaTitle: 'Party Games for 15, 20, 30 & 40 People on One TV (2027 Guide)',
    metaDescription:
      'Party games for 15, 20, 30 and 40 people on one TV: how Whisoo’s automatic Tournament Batches split big groups into heats and a Grand Final, with playlists and pass costs.',
    kicker: 'Use case · Large groups',
    h1: 'Party games for 15, 20, 30 and 40 people on one TV',
    lead: 'Most party games break past 8 players — Jackbox packs cap around 8 active players per game, Gartic Phone rooms typically top around 16, and AirConsole’s free tier stops at 2. Whisoo is built for 2–40 players on one TV, with automatic Tournament Batches that split big rooms into fair heats and a Grand Final.',
    quickAnswer:
      'For 15–40 people, use a game with Tournament Batches: Whisoo automatically splits the room into balanced heats, advances roughly half the field each stage, and runs a Grand Final on the same TV and scoreboard. Every guest scans one QR code in about 15 seconds; the host needs a $19.99 Big Party Pass for up to 40 players, or the free trial for up to 10.',
    sections: [
      {
        id: 'why-games-break',
        heading: 'Why most party games break past 8 players',
        html: `
<p class="direct-answer">Most party games are designed around one shared table or a single room code, so once the head count passes 8–10 the host has to rotate players or split the night. Even browser tools usually either cap rooms or give each player their own screen instead of one shared stage.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Game or platform</th><th scope="col">Typical player cap</th><th scope="col">Shared TV stage?</th><th scope="col">What happens at 20+ people</th></tr></thead>
  <tbody>
    <tr><th scope="row">Jackbox Party Packs</th><td>Roughly 1–8 active players per game; up to 10 in some packs; select games add audience members</td><td>Yes</td><td>You rotate players or use audience modes rather than everyone playing</td></tr>
    <tr><th scope="row">Gartic Phone</th><td>Typically up to ~16 per room (varies; check the live lobby)</td><td>No</td><td>Split into separate rooms or cap the guest list</td></tr>
    <tr><th scope="row">Codenames Online</th><td>Two teams (usually 4+ players)</td><td>No</td><td>Many players end up watching or waiting</td></tr>
    <tr><th scope="row">AirConsole</th><td>Free: 2 players; Hero: unlimited (varies by game)</td><td>Yes</td><td>Requires a Hero subscription, and most games are still tuned for small groups</td></tr>
    <tr><th scope="row" class="is-whisoo">Whisoo <span class="whisoo-tag">Built for 40</span></th><td class="is-whisoo">2–40 players</td><td class="is-whisoo">Yes</td><td class="is-whisoo">Tournament Batches split the room automatically into heats and a Grand Final</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Caps and features checked January 2027; check each tool before a large event.</p>`,
      },
      {
        id: 'tournament-batches',
        heading: 'How Tournament Batches work',
        html: `
<p class="direct-answer">Tournament Batches take a large guest list and run the same game as a mini-tournament: the TV deals players into balanced heats sized for that game, runs each heat, advances the top finishers, and finishes with a Grand Final. Waiting players see their live turn status on their phones, so nobody is left guessing when they play.</p>
<ol class="steps">
  <li><strong>Auto-split.</strong> Players are dealt round-robin into balanced heats sized to each game’s sweet spot — for example 7–12 for The Virus Game, 8–12 for Gem Black Market, 2–8 for Remove One, Rules Race, Hidden Word or Equation High-Low, 3–8 for Russian Roulette, and 2–10 for Time Auction.</li>
  <li><strong>Play your heat.</strong> Each heat runs the game on the shared TV while the rest of the room waits; waiting players see their live turn status on their phones.</li>
  <li><strong>Top finishers advance.</strong> The engine aims to advance roughly 45–52% of each stage, spread across heats, so the tournament converges cleanly to a final instead of dragging on.</li>
  <li><strong>Grand Final.</strong> The last heat crowns the winner, and all points flow into the same cumulative evening scoreboard.</li>
</ol>
<h3>Real brackets for The Virus Game</h3>
<div class="table-wrap table-wrap--compact">
<table>
  <thead><tr><th scope="col">Total players</th><th scope="col">Stage 1</th><th scope="col">Stage 2</th><th scope="col">Grand Final</th></tr></thead>
  <tbody>
    <tr><th scope="row">16</th><td>2 heats of 8</td><td>—</td><td>8 players (top 4 from each heat)</td></tr>
    <tr><th scope="row">24</th><td>2 heats of 12</td><td>—</td><td>12 players (top 6 from each heat)</td></tr>
    <tr><th scope="row">40</th><td>4 heats of 10</td><td>2 semifinal heats of 10 (top 5 from each first heat)</td><td>10 players (top 5 from each semifinal)</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Bracket examples computed from the live Tournament Batches planner for The Virus Game (min heat 7, ideal 10, max 12). Other games use their own heat sizes.</p>`,
      },
      {
        id: 'playlists',
        heading: 'Group-size playlists that actually work',
        html: `
<p class="direct-answer">Pick games whose heat sizes divide your room cleanly, and order them from light to tense so people learn the controls before the stakes rise. These three playlists are built around real batch sizes and timing.</p>
<div class="card-grid">
  <article class="info-card">
    <h3>10–15 players · 90 minutes</h3>
    <p><strong>Opener:</strong> Remove One (heats up to 8). <strong>Middle:</strong> Time Auction (15 players split into heats of 8 and 7, advancing 8 to a final). <strong>Finale:</strong> The Virus Game (two heats of ~8 advancing 4 each to an 8-player final).</p>
  </article>
  <article class="info-card">
    <h3>16–25 players · 2 hours</h3>
    <p><strong>Opener:</strong> Remove One tournament (25 players: four heats of 6–7 → 12 → two heats of 6 → 6-player Grand Final). <strong>Middle:</strong> Time Auction (25 players: three heats of 8–9 → 12 advance → final). <strong>Finale:</strong> The Virus Game (16 → two heats of 8; 24 → two heats of 12).</p>
  </article>
  <article class="info-card">
    <h3>26–40 players · 2.5 hours</h3>
    <p><strong>Opener:</strong> Rules Race or Hidden Word heats (2–8 per heat, fast rounds). <strong>Middle:</strong> Time Auction or Gem Black Market (8–12 per heat). <strong>Finale:</strong> The Virus Game (40 players: 4 heats of 10 → 2 semifinals of 10 → 10-player Grand Final).</p>
  </article>
</div>
<p>For big rooms, hosts often set The Virus Game round length to 10–20 minutes so heats stay snappy and the room stays engaged.</p>`,
      },
      {
        id: 'which-pass',
        heading: 'Which pass do I need for my group size?',
        html: `
<p class="direct-answer">Groups up to 10 start free; 11–12 use a $5.99 Game Night Pass; 13–40 need the $19.99 Big Party Pass for one night, or the $69 Team Pass / $99 90-day Venue Pass for commercial and recurring hosting. Only the host pays; every guest joins free.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Group size</th><th scope="col">Best pass</th><th scope="col">Price</th><th scope="col">Room &amp; validity</th><th scope="col">Notes</th></tr></thead>
  <tbody>
    <tr><th scope="row">2–10 players</th><td>Free First Night</td><td>$0</td><td>12-hour room, valid 14 days</td><td>Every live game; no card required</td></tr>
    <tr><th scope="row">11–12 players</th><td>Game Night Pass</td><td>$5.99</td><td>12-hour room, valid 180 days</td><td>1 single-use key</td></tr>
    <tr><th scope="row">11–12 players, recurring</th><td>5-Night Bundle</td><td>$15.99</td><td>5 rooms of 12h, valid 365 days</td><td>5 shareable keys, ~$3.20/night</td></tr>
    <tr><th scope="row">13–40 players, one night</th><td>Big Party Pass</td><td>$19.99</td><td>24-hour room, valid 180 days</td><td>1 key, up to 40 players with Tournament Batches</td></tr>
    <tr><th scope="row">13–40 coworkers</th><td>Team &amp; Offsite Pass</td><td>$69</td><td>24-hour room, valid 365 days</td><td>Commercial key, PDF tax receipt, 60-minute Run-of-Show, printable QR table cards</td></tr>
    <tr><th scope="row">Recurring 40-player venue</th><td>Venue &amp; Campus Season</td><td>$99</td><td>90 days, unlimited 24h nights</td><td>1 reusable commercial key, QR table cards, PDF receipt</td></tr>
  </tbody>
</table>
</div>`,
      },
      {
        id: 'logistics',
        heading: 'Room layout and logistics for 20–40 people',
        html: `
<p class="direct-answer">Run a big night from one host laptop connected to the biggest screen in the room, and let guests join in waves while you chat. The whole setup — TV, Wi-Fi, QR codes and guest phones — takes under five minutes once you know the checklist.</p>
<ul>
  <li><strong>Screen:</strong> use the largest TV, projector or venue display you have; the TV stage is designed to be read from across a room, showing briefings, timers, boards and reveals in large type.</li>
  <li><strong>Network:</strong> a normal stable Wi-Fi connection is enough; players join in Safari or Chrome. No app store access, browser extensions or accounts are needed.</li>
  <li><strong>Joining 40 guests:</strong> show the QR code on the TV; at about 15 seconds per guest, expect 1–2 minutes for everyone to scan in. Early joiners wait in the lobby with the game preview.</li>
  <li><strong>Host safety:</strong> use the TV Pairing Lock and set a 4-digit Recovery PIN so another phone can take over hosting if the host’s battery dies.</li>
  <li><strong>Room energy:</strong> Whisoo has no in-app chat on purpose — the room negotiates, whispers and bluffs out loud while the TV keeps the official record.</li>
</ul>`,
      },
    ],
    faqIntro:
      'These are the practical questions hosts ask before inviting 15–40 people to a single-TV game night. Every tournament format described here is handled automatically by Whisoo.',
    faqs: [
      [
        'What is the best party game for 20 people on one TV?',
        'Whisoo supports 20 players with automatic Tournament Batches on the $19.99 Big Party Pass (up to 40 players, 24-hour room). It is free to test with up to 10 players first.',
      ],
      [
        'What are Tournament Batches?',
        'Whisoo’s automatic mini-tournament system: the TV splits a large group into balanced heats, advances the top finishers from each heat, and runs a Grand Final on the same TV and cumulative scoreboard. Waiting players see their live turn status on their phones.',
      ],
      [
        'How many people can play Whisoo at once?',
        'Up to 40 players on the Big Party, Team and Venue passes; up to 12 on the Game Night Pass and Free First Night up to 10. Only the host pays; friends always play free.',
      ],
      [
        'What if we have exactly 15 people?',
        'Play Remove One or Time Auction to warm up (Time Auction splits 15 into heats of 8 and 7, advancing 8 to a final), then finish with The Virus Game: two heats of 7–8 with 4 advancing from each to an 8-player Grand Final.',
      ],
      [
        'How long does a 24–40 player tournament take?',
        'It depends on the game and round length. For The Virus Game, hosts usually set rounds to 10–20 minutes so a 24-player two-heat tournament finishes in roughly 45–75 minutes; Remove One heats are much faster at 6 rounds each.',
      ],
      [
        'Do guests need to install an app?',
        'No. Guests scan the QR code on the TV and play in Safari or Chrome in about 15 seconds — no download, no account, no password.',
      ],
    ],
    related: [
      { href: '/for/devils-plan-game-night', title: 'TV mind-game night at home', desc: 'A 3-game run-of-show for 7–40 friends.' },
      { href: '/vs/jackbox', title: 'Whisoo vs Jackbox', desc: 'Why most party packs cap around 8 players.' },
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Hidden-role game for 7+ players.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
    ],
    disclaimer:
      'Competitor names and trademarks belong to their respective owners. Whisoo is not affiliated with, endorsed by or sponsored by any of them. Prices and features were checked in January 2027 and may change.',
  },

  {
    path: '/for/team-offsites',
    metaTitle: 'In-Person Team Building Games for 20–40 Coworkers (No Icebreakers) | Whisoo',
    metaDescription:
      'In-person team-building games for 20–40 coworkers without icebreakers or trivia: the $69 Whisoo Team & Offsite Pass includes a 24-hour room, PDF receipt, Run-of-Show and QR table cards.',
    kicker: 'Use case · Team offsites & company socials',
    h1: 'In-person team building games for 20–40 coworkers (no cringe icebreakers)',
    lead: 'A 60-minute face-to-face social that works in any conference room with a TV and zero IT tickets. Coworkers scan a QR code, bluff and negotiate across the room, and the TV runs every rule, timer and scoreboard — anchored by the $69 Team &amp; Offsite Pass.',
    quickAnswer:
      'Book the $69 Team &amp; Offsite Pass for up to 40 coworkers: one commercial host key valid 365 days, a 24-hour live room, an instant PDF tax receipt, a 60-minute Run-of-Show guide and printable QR table cards. Nothing to install — everyone joins in Safari or Chrome from a QR code on the conference-room TV in about 15 seconds.',
    sections: [
      {
        id: 'why-not-quiz',
        heading: 'Why not a quiz or another icebreaker?',
        html: `
<p class="direct-answer">Quizzes test who knows facts fastest, and icebreakers ask people to perform on the spot; neither creates real conversation between coworkers. Whisoo is a face-to-face bluffing and negotiation game where nobody needs trivia knowledge and the room naturally talks across the table.</p>
<p>Compare the energy: a Kahoot! Event Standard pass is listed at $199 one-time for up to 200 participants, where players read a big screen and answer silently on phones. Whisoo’s $69 Team &amp; Offsite Pass keeps the whole group of up to 40 in the same room, with secret roles and bids on phones and public reveals on the TV. Different tools for different goals — if you need a compliance quiz, use a quiz platform; if you need people talking, use a social game.</p>`,
      },
      {
        id: 'what-you-get',
        heading: 'What is the $69 Team & Offsite Pass?',
        html: `
<p class="direct-answer">The Team &amp; Offsite Pass is a one-time $69 prepaid key for a commercial 40-person session: a 24-hour live room valid for 365 days from purchase, plus an instant PDF tax receipt, a 60-minute Run-of-Show guide and printable QR table cards. Every live game is included, and there are zero subscriptions.</p>
<div class="table-wrap table-wrap--compact">
<table>
  <tbody>
    <tr><th scope="row">Price</th><td>$69 one-time (USD; VAT shown at checkout via Gumroad)</td></tr>
    <tr><th scope="row">Players</th><td>Up to 40 coworkers with automatic Tournament Batches</td></tr>
    <tr><th scope="row">Live room</th><td>24-hour room window</td></tr>
    <tr><th scope="row">Validity</th><td>Commercial host key valid 365 days from purchase</td></tr>
    <tr><th scope="row">Receipt</th><td>Instant PDF tax receipt for expense reports</td></tr>
    <tr><th scope="row">Extras</th><td>60-minute Run-of-Show guide + printable QR table cards</td></tr>
    <tr><th scope="row">Games</th><td>All 8 live games included</td></tr>
    <tr><th scope="row">Equipment</th><td>Any TV, laptop or projector + coworkers’ phones; no app installs, accounts or SSO</td></tr>
    <tr><th scope="row">Refunds</th><td>Unused single-use keys are refundable within 14 days</td></tr>
  </tbody>
</table>
</div>
<p>Only the host pays; every coworker joins free. Start with the <a href="/?kit=1">free Host Kit email</a> or a <a href="/?trial=1">$0 Free First Night</a> for up to 10 people to test it with the planning team.</p>`,
      },
      {
        id: 'run-of-show',
        heading: 'The 60-minute offsite run-of-show',
        html: `
<p class="direct-answer">A 60-minute team social fits two games: a short opener to get the room laughing and a longer features game for the story people retell at work the next day. The TV handles teaching and timing; the host just presses start.</p>
<ol class="steps">
  <li><strong>0:00–0:05 · Welcome and join.</strong> Plug a laptop into the conference-room TV, open the host link, and let up to 40 coworkers scan the QR code (~15 seconds each, 1–2 minutes total).</li>
  <li><strong>0:05–0:10 · TV briefing.</strong> Four visual cards teach the first game in under 60 seconds; everyone also sets a secret Winning Phrase on their phone.</li>
  <li><strong>0:10–0:25 · Warm-up: Remove One (2+ players).</strong> Low-stakes bluffing: play two cards face down, secretly keep one, score the lowest unique number. It gets every table talking.</li>
  <li><strong>0:25–0:55 · Main event: The Virus Game (7+) or Gem Black Market (8+).</strong> For 20–40 people the TV splits the room into heats automatically; set The Virus Game rounds to 10–15 minutes for an office window.</li>
  <li><strong>0:55–1:00 · Podium and wrap.</strong> Press End Session to reveal the winner’s secret Winning Phrase on the TV with confetti and the victory theme.</li>
</ol>`,
      },
      {
        id: 'it-checklist',
        heading: 'What to bring and what to ask IT',
        html: `
<p class="direct-answer">You need a screen, a laptop, Wi-Fi and phones — no installs, no accounts and no single sign-on. The host opens one browser tab on a conference-room TV and coworkers join by scanning the QR code in their phone browser.</p>
<ul>
  <li><strong>Screen:</strong> any conference-room TV with HDMI, AirPlay, Chromecast, a smart-TV browser, or a projector.</li>
  <li><strong>Network:</strong> regular office or guest Wi-Fi with normal web and WebSocket access; there is no app store download, browser extension, SSO setup or employee account.</li>
  <li><strong>Host laptop:</strong> one laptop connected to the TV opens the host link; the TV Pairing Lock prevents room-code hijacks.</li>
  <li><strong>Backup plan:</strong> set the optional 4-digit Recovery PIN so a colleague can reclaim host control from another phone if the host’s battery dies.</li>
  <li><strong>Printable extras:</strong> the Team &amp; Offsite Pass includes printable QR table cards so big rooms can share the join code across tables.</li>
</ul>`,
      },
      {
        id: 'remote',
        heading: 'Offsite vs remote: how to run it over Meet or Zoom',
        html: `
<p class="direct-answer">Whisoo is designed first for people in one room, but distributed teams can play today by screen-sharing the TV tab in Google Meet, Zoom or Teams while everyone joins from their phones. Native Google Meet and Zoom apps are coming soon.</p>
<p>For a hybrid office, put the shared TV on the room camera and let remote teammates scan the same QR code from the screen-share. The game state lives on the TV tab, so remote and in-room players see the same briefings, timers and reveals.</p>`,
      },
      {
        id: 'cost-compare',
        heading: 'How it compares on price',
        html: `
<p class="direct-answer">For a 40-person social, Kahoot!’s Event Standard pass is listed at $199, Crowdpurr’s paid plan starts around $49.99 per month, Jackbox packs cost about $29.99 each for roughly 1–8 active players per game, and the Whisoo Team &amp; Offsite Pass is $69 one-time for up to 40 players with a receipt.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Option</th><th scope="col">Listed cost</th><th scope="col">Capacity</th><th scope="col">Format</th></tr></thead>
  <tbody>
    <tr><th scope="row">Kahoot! Event Standard</th><td>~$199 one-time (active 30 days)</td><td>Up to 200 participants</td><td>Quiz / trivia / polls</td></tr>
    <tr><th scope="row">Crowdpurr paid plan</th><td>~$49.99/month (auto-renewing unless downgraded)</td><td>100 participants</td><td>Live trivia and polls</td></tr>
    <tr><th scope="row">Jackbox Party Pack</th><td>~$29.99 per pack</td><td>Roughly 1–8 active players per game</td><td>Comedy, drawing, trivia</td></tr>
    <tr><th scope="row" class="is-whisoo">Whisoo Team &amp; Offsite Pass</th><td class="is-whisoo">$69 one-time (PDF receipt, valid 365 days)</td><td class="is-whisoo">Up to 40 players with Tournament Batches</td><td class="is-whisoo">Face-to-face bluffing and strategy — 8 live games</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Prices checked January 2027; confirm current pricing with each vendor. Competitor names and trademarks belong to their respective owners.</p>`,
      },
    ],
    faqIntro:
      'These are the questions HR, People Ops and office managers ask before booking an in-person team social. Answers reflect Whisoo’s live pricing and features as of January 2027.',
    faqs: [
      [
        'How much does Whisoo cost for 40 coworkers?',
        'The $69 Team &amp; Offsite Pass is a one-time purchase for up to 40 players, with a 24-hour room, a key valid 365 days, a commercial license, an instant PDF tax receipt, the 60-minute Run-of-Show and printable QR table cards.',
      ],
      [
        'Is there a free way to test it?',
        'Yes. Claim the $0 Free First Night for up to 10 players (all games, 14-day validity), or email yourself the Host Kit including a solo TV preview pass from the <a href="/?kit=1">Host Kit form</a>.',
      ],
      [
        'Do coworkers need to install an app or create an account?',
        'No. Coworkers scan the QR code on the conference-room TV and play in Safari or Chrome in about 15 seconds. There are no downloads, accounts or passwords.',
      ],
      [
        'Is it appropriate for non-gamers?',
        'Yes. Every game opens with four visual TV briefing cards that teach it in under 60 seconds, and nobody needs trivia knowledge. Most teams start with Remove One because it is immediately understandable.',
      ],
      [
        'Can we expense the Team & Offsite Pass?',
        'Yes. It is a commercial key with an instant Gumroad PDF tax receipt; Whisoo passes are prepaid in USD with VAT shown at checkout, and unused single-use keys are refundable within 14 days.',
      ],
      [
        'Can we run it in Google Meet or Zoom for remote teammates?',
        'You can screen-share the TV tab on Google Meet, Zoom or Teams today while everyone joins from their phones. Native Google Meet and Zoom apps are coming soon.',
      ],
    ],
    related: [
      { href: '/vs/kahoot', title: 'Whisoo vs Kahoot!', desc: 'Quiz events vs face-to-face team games.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches and playlists.' },
      { href: '/games/the-virus-game', title: 'The Virus Game', desc: 'Hidden-role game for 7+ players.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
    ],
    disclaimer:
      'Kahoot!, Crowdpurr and Jackbox are trademarks of their respective owners. Whisoo is not affiliated with, endorsed by or sponsored by any of them. Competitor prices were checked in January 2027 and may change.',
  },

  {
    path: '/for/college-dorm-events',
    metaTitle: 'RA Floor Program & College Event Games for 25 Residents (No App) | Whisoo',
    metaDescription:
      'RA floor program and college event playbook for 25 residents: three free classics plus Whisoo’s $19.99 Big Party Pass (40 players) or $99/90-day Campus Season Pass, no app download.',
    kicker: 'Use case · College & dorm events',
    h1: 'College dorm and club event games for 25 residents (no app download)',
    lead: 'A practical RA and student-activities playbook for welcome weeks, floor programs and club nights: three no-cost classics plus Whisoo’s $19.99 Big Party Pass for 25–40 residents or the $99/90-day Campus Season Pass for repeated events.',
    quickAnswer:
      'For a 25-resident floor program, pair low-cost classics (Mafia, trivia night, paper telephone) with Whisoo’s 8 live TV games: the $19.99 Big Party Pass covers up to 40 players for a 24-hour room, and the $99 Venue &amp; Campus Season Pass gives unlimited 40-player nights for 90 days. Residents scan a QR code in about 15 seconds — no app store download and no accounts.',
    sections: [
      {
        id: 'free-classics',
        heading: 'The 3 free classics to start the night',
        html: `
<p class="direct-answer">Mafia (Werewolf), a pen-and-paper trivia night and paper telephone need almost no budget and break the ice quickly, so they are great openers or backup plans. Each one has a ceiling, though — and that is where a TV-automated game takes over.</p>
<div class="card-grid">
  <article class="info-card">
    <h3>Mafia / Werewolf</h3>
    <p>A classic hidden-role game with paper role slips. Works for about 7–15 residents for 30–45 minutes, but needs one moderator who cannot play.</p>
  </article>
  <article class="info-card">
    <h3>Trivia Night</h3>
    <p>Teams of 4–6 with pen and paper or a slideshow. 30–45 minutes, zero cost — just prepare a question list.</p>
  </article>
  <article class="info-card">
    <h3>Paper Telephone</h3>
    <p>Sheets of paper and pens passed around the circle. 4–12 residents, 20–30 minutes, and guaranteed giggles.</p>
  </article>
</div>`,
      },
      {
        id: 'where-whisoo-fits',
        heading: 'Where Whisoo fits (and why not just those classics)',
        html: `
<p class="direct-answer">The free classics are great for 8–15 residents, but they either need a moderator or run out of players for a 25-person floor. Whisoo lets 25–40 residents play together on one TV: roles and hands stay private on phones, the TV runs the rules and timers, and Tournament Batches split big turnouts into heats.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Activity</th><th scope="col">Players</th><th scope="col">Moderator needed?</th><th scope="col">Setup</th><th scope="col">Cost for 25 residents</th></tr></thead>
  <tbody>
    <tr><th scope="row">Mafia / Werewolf</th><td>Caps around 7–15 comfortably</td><td>Yes — one host runs the night phase</td><td>Paper slips, 5 min</td><td>Free</td></tr>
    <tr><th scope="row">Trivia Night</th><td>Any (in teams of 4–6)</td><td>Yes — someone reads questions</td><td>Question sheet / slides</td><td>Free</td></tr>
    <tr><th scope="row">Paper Telephone</th><td>Caps around 4–12</td><td>Light facilitation</td><td>Paper and pens</td><td>Free</td></tr>
    <tr><th scope="row" class="is-whisoo">Whisoo <span class="whisoo-tag">TV + phones</span></th><td class="is-whisoo">2–40 (25 works with Tournament Batches)</td><td class="is-whisoo">No — the TV runs rules, timers and scoring</td><td class="is-whisoo">Any TV/projector + phones; ~60s</td><td class="is-whisoo">$19.99 one night; $99 for 90 days unlimited</td></tr>
  </tbody>
</table>
</div>`,
      },
      {
        id: 'run-of-show',
        heading: 'Recommended 90-minute floor program run-of-show (25 residents)',
        html: `
<p class="direct-answer">Run Whisoo for the whole 90 minutes with short, varied games: check in, play a fast bluffing opener as a tournament, then a bidding game, then a word or race game before the podium. For a 2-hour+ block, replace the last game with The Virus Game.</p>
<ol class="steps">
  <li><strong>0:00–0:10 · Check-in and QR join.</strong> Residents sign in, grab snacks and scan the QR code on the common-room TV (~15 seconds each). Early arrivals can watch the 10-second preview on the landing page.</li>
  <li><strong>0:10–0:15 · TV briefing.</strong> Four visual cards teach the first game in under 60 seconds; everyone also picks a secret Winning Phrase.</li>
  <li><strong>0:15–0:35 · Remove One tournament (2+ players).</strong> With 25 residents the TV splits into four qualifying heats of 6–7 → 12-player semifinal round (two heats of 6) → 6-player Grand Final. Hosts can pick a fast 1-cycle (6-round) game.</li>
  <li><strong>0:35–0:55 · Time Auction (2+ players).</strong> A 25-player room splits into three heats of 8–9, advancing 12 to the final. Hosts can shorten lots for a 20-minute slot.</li>
  <li><strong>0:55–1:25 · Hidden Word or Rules Race.</strong> Both run heats of 2–8 players; fast, loud and easy for late walk-ins. For a longer event, swap in The Virus Game (25 → three heats of 8–9, top four advance → 12-player Grand Final).</li>
  <li><strong>1:25–1:30 · Podium.</strong> End Session reveals the champion’s Winning Phrase on the TV with confetti and the victory theme.</li>
</ol>`,
      },
      {
        id: 'passes',
        heading: 'Three pass options for campus hosts',
        html: `
<p class="direct-answer">Use the $19.99 Big Party Pass for one 25–40 resident program, the $99 Venue &amp; Campus Season Pass for an RA team or student union running events all semester, or a $0 Free First Night to test with up to 10 residents. The $99 pass is reusable for 90 days of unlimited 40-player nights.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Pass</th><th scope="col">Price</th><th scope="col">Best for</th><th scope="col">Details</th></tr></thead>
  <tbody>
    <tr><th scope="row">Free First Night</th><td>$0</td><td>Testing a floor meeting of 10 or fewer</td><td>Up to 10 players, 12-hour room, valid 14 days, every game</td></tr>
    <tr><th scope="row" class="is-whisoo">Big Party Pass</th><td class="is-whisoo">$19.99 one-time</td><td>One 25–40 resident floor program</td><td class="is-whisoo">1 single-use key, up to 40 players with Tournament Batches, 24-hour room, valid 180 days</td></tr>
    <tr><th scope="row">Venue &amp; Campus Season Pass</th><td>$99 for 90 days</td><td>RA team, student union or club running repeated events</td><td>1 reusable commercial key, unlimited 40-player nights, 24-hour rooms, printable QR table cards + PDF tax receipt</td></tr>
    <tr><th scope="row">Team &amp; Offsite Pass</th><td>$69 one-time</td><td>One commercial campus booking or leadership retreat</td><td>Up to 40 players, 24-hour room, valid 365 days, PDF tax receipt + 60-minute Run-of-Show</td></tr>
  </tbody>
</table>
</div>
<p class="table-note">Note: the Big Party Pass is for personal, campus and club use; commercial venue hosting should use the Venue &amp; Campus Season or Team &amp; Offsite Pass.</p>`,
      },
      {
        id: 'ra-checklist',
        heading: 'RA checklist before doors open',
        html: `
<p class="direct-answer">A smooth 25-resident program comes down to the screen, the Wi-Fi and the QR code. Test them once before residents arrive and the rest of the night runs itself from the TV.</p>
<ul>
  <li><strong>Book a room with a TV or projector</strong> loud enough and large enough for the back row to read the TV stage.</li>
  <li><strong>Test the Wi-Fi and QR join</strong> on two different phones (iOS Safari and Android Chrome) before the event.</li>
  <li><strong>Print QR table cards</strong> if residents are spread across tables; the Venue &amp; Campus Season Pass includes printable QR table cards.</li>
  <li><strong>Pick 2–3 games</strong> and check their durations: Remove One 15–30 min, Time Auction 15–35 min, Hidden Word 20–45 min, The Virus Game 45–120 min.</li>
  <li><strong>Set the host’s 4-digit Recovery PIN</strong> so a co-host can take over if the host phone dies.</li>
  <li><strong>No app download, no accounts:</strong> residents just scan and play in Safari or Chrome.</li>
</ul>`,
      },
    ],
    faqIntro:
      'These are the practical questions RAs, student activities boards and club organizers ask about running game nights for 25–40 students. Whisoo passes are one-time prepaid keys in USD.',
    faqs: [
      [
        'What games work for a 25-person dorm floor program?',
        'Start with a free classic (Mafia, trivia or paper telephone) or go straight to Whisoo: Remove One and Time Auction tournaments handle 25 players with heats, while The Virus Game runs three heats of 8–9 into a 12-player Grand Final. The $19.99 Big Party Pass covers the entire night.',
      ],
      [
        'Do residents need to download an app?',
        'No. Residents scan the QR code on the TV and play in Safari or Chrome in about 15 seconds; there are no downloads, accounts or passwords.',
      ],
      [
        'How much does Whisoo cost for a 25-person event?',
        'The $19.99 Big Party Pass covers up to 40 players for a 24-hour room and is valid 180 days. For repeated events, the $99 Venue &amp; Campus Season Pass covers unlimited 40-player nights for 90 days.',
      ],
      [
        'Is the $99 Campus Season Pass reusable?',
        'Yes. You get one reusable commercial host key for 90 days, unlimited 40-player nights with 24-hour rooms, printable QR table cards and a PDF tax receipt.',
      ],
      [
        'Can we get a receipt for student activities funding?',
        'Yes. The Venue &amp; Campus Season Pass and Team &amp; Offsite Pass are commercial keys with an instant Gumroad PDF tax receipt; every pass shows VAT at checkout.',
      ],
      [
        'What if some residents do not have a phone?',
        'Players join in any modern phone or tablet browser via the QR code or room link, so residents can pair up or borrow a device; the host laptop stays on the TV.',
      ],
    ],
    related: [
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches explained with real math.' },
      { href: '/for/board-game-cafes-and-coliving', title: 'Cafés & coliving nights', desc: 'Midweek zero-staff events using the $99 Venue Pass.' },
      { href: '/games/remove-one', title: 'Remove One', desc: 'Fast bluffing opener for 2+ players.' },
      { href: '/games/hidden-word', title: 'Hidden Word', desc: 'AI-scored word-clue guessing game.' },
    ],
    disclaimer:
      'Whisoo is an independent product and is not affiliated with any college or university. Pass features and prices are as of January 2027 and may change.',
  },

  {
    path: '/for/board-game-cafes-and-coliving',
    metaTitle: 'Board Game Café & Coliving Midweek Event Ideas + Venue Pass | Whisoo',
    metaDescription:
      'Midweek event playbook for board-game cafés and coliving spaces: a zero-staff TV + QR game night using the $99/90-day reusable Venue & Campus Season Pass and printable QR table cards.',
    kicker: 'Use case · Venues, cafés & coliving',
    h1: 'Midweek event ideas for board-game cafés and coliving spaces',
    lead: 'A zero-staff social format for quiet Tuesday and Wednesday nights: one host opens Whisoo on a TV, guests scan a QR code, and the room plays 2–40 player bluffing games while your team keeps serving. Built around the $99/90-day Venue &amp; Campus Season Pass.',
    quickAnswer:
      'The $99 Venue &amp; Campus Season Pass gives venues one reusable commercial host key for unlimited 40-player nights over 90 days, with 24-hour rooms, printable QR table cards and a PDF tax receipt. Setup takes about 60 seconds on any TV or projector; guests join free from their phones in ~15 seconds with no app and no account.',
    sections: [
      {
        id: 'why-midweek',
        heading: 'Why midweek events matter for venues',
        html: `
<p class="direct-answer">Tuesday and Wednesday nights are usually the quietest shifts for cafés, board-game bars and coliving lounges. A repeatable TV-and-phone game night fills those seats with a low-staff, low-cost event that keeps guests in the room for 60–120 minutes and naturally drives food and drink sales.</p>
<p>Because the TV runs the rules, timers and scoring, one staff member is enough for setup and the room largely runs itself. At $99 for 90 days, the pass costs about <strong>$1.10 per day</strong> — even hosting only two nights a week for twelve weeks works out to about <strong>$4.13 per event</strong>, and one monthly event works out to roughly <strong>$8.25 per night</strong>.</p>`,
      },
      {
        id: 'session-flow',
        heading: 'What a 2-hour midweek session looks like',
        html: `
<p class="direct-answer">A 2-hour session runs as three blocks: a light opener for early arrivals, a crowd-favourite feature game, and a tense finale for the people who stay late. The 24-hour room window means walk-ins can join between games without resetting the room.</p>
<ol class="steps">
  <li><strong>18:30–18:45 · Setup.</strong> Plug a laptop into the TV or projector, open the host link, and place the printable QR table cards. This takes about 60 seconds.</li>
  <li><strong>18:45–19:00 · Arrival and join.</strong> Guests scan the QR code (~15 seconds each) and add a secret Winning Phrase; the TV runs the 4-card briefing in under 60 seconds.</li>
  <li><strong>19:00–19:25 · Opener: Remove One or Equation High-Low.</strong> Short, loud, easy to drop into with 2+ players — and easy for late arrivals to join before the next game starts.</li>
  <li><strong>19:25–19:55 · Feature: Time Auction or Rules Race.</strong> Both run 15–35 minutes and keep a mixed table engaged; Time Auction works best with 2–10 per heat, Rules Race with 2–8.</li>
  <li><strong>19:55–20:30 · Finale: The Virus Game or Gem Black Market.</strong> For the crowd that stays late: hidden-role deduction for 7+ or forced-swap trading for 8+. Larger groups split into heats automatically.</li>
</ol>`,
      },
      {
        id: 'table-cards',
        heading: 'Printable QR table cards and signage',
        html: `
<p class="direct-answer">Printable QR table cards let guests join without waiting for staff help, and the Venue &amp; Campus Season Pass includes printable QR table cards plus a PDF tax receipt. Place a card on each table, show the same QR code on the TV, and guests are in within 15 seconds.</p>
<p>The TV stage carries the room: large briefings, live timers, boards and dramatic reveals are readable from across a busy bar or lounge. Staff do not need to learn the rules to hand out cards — the TV teaches every game automatically.</p>`,
      },
      {
        id: 'staffing-revenue',
        heading: 'Staffing and revenue math for a 40-seat room',
        html: `
<p class="direct-answer">One staff member can run the first 10 minutes — opening the TV and handing out cards — and then get back to service while the TV hosts the game. For a 40-seat room, that turns a quiet midweek shift into a booked event with very little labour cost.</p>
<p>An illustrative scenario: 30 guests on a Wednesday evening, staying 90 minutes and spending $8–$12 each on drinks and snacks, is roughly <strong>$240–$360</strong> in incremental sales. The $99 Venue &amp; Campus Season Pass covers unlimited 40-player nights for 90 days, so the pass is usually covered by a single busy night. Compare that with a $19.99 Big Party Pass for a one-off personal or club event, or a $69 Team &amp; Offsite Pass for a single corporate booking.</p>
<p class="table-note">Illustrative figures only — actual spend depends on your menu, neighbourhood and event promotion.</p>`,
      },
      {
        id: 'coliving',
        heading: 'Coliving and community nights',
        html: `
<p class="direct-answer">For coliving operators, Whisoo is a built-in community-night format: newcomers and long-term residents mix across one TV without a facilitator. Run it weekly as a “meet the house” night with a 15-minute opener, or monthly as a bigger tournament.</p>
<ul>
  <li><strong>Weekly mixer:</strong> Remove One opener (15–30 min) → Time Auction (15–35 min) → open game time; guests join whenever they arrive inside the 24-hour room.</li>
  <li><strong>Monthly tournament:</strong> Rules Race or Hidden Word heats → The Virus Game heats of 7–12 → Grand Final for up to 40 residents.</li>
  <li><strong>No in-app chat:</strong> players actually talk to each other across the room, which is the point of a community night.</li>
  <li><strong>Printable QR table cards and a PDF receipt</strong> are included with the $99 Venue &amp; Campus Season Pass.</li>
</ul>`,
      },
      {
        id: 'passes',
        heading: 'Which pass fits a venue or café?',
        html: `
<p class="direct-answer">Commercial venues should use the $99 Venue &amp; Campus Season Pass for unlimited 40-player nights over 90 days, or the $69 Team &amp; Offsite Pass for a single corporate booking. The $0 Free First Night (up to 10 players) is the easiest way to test the format on a quiet night.</p>
<div class="table-wrap">
<table>
  <thead><tr><th scope="col">Pass</th><th scope="col">Price</th><th scope="col">Best for</th><th scope="col">Details</th></tr></thead>
  <tbody>
    <tr><th scope="row">Free First Night</th><td>$0</td><td>Testing the format with up to 10 guests</td><td>Every live game, 12-hour room, valid 14 days</td></tr>
    <tr><th scope="row">Game Night Pass</th><td>$5.99</td><td>A one-off private booking of up to 12</td><td>12 players, 12-hour room, valid 180 days</td></tr>
    <tr><th scope="row">Big Party Pass</th><td>$19.99</td><td>Occasional personal, campus or club event of up to 40</td><td>40 players with Tournament Batches, 24-hour room, valid 180 days</td></tr>
    <tr><th scope="row">Team &amp; Offsite Pass</th><td>$69</td><td>Single corporate booking of up to 40</td><td>Commercial key, 24-hour room, valid 365 days, PDF receipt + 60-minute Run-of-Show</td></tr>
    <tr><th scope="row" class="is-whisoo">Venue &amp; Campus Season Pass</th><td class="is-whisoo">$99 / 90 days</td><td class="is-whisoo">Cafés, board-game bars, coliving lounges running repeated events</td><td class="is-whisoo">1 reusable commercial key, unlimited 40-player nights, 24-hour rooms, printable QR table cards + PDF tax receipt</td></tr>
  </tbody>
</table>
</div>`,
      },
    ],
    faqIntro:
      'These are the practical questions café owners, bar managers and coliving hosts ask before adding a midweek Whisoo night. Commercial venue hosting requires a commercial key (Venue &amp; Campus Season or Team &amp; Offsite Pass).',
    faqs: [
      [
        'How does Whisoo work for a board-game café?',
        'Put the TV stage on a screen in the room, open the host link on a laptop, and place printable QR table cards on the tables. Guests scan a QR code and join in about 15 seconds in Safari or Chrome — one staff member sets it up in about a minute, and the TV teaches the rules.',
      ],
      [
        'How much does a venue pay?',
        'The $99 Venue &amp; Campus Season Pass gives one reusable commercial host key for 90 days of unlimited 40-player nights with 24-hour rooms. For a single corporate booking, the $69 Team &amp; Offsite Pass covers up to 40 players for one 24-hour room and is valid 365 days.',
      ],
      [
        'Do guests need to download an app or create an account?',
        'No. Guests scan the QR code and play in their phone browser; there are no downloads, accounts or passwords, and friends always play free.',
      ],
      [
        'Can walk-ins join during the session?',
        'Yes. The room stays open for 24 hours on the Venue pass, so hosts can run multiple games in one session and invite walk-ins to scan the QR code between games. The pass supports up to 40 players per room.',
      ],
      [
        'What equipment does a venue need?',
        'Any TV, projector or laptop connected to the internet, a stable Wi-Fi network, and guests’ phones. No gaming console, app install or dedicated hardware is required.',
      ],
      [
        'Is commercial use included?',
        'Yes on the commercial keys: the Venue &amp; Campus Season Pass and Team &amp; Offsite Pass both include commercial use and a PDF tax receipt. The Big Party Pass is intended for personal, campus and club use, not commercial venue hosting.',
      ],
    ],
    related: [
      { href: '/for/college-dorm-events', title: 'College & dorm events', desc: 'Campus playbook using the $99 Season Pass.' },
      { href: '/for/large-groups', title: 'Games for 15–40 players', desc: 'Tournament Batches for busy rooms.' },
      { href: '/games/time-auction', title: 'Time Auction', desc: 'Great midweek feature game for 2–40 players.' },
      { href: '/games/gem-black-market', title: 'Gem Black Market', desc: 'Late-night finale for 8+ players.' },
    ],
    disclaimer:
      'Whisoo is an independent product. Pricing, pass features and room limits are as of January 2027 and may change; check the pricing section on whisoo.com for current details.',
  },
];
