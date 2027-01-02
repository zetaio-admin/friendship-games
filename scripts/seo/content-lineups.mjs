// 3 Player-Count Lineup SEO pages (/lineups/8-players, /lineups/12-players, /lineups/20-plus-players)
// Zero third-party show trademarks, zero AI tells, honest player/heat descriptions.

export const LINEUP_PAGES = [
  {
    path: '/lineups/8-players',
    kicker: 'BEST LINEUP · 8 PLAYERS',
    metaTitle: 'Best TV + Phone Game Night Lineup for 8 Players — Whisoo',
    metaDescription:
      'A ready-to-run 90-minute TV and phone game night lineup for 8 players: Remove One, Russian Roulette, and Gem Black Market on one shared scoreboard.',
    h1: 'The best 8-player TV & phone game night lineup',
    lead:
      'At 8 players, every live Whisoo game unlocks at one table. Start with Remove One to warm up the room, escalate into Russian Roulette or Time Auction, and close with Gem Black Market on one shared scoreboard.',
    heroActions: [
      { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
      { href: '/pricing', label: 'See Passes', style: 'btn-outline' },
    ],
    sections: [
      {
        id: 'sweet-spot',
        heading: 'Why 8 players is the sweet spot for bluffing games',
        directAnswer:
          'Eight seats is large enough for real alliances, secret roles, and double-crosses, yet small enough that everyone hears every accusation across the living room without needing a microphone or heats.',
        html: `<p>Every game in Whisoo runs directly at one table with 8 players. Friends scan the TV QR code in Safari or Chrome in about 15 seconds, and scores carry automatically across all three games to a final Victory Podium.</p>`,
      },
      {
        id: 'playlist',
        heading: 'Recommended 90-minute 8-player playlist',
        directAnswer:
          'Run Remove One first as a 20-minute icebreaker, Time Auction or Russian Roulette second to raise tension, and Gem Black Market third as the alliance-heavy finale.',
        html: `<ul>
          <li><strong>Game 1 — <a href="/games/remove-one">Remove One</a> (15–25 min):</strong> Fast card-bluffing warmup. Everyone gets the rules by Round 2.</li>
          <li><strong>Game 2 — <a href="/games/russian-roulette">Russian Roulette</a> (20–25 min) or <a href="/games/time-auction">Time Auction</a> (20 min):</strong> High-nerve bluffing where secret moves trigger loud table reactions.</li>
          <li><strong>Game 3 — <a href="/games/gem-black-market">Gem Black Market</a> (35 min):</strong> Unlocks at 8 players — forced swaps, hidden bombs, and secret partner multipliers.</li>
        </ul>`,
      },
    ],
    faqIntro: 'Answers to the most common questions hosts ask before running an 8-player TV and phone game night on Whisoo.',
    faqs: [
      [
        'Can I run an 8-player night on the free trial?',
        'Yes. The 14-day Free Trial supports up to 12 players with every live game unlocked and unlimited test and play rooms (1 active room at a time).',
      ],
      [
        'What if a 9th or 10th friend shows up late?',
        'They scan the same TV QR code and join between games cleanly. All 8 live games handle 9 or 10 players with zero exact-headcount dead ends.',
      ],
      [
        'Do guests need to download an app?',
        'No. Everyone joins in Safari or Chrome straight from the TV QR code.',
      ],
      [
        'How long does setup take before guests arrive?',
        'Under a minute. Open your host link on your TV or laptop, scan with your own phone to test, and leave the QR lobby on screen.',
      ],
      [
        'Does the host have to sit out as moderator?',
        'Never. The TV runs every timer, briefing card, and reveal automatically so the host plays in the exact same room.',
      ],
    ],
    related: [
      { href: '/lineups/12-players', title: 'Best lineup for 12 players', desc: 'A 2-hour playlist featuring The Virus Game and Time Auction.' },
      { href: '/games/remove-one', title: 'Remove One guide', desc: 'Rules, strategy tips, and host settings for the fastest warmup.' },
      { href: '/games/gem-black-market', title: 'Gem Black Market guide', desc: 'Forced swaps, hidden bombs, and secret partner multipliers.' },
      { href: '/for/mind-game-night', title: 'TV mind-game night at home', desc: 'How to set up your living room for a broadcast-style game show.' },
    ],
    disclaimer: 'Whisoo is an independent browser game platform. Game durations and player recommendations reflect live Whisoo settings.',
  },
  {
    path: '/lineups/12-players',
    kicker: 'BEST LINEUP · 12 PLAYERS',
    metaTitle: 'Best TV + Phone Game Night Lineup for 12 Players — Whisoo',
    metaDescription:
      'A tested 2-hour TV and phone game night lineup for 12 players: Remove One, Time Auction, and The Virus Game on one shared scoreboard.',
    h1: 'The best 12-player TV & phone game night lineup',
    lead:
      'Twelve players is the peak single-table size for Whisoo — every live game fits all 12 guests without needing heats, and it is fully covered by the 14-day Free Trial and the $29 Host Year Pass.',
    heroActions: [
      { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
      { href: '/pricing', label: 'See Passes', style: 'btn-outline' },
    ],
    sections: [
      {
        id: 'pacing',
        heading: 'How to pace a 12-player living-room show',
        directAnswer:
          'Start with two punchy 20-minute games where everyone acts simultaneously on their phones, then save the 60-minute hidden-role centerpiece for once the room is loud and loose.',
        html: `<p>Twelve people is where traditional board games break down — rulebooks take 30 minutes and someone gets stuck running the deck. Whisoo puts four visual briefing cards on the TV so all 12 guests start Round 1 in under a minute.</p>`,
      },
      {
        id: 'playlist',
        heading: 'Recommended 2-hour 12-player playlist',
        directAnswer:
          'Play Remove One first, Time Auction second, and The Virus Game third for the full 12-seat hidden-role experience.',
        html: `<ul>
          <li><strong>Game 1 — <a href="/games/remove-one">Remove One</a> (20 min):</strong> Simultaneous phone choices keep all 12 players moving fast with zero downtime.</li>
          <li><strong>Game 2 — <a href="/games/time-auction">Time Auction</a> (25 min):</strong> Blind hold-to-bid clock auctions where 12 people stare each other down in dead silence.</li>
          <li><strong>Game 3 — <a href="/games/the-virus-game">The Virus Game</a> (60 min):</strong> The full 12-seat outbreak experience with hidden roles, secret contacts, and automated TV reveals.</li>
        </ul>`,
      },
    ],
    faqIntro: 'Answers to the most common questions hosts ask before running a 12-player TV and phone game night on Whisoo.',
    faqs: [
      [
        'Does the 14-day Free Trial support all 12 players?',
        'Yes. For 14 days your free host link unlocks up to 12 players and every live game.',
      ],
      [
        'Which pass covers regular 12-player nights after the trial?',
        'The one-time $29 Host Year Pass gives you unlimited 12-player nights for 365 days with zero auto-renewal.',
      ],
      [
        'What if 13 or 15 people end up showing up?',
        'Upgrade to the $19.99 Big Party Pass (up to 40 players). Whisoo automatically splits 15–40 guests into balanced Tournament heats.',
      ],
      [
        'Can 12 people play Russian Roulette together?',
        'Yes. Russian Roulette supports 3 to 12 seated players around the animated TV cylinder.',
      ],
      [
        'How do we avoid phone-battery or Wi-Fi hiccups with 12 phones?',
        'Set a 4-digit Recovery PIN when creating the room so you can reclaim host control from another device in seconds if needed.',
      ],
    ],
    related: [
      { href: '/lineups/8-players', title: 'Best lineup for 8 players', desc: '90-minute living-room playlist unlocking all 8 games.' },
      { href: '/lineups/20-plus-players', title: 'Best lineup for 20+ players', desc: 'How Tournament Batches scale up to 40 guests.' },
      { href: '/games/the-virus-game', title: 'The Virus Game guide', desc: 'Hidden roles, cures, and outbreak rules for 7–12+ seats.' },
      { href: '/games/time-auction', title: 'Time Auction guide', desc: 'Blind all-pay clock bidding rules and host pacing tips.' },
    ],
    disclaimer: 'Whisoo is an independent browser game platform. Game durations and player recommendations reflect live Whisoo settings.',
  },
  {
    path: '/lineups/20-plus-players',
    kicker: 'BEST LINEUP · 20 TO 40 PLAYERS',
    metaTitle: 'Best TV + Phone Party Game Lineup for 20 to 40 Players — Whisoo',
    metaDescription:
      'How to run a live TV and phone tournament for 20, 30, or 40 players using Whisoo Tournament Batches: Remove One, Time Auction, and Gem Black Market.',
    h1: 'The best 20 to 40-player TV & phone tournament lineup',
    lead:
      'With 20 to 40 guests, Whisoo Tournament Batches automatically splits the room into balanced Qualifying Heats and a Grand Final on one big screen — zero manual brackets or spreadsheets.',
    heroActions: [
      { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
      { href: '/pricing', label: 'See 40-Player Passes', style: 'btn-outline' },
    ],
    sections: [
      {
        id: 'heats',
        heading: 'How Tournament Batches scale one TV to 40 players',
        directAnswer:
          'When more than 12–15 players join a room, the host taps Tournament mode and Whisoo automatically shuffles everyone into balanced heats, displays who is up next on the TV, and advances top scorers into a Grand Final.',
        html: `<p>Whether you are hosting a 25-person birthday, a college dorm social, or a 40-person company offsite, nobody downloads an app and you never manually juggle spreadsheets or brackets.</p>`,
      },
      {
        id: 'playlist',
        heading: 'Recommended 60–90 minute large-group playlist',
        directAnswer:
          'Pick fast, legible games whose TV reveals play great to a crowd: Remove One (1 cycle heats), Time Auction, and Gem Black Market or Hidden Word.',
        html: `<ul>
          <li><strong>Event 1 — <a href="/games/remove-one">Remove One</a> (1-cycle heats):</strong> Clashing numbers on the big screen get instant laughs from the whole crowd.</li>
          <li><strong>Event 2 — <a href="/games/time-auction">Time Auction</a> (quick heats):</strong> Watching finalists burn seconds off their clocks in silence is pure broadcast drama.</li>
          <li><strong>Event 3 — <a href="/games/gem-black-market">Gem Black Market</a> or <a href="/games/hidden-word">Hidden Word</a>:</strong> Big-table alliance swaps or AI-scored word clues to crown the night’s champion.</li>
        </ul>`,
      },
    ],
    faqIntro: 'Answers to the most common questions hosts ask before running a 20 to 40-player tournament night on Whisoo.',
    faqs: [
      [
        'Which pass supports 20 to 40 players?',
        'The $19.99 Big Party Pass covers personal, birthday, dorm, and club events up to 40 players (24-hour room). For companies and recurring venues, choose the $69 Team & Offsite Pass, $99 90-day Venue Season, or $299 Annual Team & Venue Pass.',
      ],
      [
        'Can I test the TV setup before buying a 40-player pass?',
        'Yes. Start with the 14-day Free Trial (up to 12 players) to test your projector, Wi-Fi, and TV pairing lock before the big day.',
      ],
      [
        'Is there a Run-of-Show guide for corporate offsites?',
        'Yes. Both the $69 Team & Offsite Pass and the $299 Annual Team & Venue Pass include a 60-minute Run-of-Show guide, printable QR table cards, and an instant Gumroad PDF tax invoice.',
      ],
      [
        'How long do 40-player rooms stay open?',
        'Every 40-player pass includes a full 24-hour live room window.',
      ],
      [
        'Do all 40 guests need accounts or app downloads?',
        'No. Guests scan the TV QR code (or printable table QR cards) and join straight in Safari or Chrome.',
      ],
    ],
    related: [
      { href: '/for/large-groups', title: 'Large groups (15–40 players)', desc: 'Complete guide to running big parties on one TV.' },
      { href: '/for/team-offsites', title: 'Team offsites & socials', desc: '60-minute Run-of-Show and corporate passes up to 40 coworkers.' },
      { href: '/lineups/12-players', title: 'Best lineup for 12 players', desc: 'Peak single-table playlist with zero heats needed.' },
      { href: '/games/remove-one', title: 'Remove One guide', desc: 'Fast bluffing game ideal for 1-cycle tournament heats.' },
    ],
    disclaimer: 'Whisoo is an independent browser game platform. Game durations and tournament heat recommendations reflect live Whisoo settings.',
  },
];
