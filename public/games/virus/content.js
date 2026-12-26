// All player-facing copy for The Virus Game: role cards, tips, secrecy guide,
// full rules (phone), TV slides, and event/notice formatting.
import { esc } from '/js/shared/util.js';

export const ROLE_ORDER = ['terrorist', 'citizen', 'researcher', 'journalist', 'officer', 'fanatic'];

// Cameo emblem for a living contestant — a classical profile bust with a
// swept hairline, brow and draped shoulders, drawn in ink on the cream medallion.
export const HUMAN_ICON =
  '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"> <path d="M31 8C22.5 8 16.8 13.8 16.8 21.5 16.8 25.6 18 29.4 20.4 32.6L21.6 39.8C21.6 42.8 20.4 45.2 18.2 46.8 12.6 49.8 9.4 54.8 8.8 61H55.2C54.6 54.2 50.4 49.2 43.4 47.2 40.6 46.2 38.8 44.4 38.6 42V39C40.8 38.6 42.2 37.2 42.6 35.4L40.5 34.5C41.5 33.9 41.7 33 40.9 32.4L42.8 31.7C42.4 30.8 41.5 30.4 40.3 30.6L40.9 29.6C43.8 29.4 45.6 28.4 45.3 27.2 44.8 25.6 43.2 23.6 42.8 21.4 43.4 19.6 44.2 17.4 44.2 15.2 44.2 10.8 39.4 8 31 8Z" fill="currentColor" fill-opacity=".14"/> <path d="M42.8 13.4C37.6 11.4 30.8 11.8 25.6 15 21.4 17.6 19.2 21.6 19 26" stroke-width="2.2"/> <path d="M40.8 10.8C35 9.4 28.4 10.6 23.6 14.4" stroke-width="2.2"/> <path d="M38.4 21.9C39.4 21.3 40.5 21.2 41.5 21.6" stroke-width="2"/> <path d="M39.4 24.4C40.1 24 40.9 23.9 41.6 24.2" stroke-width="1.9"/> <path d="M18.6 52.2C24.6 53.6 30.6 56.6 34.4 61" stroke-width="2"/> <path d="M26 49.2C30.6 50.8 34.4 53.6 36.8 57.8" stroke-width="2"/> </svg>';

export const ROLE_META = {
  terrorist: {
    name: 'Terrorist',
    short: 'Terrorist',
    team: 'terrorist',
    teamLabel: 'Terrorist team',
    color: '#f0645f',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"> <circle cx="32" cy="32" r="13.5" fill="currentColor" fill-opacity=".14"/> <circle cx="32" cy="32" r="7.6" stroke-width="2"/> <circle cx="27.2" cy="29.4" r="2.5" fill="currentColor" stroke="none"/> <circle cx="36.4" cy="28.6" r="2" fill="currentColor" stroke="none"/> <circle cx="32.4" cy="36.8" r="2.8" fill="currentColor" stroke="none"/> <path d="M32 18.5V10M32 45.5V54M18.5 32H10M45.5 32H54"/> <circle cx="32" cy="7.2" r="2.8" fill="currentColor" stroke="none"/> <circle cx="32" cy="56.8" r="2.8" fill="currentColor" stroke="none"/> <circle cx="7.2" cy="32" r="2.8" fill="currentColor" stroke="none"/> <circle cx="56.8" cy="32" r="2.8" fill="currentColor" stroke="none"/> <path d="M41.5 41.5L48 48M22.5 22.5L16 16M41.5 22.5L48 16M22.5 41.5L16 48"/> <circle cx="50.4" cy="50.4" r="2.5" fill="currentColor" stroke="none"/> <circle cx="13.6" cy="13.6" r="2.5" fill="currentColor" stroke="none"/> <circle cx="50.4" cy="13.6" r="2.5" fill="currentColor" stroke="none"/> <circle cx="13.6" cy="50.4" r="2.5" fill="currentColor" stroke="none"/> <circle cx="32" cy="22.2" r="1.1" fill="currentColor" stroke="none"/> <circle cx="24.6" cy="36.2" r="1.1" fill="currentColor" stroke="none"/> <circle cx="38.8" cy="35.4" r="1.1" fill="currentColor" stroke="none"/> </svg>',
  },
  citizen: {
    name: 'Ordinary Citizen',
    short: 'Citizen',
    team: 'citizen',
    teamLabel: 'Citizen team',
    color: '#e6eaf2',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"> <path d="M32 18.5 35.1 26.8 43.9 27.1 37.1 32.6 39.5 41.1 32 36.2 24.5 41.1 26.9 32.6 20.1 27.1 28.9 26.8Z" fill="currentColor" fill-opacity=".28"/> <g fill="currentColor" fill-opacity=".2" stroke-width="2.2"><path d="M39.1 53.9 Q44.9 56.4 49.1 50.6 Q42.3 48.4 39.1 53.9Z M49.1 47.4 Q55.4 46.7 56.1 39.6 Q49.1 41.1 49.1 47.4Z M54.5 36.8 Q59.6 33.0 56.7 26.5 Q51.4 31.3 54.5 36.8Z M53.9 24.9 Q56.4 19.1 50.6 14.9 Q48.4 21.7 53.9 24.9Z M43.0 48.9 Q48.1 49.8 50.0 44.4 Q44.3 43.9 43.0 48.9Z M50.0 41.2 Q54.8 39.4 53.8 33.7 Q48.6 36.2 50.0 41.2Z M52.2 30.9 Q55.5 27.0 51.7 22.6 Q48.5 27.4 52.2 30.9Z"/></g> <g fill="currentColor" fill-opacity=".2" stroke-width="2.2" transform="matrix(-1 0 0 1 64 0)"><path d="M39.1 53.9 Q44.9 56.4 49.1 50.6 Q42.3 48.4 39.1 53.9Z M49.1 47.4 Q55.4 46.7 56.1 39.6 Q49.1 41.1 49.1 47.4Z M54.5 36.8 Q59.6 33.0 56.7 26.5 Q51.4 31.3 54.5 36.8Z M53.9 24.9 Q56.4 19.1 50.6 14.9 Q48.4 21.7 53.9 24.9Z M43.0 48.9 Q48.1 49.8 50.0 44.4 Q44.3 43.9 43.0 48.9Z M50.0 41.2 Q54.8 39.4 53.8 33.7 Q48.6 36.2 50.0 41.2Z M52.2 30.9 Q55.5 27.0 51.7 22.6 Q48.5 27.4 52.2 30.9Z"/></g> <path d="M27 56.5C29.8 54.8 34.2 54.8 37 56.5L39.5 54.5 38.6 58 36.6 59.6 32 57.8 27.4 59.6 25.4 58 24.5 54.5Z" fill="currentColor" fill-opacity=".28" stroke-width="2"/> </svg>',
  },
  researcher: {
    name: 'Researcher',
    short: 'Researcher',
    team: 'citizen',
    teamLabel: 'Citizen team',
    color: '#34d399',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M25 8h14M28 8v15L13 47a5.5 5.5 0 0 0 4.8 8h28.4A5.5 5.5 0 0 0 51 47L36 23V8" fill="currentColor" fill-opacity=".08"/><path d="M20 40h24"/><path d="M17.5 46c4-2.5 8-2.5 12 0s8 2.5 12 0 5.5-2.3 7-1.5" stroke-width="2.2"/><circle cx="27" cy="50" r="2.2" fill="currentColor" stroke="none"/><circle cx="36" cy="46.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="40.5" cy="51.5" r="1.4" fill="currentColor" stroke="none"/><path d="M32 3v2.5M14 12.5l1.8 1.8M50 12.5l-1.8 1.8" stroke-width="1.8"/></svg>',
  },
  journalist: {
    name: 'Journalist',
    short: 'Journalist',
    team: 'citizen',
    teamLabel: 'Citizen team',
    color: '#9a8cff',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 34c6-9 15-15 26-15s20 6 26 15c-6 9-15 15-26 15S12 43 6 34z" fill="currentColor" fill-opacity=".08"/><circle cx="32" cy="34" r="9.5" fill="currentColor" fill-opacity=".16"/><circle cx="32" cy="34" r="9.5"/><circle cx="32" cy="34" r="4.2" fill="currentColor" stroke="none"/><path d="M32 3v6M13 9l3.5 5M4 24l6 2M60 24l-6 2M51 9l-3.5 5" stroke-width="2.2"/><path d="M17 52l-3 5M47 52l3 5M32 54v5" stroke-width="2"/></svg>',
  },
  officer: {
    name: 'Officer',
    short: 'Officer',
    team: 'neutral',
    teamLabel: 'Neutral',
    color: '#60a5fa',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"> <path d="M29 19.5H53.5C55.8 19.5 57 21 57 23.2V26H29Z" fill="currentColor" fill-opacity=".14"/> <path d="M50.5 16.6V19.5" stroke-width="2.2"/> <path d="M32.4 29.3H48.5" stroke-width="1.9"/> <path d="M20.4 21.4C20.6 18.4 22.8 16.4 25.4 16.4 27.2 16.4 28.4 17.6 28.4 19.2 28.4 20.8 27.2 21.8 25.8 21.6" stroke-width="2.3"/> <path d="M19.2 23.2H28.8V32.8H23Z" fill="currentColor" fill-opacity=".12"/> <path d="M23 32.8L18.8 45C17.6 48.6 19.4 51.8 22.8 52.6 26.2 53.2 29.2 51.4 30.6 48.2L35.4 36.2H36.8"/> <path d="M33.6 33.8C36.4 37.2 35.6 41.4 31.2 41.8"/> <path d="M32.6 34.2C31.6 35.6 31.8 37.2 33.2 38" stroke-width="2.2"/> <path d="M59.6 18.4l2.5-2.3M60 22.7h3.2M58.8 26.3l2.5 2.4" stroke-width="2.2"/> </svg>',
  },
  fanatic: {
    name: 'Fanatic',
    short: 'Fanatic',
    team: 'neutral',
    teamLabel: 'Neutral',
    color: '#f0a35c',
    icon: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M34 6c2 10 15 16 15 30a17 17 0 0 1-34 0c0-7 4-12 7-16 1 5 3 7 6 9 0-9 1-16 6-23z" fill="currentColor" fill-opacity=".12"/><path d="M32 54c-6 0-10.5-4.2-10.5-10 0-4.5 2.5-7.5 5.5-10.5 1 3.2 2 4.8 4 6.2 0-3.5 1-7 2.5-9.7 3.8 4.2 9 8 9 14 0 5.8-4.5 10-10.5 10z" fill="currentColor" fill-opacity=".28"/><path d="M14 19l3 3M50 19l-3 3M32 3v3" stroke-width="2"/></svg>',
  },
};

export function roleName(role) {
  return ROLE_META[role]?.name || role;
}

export function formatRoleCounts(roleTable) {
  return ROLE_ORDER.filter((r) => roleTable[r] > 0)
    .map((r) => `${roleTable[r]} ${roleTable[r] === 1 ? roleName(r) : roleName(r) + 's'}`)
    .join(' · ');
}

export function roleCountsList(roleTable) {
  return ROLE_ORDER.filter((r) => roleTable[r] > 0)
    .map(
      (r) =>
        `<div class="rc-row" style="--rc:${ROLE_META[r].color}"><span class="rc-ico">${ROLE_META[r].icon}</span><span class="rc-name">${esc(roleName(r))}${roleTable[r] > 1 ? 's' : ''}</span><span class="rc-count">×${roleTable[r]}</span></div>`,
    )
    .join('');
}

// ---------------------------------------------------------------------------
// Role cards (shown privately on phones)
// ---------------------------------------------------------------------------

const TIPS_FOR_ALL = [
  'The app has no chat. Whisper, pass notes, pull people aside, use hand signals — secret conversation is part of the game. Be careful who is watching you do it.',
  'Everyone\'s number is public. Learn the circle: if #4 is infected, #3 and #5 are next, then #2 and #6, and so on. Numbers wrap around from 1 to N.',
  'Watch the TV at the start of every round. Cure progress, virus deaths, and the number of infected players are the only official truth. Compare them with what people claim.',
  'Nobody\'s role claim can be verified while they are alive — anyone can claim to be the Officer, Journalist, Researcher, or a plain citizen. Even the person who dies as an "Ordinary Citizen" might have been the secret antibody holder (and the TV will never tell you).',
  'You can use your abilities at any moment during a round, but many are once per round or once per game. Check your phone before the round ends — a missed shot or investigation is lost forever.',
  'The timer is real. Rounds end automatically when the clock hits zero. The host can also end a round early, so don\'t save your move for the last second.',
  'Your phone is private. Shield your screen, don\'t read results aloud, and never hand your phone to someone else.',
  'You are allowed to lie, bluff, and spread false information. You are also allowed to say nothing at all.',
  'Every player can seal ONE role guess per game on another living player (never yourself or a teammate). The TV announces only that someone guessed that player\'s role — never the guesser and never the guessed role; guesses are revealed and scored at the end. Correct guess: guesser +2, guessed player −1. Wrong guess: guesser −1. At game end, every player whose character was correctly guessed the fewest times (often zero) receives the Secret Keeper bonus: +3 points. Telling someone your character — or letting them work it out — is expensive.',
];

export const GENERAL_TIPS = [...TIPS_FOR_ALL];

export const SECRECY_GUIDE = {
  title: 'Should I keep my identity secret?',
  intro:
    'There is no rule forcing you to tell the truth about your character. Your identity is information, and information is the real currency of this game. The points system backs this up: sealed role guesses reward players whose characters stay unreadable and punish players who hand out their identities. Here is how to think about sharing it.',
  whyHide: [
    'Revealing a powerful role makes you a target. Each Terrorist has a bullet, and they can kill you at any moment once they believe you are dangerous.',
    'The Terrorist team wins as soon as every citizen is dead — every Ordinary Citizen (including the antibody holder), every Researcher and the Journalist. They will happily spend a bullet on a revealed Officer, Journalist, or Researcher. In an 8-player game, if round 7 ends with any Terrorist alive, they win.',
    'A revealed Researcher becomes a target before the cure is finished. A revealed Officer gets shot before they can shoot. A revealed Journalist stops learning anything useful because everyone starts hiding from them.',
    'Claims are cheap: anyone can claim your role. If a Terrorist claims to be the Journalist too, your truthful claim may not even be believed.',
    'Your role is not proof of anything until you die or make verifiable things happen. Silence keeps you flexible.',
    'Points punish blabbing: anyone who works out (or is told) your character can seal a correct role guess at any time. That earns them +2 points and takes 1 point from you — and being correctly guessed can cost you the +3 Secret Keeper bonus that goes to the least-guessed roles.',
  ],
  whenReveal: [
    'When you need others to act on what you know. Example: the Journalist has confirmed a Terrorist and wants the hidden Officer to shoot them — announcing it publicly (or via whispers that reach the Officer) can win the game on the spot.',
    'When you need protection or a cure. A citizen who has tested positive might reveal it to rally an antidote, even though it makes them a target.',
    'When a partial truth buys you more than the whole truth. You can claim "I\'m just an ordinary citizen" or "I\'m the Researcher" without revealing everything. Bluffing is expected.',
    'When you are a neutral and it helps your points. The Fanatic may pretend to be dangerous so someone shoots them. The Officer may pretend to be a citizen while hunting Terrorists, or hint at being the Officer to scare them.',
    'When you are a Terrorist, a careful fake claim can deflect suspicion or bait the real roles into revealing themselves. Do it only if you can keep the story consistent with the TV announcements.',
    'Before you reveal anything, price it: whoever you tell can seal a correct guess (+2 for them, −1 for you), and your Secret Keeper bonus (+3, for being among the least-guessed roles) is on the line. Reveal only if it buys you more than that.',
  ],
  rulesOfThumb: [
    'Share the minimum that gets you what you want. Reveal your conclusion, not your source.',
    'If you reveal a role, expect to be asked to prove it. Think ahead about how you would prove it without dying.',
    'Secret conversations should look accidental. Terrorists and Researchers may know their teammates — never make it obvious you are always whispering to the same person.',
    'The Journalist and Officer should never demand each other\'s identity in public. The Journalist can announce findings publicly; the real Officer will hear them (and a fake Officer might too).',
    'Never show anyone your phone or read your private results aloud.',
    'Never tell anyone your character “in confidence”. A sealed guess does not need your permission — and can be locked in before you even finish the sentence.',
    'You may still bluff about your character: guesses check the character you actually hold, not what you claimed. A convincing lie can make someone waste their one guess on the wrong character.',
  ],
};

export const ROLE_CARDS = {
  terrorist: {
    tagline: 'Patient zero is in your hands.',
    summary:
      'You and one secret partner are the Terrorists. You planted a virus in the house, and it is spreading through the circle of numbers. Most players have no idea who you are. To win, every citizen must be dead — Ordinary Citizens (including the single secret antibody holder, who you do not know), Researchers and the Journalist. Neutrals do not keep the game alive. In an 8-player game, if round 7 ends with any Terrorist alive, you win.',
    know: [
      'You know your partner\'s name and number (shown above your action buttons). They know you. Nobody else knows either of you.',
      'You both draw from one shared Virus (once per game). Each of you also has your own Bullet (once per game) and your own Antidote (once per game).',
      'You will never learn who has antibodies from your phone. Only the end of the game reveals it.',
    ],
    abilities: [
      {
        name: 'Release the Virus',
        limit: 'Once per game · shared by both Terrorists',
        how: 'Tap "Release the Virus", choose any living player, confirm.',
        detail:
          'That player becomes patient zero. From the start of the NEXT round, the virus spreads one number outward in each direction along the circle every round (two new infections per round; 1 and N are connected). Infected players die at the start of the round after next unless an antidote is used or they are the antibody holder.',
        advice: 'Releasing early spreads chaos quickly; releasing late keeps the trail cold. Remember the wave can kill you or your partner too — the virus does not care which team you are on.',
      },
      {
        name: 'Use Bullet',
        limit: 'Once per game · belongs to you alone',
        how: 'Tap "Use Bullet", choose any living player other than yourself, confirm.',
        detail: 'The target dies immediately. The TV publicly announces their name, number, and character (never antibody status).',
        advice: 'Save it for someone whose death changes the game — or use it to silence a confirmed threat before they act.',
      },
      {
        name: 'Use Antidote',
        limit: 'Once per game · belongs to you alone',
        how: 'Tap "Use Antidote", choose any living player, confirm.',
        detail:
          'If the target is infected, they are cured. If they were infected in the SAME round, the virus stops spreading forever in that player\'s direction. If they were infected in an earlier round, the cure saves them but does not stop the wave (the wave has already moved past them). Using it on a healthy player wastes it.',
        advice: 'You can save your partner, save yourself, or "save" someone publicly to buy their trust.',
      },
    ],
    win: 'All citizens are dead: every Ordinary Citizen (including the antibody holder), every Researcher and the Journalist. Living neutrals (Officer, Fanatic) do not stop the win. In an 8-player game, when round 7 ends, any living Terrorist wins immediately.',
    points: [
      { label: 'Terrorist team wins', value: '4 points each (even a dead Terrorist still gets them)' },
      { label: 'Citizens win', value: '0 points' },
    ],
    tips: [
      'Protect your partner. If they are infected, your antidote or a well-timed story might save them. Never both act suspiciously at once.',
      'Build a believable good-guy persona. "Honest citizen", "amateur investigator", "confused newcomer" — whichever fits you.',
      'Use the virus to create a public puzzle. When the TV announces the infected count, everyone will try to work out patient zero. Steer the conversation toward an innocent conclusion.',
      'Seeding near your own numbers is dangerous — the wave comes back around. Seeding next to a loud, trusted player can make the room suspect them instead.',
      'Bullets are loud. Killing a confirmed Officer or Journalist is worth more than killing a quiet citizen — but killing a player right after they accused you is an obvious confession.',
      'If cornered, claim a role yourself (Journalist or Researcher are popular). Fake results that match the TV announcements. A well-timed fake claim splits the room.',
      'Remember the antibody holder cannot die from the virus. If someone survives an infection the timelines said should kill them, that player is probably the antibody holder — keep them alive.',
    ],
    secrecy: {
      hide: [
        'Always, by default. Your whole win condition depends on the room not knowing who you are.',
        'If you reveal you are a Terrorist, the Officer gets a clean target, the Journalist verifies you, and every citizen unites.',
      ],
      reveal: [
        'Almost never truthfully. Only as a bluff: claim a citizen role, or claim a role that creates confusion. Keep your story consistent with the public timeline.',
        'If you must misdirect away from your partner, sacrifice yourself with a convincing lie — your partner can still win 4 points for both of you.',
      ],
    },
    mistakes: [
      'Shooting someone immediately after they accuse you.',
      'Both Terrorists spending too much time whispering where others can see.',
      'Releasing the virus in a direction that kills your own partner early.',
      'Using the antidote on someone who is not infected (the app will not tell you whether it worked).',
    ],
  },

  citizen: {
    tagline: 'No powers. One voice. One test.',
    summary:
      'You are an Ordinary Citizen. You have no special ability — no gun, no investigation, no cure. One ordinary citizen secretly carries antibodies. It might be you, and you would not even know it: nobody, not even the antibody holder, learns who it is until the game ends.',
    know: [
      'You know nothing for sure except your own character and your number.',
      'You might secretly be the antibody holder. You never find out during the game. If you are, you cannot die from the virus and you recover after every round — but a bullet still kills you, and the Researchers need you alive to develop the cure.',
      'You have one private self-test for the whole game.',
    ],
    abilities: [
      {
        name: 'Test Yourself',
        limit: 'Once per game',
        how: 'Tap "Test Yourself" and confirm. The result appears privately on your phone.',
        detail: 'Tells you whether you are infected at the moment you test. It does not tell you your character, antibodies, or who infected you.',
        advice: 'Testing early gives you a snapshot; testing after a spread announcement tells you more. A positive result is valuable information — and possibly a death sentence if you shout it too loudly.',
      },
    ],
    win: 'Citizens win when BOTH Terrorists are dead OR the cure is developed. If the antibody holder dies before the cure is finished, the cure becomes impossible — then the only way to win is to eliminate both Terrorists. In an 8-player game the game also ends at the end of round 7: if any Terrorist is still alive they win; if no Terrorist is alive, Citizens win.',
    points: [
      { label: 'Citizens win', value: '1 point' },
      { label: 'You survive until the end', value: '+1 point (ordinary citizens only)' },
      { label: 'You are the antibody holder', value: 'no extra points — but the team cannot win by cure without you' },
      { label: 'Terrorists win', value: '0 points' },
    ],
    tips: [
      'You are the eyes and ears of the Citizens. Track the number circle and the announced infected count every round. If the count goes up by 2, both waves are spreading; if it goes up by 1 or stays flat, something or someone is blocking a direction.',
      'Share your test result if it helps — but remember anyone can lie about theirs. Ask others what they tested and when, and compare notes.',
      'Watch for players pushing for a quick bullet without evidence. The Officer is a neutral, not a citizen ally; they will shoot whoever they think is a Terrorist, and they can be wrong.',
      'If you tested positive, you may be able to talk a Terrorist into "proving" themselves with an antidote — or you may be the antibody holder and never die at all. Do not panic.',
      'Loud players attract bullets. Being useful does not have to mean being the loudest.',
      'If someone survives an infection that should have killed them, they are probably the antibody holder. Pass that conclusion to the Researchers (in a whisper) and keep them alive.',
    ],
    secrecy: {
      hide: [
        'Being known as an "Ordinary Citizen" is low-risk, but broadcasting it does not protect you from the virus (numbers decide that) — and it tells the Researchers where to look for antibodies, which the Terrorists will also hear.',
        'Your test result is private. A positive result can make you a target for panic or for bullets.',
      ],
      reveal: [
        'Claiming "I\'m just an ordinary citizen" is cheap and plausible. So are lies — Terrorists will claim it too.',
        'Revealing your test result can help the room build a timeline, especially if you can catch a liar in an inconsistency.',
      ],
    },
    mistakes: [
      'Trusting a role claim without proof.',
      'Forgetting to test — you lose nothing by testing early.',
      'Ignoring the numbers. The circle predicts who is in danger next.',
    ],
  },

  researcher: {
    tagline: 'Two of you. Two successes. One cure.',
    summary:
      'You and one secret partner are the Researchers. You know each other, and nobody else knows either of you. Once per round your team can run a cure-development mission on one living player. If that player is the secret antibody holder, the mission succeeds; two successes develop the cure and win the game for the Citizens.',
    know: [
      'You know your partner\'s name and number (shown above your action buttons), and they know you.',
      'If one of you dies, the other can keep running missions alone.',
      'You get NO immediate feedback from a mission. Whether it succeeded is announced publicly on the TV at the start of the NEXT round.',
      'The antibody holder does not know they are the antibody holder. You are looking for someone who has no idea.',
    ],
    abilities: [
      {
        name: 'Develop Cure',
        limit: 'Once per round · shared by both Researchers',
        how: 'Tap "Develop Cure", choose any living player, confirm. Result (success or failure) is announced at the start of the next round.',
        detail:
          'If the chosen player is the living antibody holder, the mission succeeds. After the first success the TV announces cure progress 1 of 2. A second success on any later round completes the cure — the TV announces it at the start of the next round and the Citizens win immediately. If the antibody holder dies before the cure is complete, every mission will fail forever.',
        advice: 'Since the result is only announced next round, a success on the TV tells you the exact player you picked is the antibody holder! From then on, protect them: the Terrorists will try to work out who you picked and shoot them (the virus cannot kill the antibody holder, but bullets can).',
      },
    ],
    win: 'Citizens win when the cure is developed (two successful missions) OR both Terrorists are dead. If the antibody holder dies before the cure is complete, the cure is impossible and you can only win by killing both Terrorists. In an 8-player game the game also ends at the end of round 7: living Terrorists win; otherwise Citizens win.',
    points: [
      { label: 'Citizens win', value: '1 point' },
      { label: 'The cure is developed', value: '+1 point each' },
      { label: 'You survive', value: 'no survival bonus for Researchers' },
      { label: 'Terrorists win', value: '0 points' },
    ],
    tips: [
      'Think like a detective. The antibody holder is an Ordinary Citizen — but Terrorists can lie and claim to be one, so "claims citizen" is a starting point, not proof.',
      'The antibody holder is immune to the virus: if someone is infected and would have died on schedule but is still alive, they are the antibody holder. That is your strongest clue.',
      'Watch the infected count. A player whose infection does not fit the wave might be the immune holder.',
      'Coordinate with your partner in whispers. Do not both act suspicious. One of you can pose as a clueless citizen while the other watches the room.',
      'Once the TV announces "cure progress 1 of 2", whoever you targeted last round is confirmed as the antibody holder. Target the same player again next round and keep them safe from bullets — the cure is one click away.',
      'Beware fake partners: nobody except your real partner can be trusted, even if someone claims to be a Researcher. Your real partner is shown on your phone.',
    ],
    secrecy: {
      hide: [
        'By default, keep your role private. Once the Terrorists know who you are, a bullet can end the only path to the cure.',
        'If you publicly reveal, conceal your partner\'s identity so a single bullet cannot kill both of you.',
      ],
      reveal: [
        'If you are under suspicion, revealing "I can make the cure" can buy you protection from the Citizens — and attention from the Terrorists.',
        'After a public success announcement (progress 1 of 2), the room knows the Researchers are close. You may choose to stay hidden and protect your target quietly.',
      ],
    },
    mistakes: [
      'Both Researchers running a mission in the same round (the second attempt is rejected because your team gets only one per round).',
      'Choosing the same target forever after a failure without using new evidence.',
      'Telling people your target when the TV announces progress 1 of 2 — the Terrorists will shoot them.',
    ],
  },

  journalist: {
    tagline: 'One player. One truth. Every round.',
    summary:
      'You are the Journalist. Once per round you can secretly investigate one living player and learn their true character. You are the Citizens\' best source of truth — if you live long enough to use it, and if the right ears hear it.',
    know: [
      'You are on the Citizen team. You do not know any other player\'s character at the start.',
      'Your investigation never reveals antibodies: the antibody holder shows up as an "Ordinary Citizen".',
      'You choose whom to share findings with — publicly, by whisper, or not at all. The hidden Officer is listening; so are the Terrorists.',
    ],
    abilities: [
      {
        name: 'Investigate',
        limit: 'Once per round',
        how: 'Tap "Investigate", choose any living player other than yourself, confirm. The result appears privately on your phone and stays in your Log.',
        detail: 'You learn the player\'s exact character: Terrorist, Ordinary Citizen, Researcher, Officer, or Fanatic. Antibody status is never revealed.',
        advice: 'Keep a private list of what you learn each round. The value of your findings is highest when the Information is fresh and when you can get it to the Officer without getting yourself shot.',
      },
    ],
    win: 'Citizens win when both Terrorists are dead OR the cure is developed. In an 8-player game the game also ends at the end of round 7: living Terrorists win; otherwise Citizens win.',
    points: [
      { label: 'Citizens win', value: '1 point' },
      { label: 'You survive until the end', value: '+1 point' },
      { label: 'Terrorists win', value: '0 points' },
    ],
    tips: [
      'Investigate people whose claims do not add up. If someone claims Officer or Researcher or "ordinary citizen", your result tells you whether their story is even possible.',
      'Finding a Terrorist is huge — but announcing "I am the Journalist and #8 is a Terrorist!" may get you shot before the Officer can act. Consider announcing the finding publicly without revealing how you know, then let the room pressure the Officer to shoot.',
      'You never learn who the antibody holder is. "Ordinary Citizen" only means they are not a Terrorist or neutral.',
      'A fake "Officer" may try to befriend you to extract your results. The Officer should never need to prove their identity to you in private — publicly announce findings and let whoever is the Officer decide what to do.',
      'If the TV confirms a killed player was a Terrorist right after you named them, the room knows your claim was real. That credibility shrinks the space for the remaining Terrorist(s).',
      'Remember the Fanatic exists (in games with 9+ players). Killing the Fanatic is a mistake for the Citizens — and the Fanatic will lie to make someone shoot them.',
    ],
    secrecy: {
      hide: [
        'Your survival matters: if you are known as the Journalist, Terrorist bullets come looking for you.',
        'Your investigation results are private for a reason. Keep them on your phone, not on the table.',
      ],
      reveal: [
        'Publicly announcing a confirmed Terrorist can win the game immediately if the Officer hears you and shoots. The cost: the Terrorist\'s partner now knows you are dangerous.',
        'Revealing yourself as the Journalist can make your findings credible — and can make you a bullet magnet. Weigh it against what the room already believes.',
        'If you are about to be shot anyway, shout your findings to the room before the bullet lands.',
      ],
    },
    mistakes: [
      'Revealing yourself as the Journalist to someone who claims to be the Officer — they may be a Terrorist fishing.',
      'Sitting on a confirmed Terrorist until the game runs out.',
      'Forgetting to investigate in a round — you lose a round of information forever.',
    ],
  },

  officer: {
    tagline: 'You are the only one with a gun that never runs out of rounds.',
    summary:
      'You are the Officer — a neutral. You care about points, not teams. You can shoot one player per round, for the entire game, with no total limit. You earn points ONLY if you personally shoot BOTH Terrorists, and you earn more the earlier you do it.',
    know: [
      'You are neutral. Neither Citizens nor Terrorists are your team, and you earn nothing from either winning.',
      'Nobody knows you are the Officer. You do not know who anyone else is.',
      'You can shoot once EVERY round (not once per game). Each shot kills the target immediately and reveals their character on the TV.',
    ],
    abilities: [
      {
        name: 'Shoot',
        limit: 'Once per round · unlimited rounds',
        how: 'Tap "Shoot", choose any living player other than yourself, confirm. They die immediately.',
        detail:
          'Each shot reveals the victim\'s character publicly. Shooting a Terrorist publicly proves your worth; shooting a Citizen or the antibody holder helps no one and costs you a round.',
        advice: 'You only score if BOTH Terrorists die from your shots. If a Terrorist dies from the virus, their own actions, or anything else, you get 0 for the whole game — so you must be the one who shoots both of them.',
      },
    ],
    win: 'You do not win or lose with a team. Your objective is to personally kill both Terrorists as early as possible.',
    points: [
      { label: 'You shoot both Terrorists — second kill by round 2', value: '4 points' },
      { label: 'Second kill in round 3', value: '3 points' },
      { label: 'Second kill in round 4', value: '2 points' },
      { label: 'Second kill in round 5', value: '1 point' },
      { label: 'Second kill in round 6 or later', value: '0 points' },
      { label: 'Not both Terrorists killed by your own bullets', value: '0 points (no partial credit)' },
    ],
    tips: [
      'You are the game\'s chaos agent. Shooting at random is terrible for you: every miss costs a round and makes the real Terrorists less cautious.',
      'Listen harder than you act. The Journalist may announce a confirmed Terrorist; a Real Journalist has no reason to lie, but a Terrorist might fake it to make you shoot a Citizen.',
      'If you shoot the second Terrorist, the Citizens win on the spot — and you get paid for it. If your partner-less remaining Terrorist is killed by the virus instead, your points vanish. Shoot them before the virus does.',
      'Revealing yourself as the Officer can rally the Citizens around you, but it also tells the Terrorists exactly who to shoot or infect. Hiding lets you watch everyone.',
      'A player who survives a vote? There is no vote. The only way to eliminate people is the virus, Terrorist bullets, and your gun. The room will look to whoever has a gun.',
      'Shooting the Fanatic wastes a round but the Fanatic gets points for dying — they may deliberately act like a Terrorist to bait you. Be suspicious of anyone who seems too eager to be shot.',
      'You can fire in round 1. The earlier you start, the more points are on the table, but patience until you have real evidence may be worth more.',
    ],
    secrecy: {
      hide: [
        'Keeping your role hidden keeps the Terrorists guessing and stops them from spending a bullet on you.',
        'Not revealing also lets you hear more — people talk more freely around someone they think is an ordinary citizen.',
      ],
      reveal: [
        'Claiming to be the Officer (truthfully or not) can make Terrorists act cautiously around you. It can also make the room demand you shoot someone on the spot.',
        'If you are revealed, you gain influence but you become a priority target. Only do it if the extra information is worth your life — or if you already have enough to shoot.',
      ],
    },
    mistakes: [
      'Shooting someone "to see what happens".',
      'Assuming the Citizens\' goals are yours — your points only come from personally killing both Terrorists.',
      'Letting a Terrorist get killed by the virus when you still needed the kill for your points.',
    ],
  },

  fanatic: {
    tagline: 'All you want is a good death — the earlier, the better.',
    summary:
      'You are the Fanatic — a neutral. You have no abilities. You earn points when you die, from ANY cause: the virus, a Terrorist bullet, or the Officer shooting you. The sooner you die, the more points you get. If you are still alive when the game ends, you get nothing.',
    know: [
      'You are neutral. You have no team and no actions.',
      'Every death counts for you — nobody has to be "on your side". If the Officer shoots you, it still counts.',
      'The Terrorists win once every citizen is dead, so with a little help they may be willing to kill you early — and as a neutral, your death scores you points without ending the game by itself.',
    ],
    abilities: [
      {
        name: 'None',
        limit: 'Passive',
        how: 'You have no buttons except your once-per-game self-test. Convince someone to eliminate you.',
        detail: 'Death by virus (you were infected), by a Terrorist bullet, or by the Officer\'s gun all count equally.',
        advice:
          'If you test positive you may want to keep it quiet — an antidote would save you and cost you your points. The best route is a bullet from the Officer or a Terrorist.',
      },
    ],
    win: 'You do not win or lose with a team. Your objective is to die as early as possible.',
    points: [
      { label: 'You die in round 1', value: '3 points' },
      { label: 'You die in round 2 or 3', value: '2 points' },
      { label: 'You die in round 4', value: '1 point' },
      { label: 'You die in round 5 or later — or survive', value: '0 points' },
    ],
    tips: [
      'Act like a threat. Falsely claim to be a Terrorist, a Journalist, or a Researcher. The real Terrorists know you are lying (they know who they are) and may shoot you to keep the room quiet — exactly what you want.',
      'Draw suspicion onto yourself: contradict the timeline, "slip up", or accuse the wrong people loudly.',
      'Remember the Officer is unlikely to shoot randomly, and the Terrorists need a reason to spend a bullet. Give them a reason that feels safe for them.',
      'Once someone has been infected for two rounds, trust the virus to do the job — waiting is the hardest part. Do not take an antidote, and hope nobody offers you one.',
      'Do not be too obvious. If everyone can see you want to die, they will refuse to kill you, and the Terrorists may keep you alive as a shield.',
    ],
    secrecy: {
      hide: [
        'Revealing you are the Fanatic usually makes people avoid shooting you — the opposite of what you want.',
        'Keep your death wish secret and pose as something dangerous or valuable.',
      ],
      reveal: [
        'Only as a bluff: "I\'m the Journalist" or "I\'m a Terrorist" can bait a bullet. If the room believes you are dangerous, death comes faster.',
      ],
    },
    mistakes: [
      'Being so obviously suicidal that nobody wants to kill you.',
      'Forgetting that being cured of the virus (or being the antibody holder) will keep you alive and scoreless.',
    ],
  },
};

/**
 * Role card adapted to this game's roleTable (no upper limit — role counts
 * scale with the table). Handles solo/multi Terrorists and Researchers, any
 * number of Officers/Journalists/Fanatics, and the 8-player-only round cap.
 */
export function roleCardFor(role, roleTable) {
  const base = ROLE_CARDS[role];
  if (!base) return base;
  const rt = roleTable || { terrorist: 2, researcher: 2, citizen: 2, journalist: 1, officer: 1, fanatic: 0 };
  const tCount = Number(rt.terrorist) || 0;
  const rCount = Number(rt.researcher) || 0;
  const jCount = Number(rt.journalist) || 0;
  const n = Object.values(rt).reduce((a, b) => a + (Number(b) || 0), 0) || 10;
  const cap8 = n === 8;
  const tName = tCount <= 1 ? 'the Terrorist' : tCount === 2 ? 'both Terrorists' : `all ${tCount} Terrorists`;
  const tUpper = tCount <= 1 ? 'the Terrorist' : tCount === 2 ? 'BOTH Terrorists' : `ALL ${tCount} Terrorists`;
  const tAll = tCount <= 1 ? 'the Terrorist' : tCount === 2 ? 'both Terrorists' : `all ${tCount} Terrorists`;
  const rWord = rCount === 1 ? 'Researcher' : 'Researchers';
  const jWord = jCount === 1 ? 'Journalist' : 'Journalists';
  const card = JSON.parse(JSON.stringify(base));

  // General count-aware replacements across every role card.
  const replaceWin = (text) =>
    text
      .replace(/both Terrorists/g, tName)
      .replace(/BOTH Terrorists/g, tUpper)
      .replace(/either Terrorist/g, tCount > 2 ? 'any Terrorist' : 'either Terrorist');
  card.win = replaceWin(card.win);
  if (!cap8) {
    card.win = card.win.replace(/ In an 8-player game.*$/, '');
    if (role === 'terrorist' && tCount === 2) card.summary = card.summary.replace(/ In an 8-player game.*$/, '');
  }
  if (tCount > 2) {
    card.secrecy.reveal = (card.secrecy?.reveal || []).map((t) =>
      t.replace("The Terrorist's partner now knows you are dangerous.", 'The Terrorists now know you are dangerous.'),
    );
  }

  if (role === 'terrorist' && tCount > 2) {
    card.summary = `You and ${tCount - 1} fellow Terrorists planted a virus in the house, and it is spreading through the circle of numbers. Most players have no idea who you are. To win, every citizen must be dead — Ordinary Citizens (including the single secret antibody holder, who you do not know), ${rWord} and the ${jWord}. Neutrals do not keep the game alive.${cap8 ? ' In an 8-player game, if round 7 ends with any Terrorist alive, you win.' : ''}`;
    card.know = [
      "You know your fellow Terrorists' names and numbers (shown above your action buttons). They know you. Nobody else knows any of you.",
      'You all draw from one shared Virus (once per game). Each of you also has your own Bullet (once per game) and your own Antidote (once per game).',
      card.know[2],
    ];
    card.abilities[0].limit = `Once per game · shared by all ${tCount} Terrorists`;
    card.abilities[0].advice =
      'Releasing early spreads chaos quickly; releasing late keeps the trail cold. Remember the wave can kill you or your partners too — the virus does not care which team you are on.';
    card.abilities[2].advice = 'You can save a partner, save yourself, or "save" someone publicly to buy their trust.';
    card.tips = card.tips.map((t) =>
      t
        .replace(
          'Protect your partner. If they are infected, your antidote or a well-timed story might save them. Never both act suspiciously at once.',
          'Protect your partners. If they are infected, your antidote or a well-timed story might save them. Never all act suspiciously at once.',
        )
        .replace(/your partner/g, 'your partners')
        .replace(
          'If you must misdirect away from your partners, sacrifice yourself with a convincing lie — your partners can still win 4 points for both of you.',
          'If you must misdirect away from your partners, sacrifice yourself with a convincing lie — your fellow Terrorists can still win 4 points each.',
        ),
    );
    card.secrecy.reveal = card.secrecy.reveal.map((t) =>
      t.replace(
        'If you must misdirect away from your partner, sacrifice yourself with a convincing lie — your partner can still win 4 points for both of you.',
        'If you must misdirect away from your partners, sacrifice yourself with a convincing lie — your fellow Terrorists can still win 4 points each.',
      ),
    );
    card.mistakes = card.mistakes.map((m) => m.replace(/Both Terrorists/g, 'The Terrorists').replace(/your own partner/g, 'your partners'));
  }

  if (role === 'researcher' && rCount === 1) {
    card.tagline = 'One Researcher. Two successes. One cure.';
    card.summary =
      'You are the only Researcher. Nobody else knows who you are. Once per round you can run a cure-development mission on one living player. If that player is the secret antibody holder, the mission succeeds; two successes develop the cure and win the game for the Citizens.';
    card.know = [
      'You are working alone — there is no research partner.',
      'If you die, nobody can run cure missions.',
      card.know[2],
      card.know[3],
    ];
    card.abilities[0].limit = 'Once per round · only Researcher';
    card.tips = card.tips.filter((t) => !/partner/i.test(t));
    card.secrecy.hide = card.secrecy.hide.map((t) =>
      t.replace(
        "If you publicly reveal, conceal your partner's identity so a single bullet cannot kill both of you.",
        'If you publicly reveal, expect the Terrorists to come for you — a single bullet ends the only path to the cure.',
      ),
    );
    card.mistakes = card.mistakes.filter((m) => !/Both Researchers|partner/i.test(m));
    card.points = card.points.map((p) => (p.label === 'The cure is developed' ? { ...p, value: '+1 point' } : p));
  } else if (role === 'researcher' && rCount > 2) {
    card.tagline = `${rCount} Researchers. Two successes. One cure.`;
    card.summary = `You and ${rCount - 1} fellow Researchers work as a secret team. You know each other, and nobody else knows who you are. Once per round your team can run a cure-development mission on one living player. If that player is the secret antibody holder, the mission succeeds; two successes develop the cure and win the game for the Citizens.`;
    card.know = [
      "You know your fellow Researchers' names and numbers (shown above your action buttons), and they know you.",
      'If some of you die, the rest can keep running missions alone.',
      card.know[2],
      card.know[3],
    ];
    card.abilities[0].limit = `Once per round · shared by all ${rCount} Researchers`;
    card.abilities[0].how = 'Any living Researcher taps "Develop Cure", chooses any living player and confirms. Result (success or failure) is announced at the start of the next round.';
    card.tips = card.tips.map((t) =>
      t
        .replace('Coordinate with your partner in whispers. Do not both act suspicious. One of you can pose as a clueless citizen while the other watches the room.', 'Coordinate with your fellow Researchers in whispers. Do not all act suspicious. One of you can pose as a clueless citizen while the others watch the room.')
        .replace('Beware fake partners: nobody except your real partner can be trusted, even if someone claims to be a Researcher. Your real partner is shown on your phone.', 'Beware fake Researchers: nobody except your real teammates can be trusted, even if someone claims to be a Researcher. Your real teammates are shown on your phone.'),
    );
    card.secrecy.hide = card.secrecy.hide.map((t) =>
      t.replace("If you publicly reveal, conceal your partner's identity so a single bullet cannot kill both of you.", "If you publicly reveal, conceal your teammates' identities so bullets cannot wipe out your team."),
    );
    card.mistakes = card.mistakes.map((m) => m.replace(/Both Researchers running a mission in the same round/, 'Two Researchers running a mission in the same round').replace(/your partner/, 'your teammates'));
  }

  if (role === 'officer' && tCount !== 2) {
    const shootTarget = tCount === 1 ? 'the Terrorist' : `all ${tCount} Terrorists`;
    const shootUpper = tCount === 1 ? 'the Terrorist' : `ALL ${tCount} Terrorists`;
    const lastWord = tCount === 1 ? 'kill' : 'final kill';
    card.summary = `You are the Officer — a neutral. You care about points, not teams. You can shoot one player per round, for the entire game, with no total limit. You earn points ONLY if you personally shoot ${shootUpper}, and you earn more the earlier you do it.`;
    card.abilities[0].advice = `You only score if ${shootTarget === 'the Terrorist' ? 'the Terrorist dies' : `every Terrorist dies`} from your shots. If any Terrorist dies from the virus, their own actions, or anything else, you get 0 for the whole game — so you must be the one who shoots ${tCount === 1 ? 'them' : 'them all'}.`;
    card.win = `You do not win or lose with a team. Your objective is to personally kill ${shootTarget} as early as possible.`;
    card.points = [
      { label: `You shoot ${shootTarget} — ${lastWord} by round 2`, value: '4 points' },
      { label: tCount === 1 ? 'Kill in round 3' : `${lastWord[0].toUpperCase()}${lastWord.slice(1)} in round 3`, value: '3 points' },
      { label: tCount === 1 ? 'Kill in round 4' : `${lastWord[0].toUpperCase()}${lastWord.slice(1)} in round 4`, value: '2 points' },
      { label: tCount === 1 ? 'Kill in round 5' : `${lastWord[0].toUpperCase()}${lastWord.slice(1)} in round 5`, value: '1 point' },
      { label: tCount === 1 ? 'Kill in round 6 or later' : `${lastWord[0].toUpperCase()}${lastWord.slice(1)} in round 6 or later`, value: '0 points' },
      { label: tCount === 1 ? 'The Terrorist is not killed by your own bullet' : `Not ${shootTarget} killed by your own bullets`, value: '0 points (no partial credit)' },
    ];
    card.tips = card.tips.map((t) =>
      t.replace(
        'If you shoot the second Terrorist, the Citizens win on the spot — and you get paid for it. If your partner-less remaining Terrorist is killed by the virus instead, your points vanish. Shoot them before the virus does.',
        tCount === 1
          ? 'If you shoot the Terrorist, the Citizens win on the spot — and you get paid for it. If the Terrorist is killed by the virus instead, your points vanish. Shoot them before the virus does.'
          : `If you shoot the last Terrorist, the Citizens win on the spot — and you get paid for it. If any Terrorist is killed by the virus instead, your points vanish. Shoot them all before the virus does.`,
      ),
    );
    card.mistakes = card.mistakes.map((m) => m.replace(/both Terrorists/g, shootTarget));
  }

  return card;
}

// ---------------------------------------------------------------------------
// Public events / private notices → readable summaries
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Final verdict copy — "how the win happened" for the TV + phone result screens
// ---------------------------------------------------------------------------

function winPerson(p) {
  return `#${p.number} ${p.name}`;
}

function winCause(cause) {
  switch (cause) {
    case 'officer':
      return 'shot by the Officer';
    case 'terrorist':
      return 'shot with the Terrorists’ bullet';
    case 'virus':
      return 'died from the virus';
    case 'excluded':
      return 'removed by the host';
    default:
      return 'eliminated';
  }
}

function citizensCauseLine(by) {
  if (!by) return '';
  const parts = [];
  if (by.virus) parts.push(`${by.virus} died from the virus`);
  if (by.officer) parts.push(`${by.officer} shot by the Officer`);
  if (by.terrorist) parts.push(`${by.terrorist} shot with the Terrorists’ bullet`);
  if (by.excluded) parts.push(`${by.excluded} removed by the host`);
  if (by.unknown) parts.push(`${by.unknown} eliminated`);
  return parts.join(' · ');
}

/**
 * Human-readable explanation of the final result (engine `result.win` data).
 * Returns { title, tone, headline, reasonTitle, summary, facts[], rows[] }.
 * `rows` are the compact evidence lines ({ label, text, tone }) shown on the
 * TV and phone verdict screens.
 */
export function winExplanation(res) {
  const win = res?.win || null;
  const citizensWin = res?.winner === 'citizens';
  const reason = res?.reason;
  const title = citizensWin ? 'Citizens win' : 'Terrorists win';
  const tone = citizensWin ? 'citizens' : 'terrorists';
  const facts = [];
  const rows = [];
  let headline = title;
  let reasonTitle = citizensWin ? 'CITIZENS WIN' : 'TERRORISTS WIN';
  let summary = 'The game has ended.';

  if (reason === 'cure') {
    reasonTitle = 'THE CURE WAS DEVELOPED';
    headline = 'Cure developed by the Researchers';
    const cure = win?.cure || {};
    const researchers = (cure.researchers || []).map(winPerson);
    summary = researchers.length
      ? `The Researchers (${researchers.join(' and ')}) tested the antibody holder and developed the cure.`
      : 'Two successful missions on the antibody holder developed the cure.';
    const successes = cure.successes || [];
    successes.forEach((m, i) => {
      const by = m.byName ? `#${m.byNumber ?? '?'} ${m.byName}` : 'a Researcher';
      const target = m.targetNumber != null ? `#${m.targetNumber} ${m.targetName}` : m.targetName || 'the antibody holder';
      facts.push(`Round ${m.round}: ${by} tested ${target} — the antibody holder.`);
      rows.push({
        label: `Mission ${i + 1}`,
        text: `Round ${m.round} · ${by} tested ${target}, the antibody holder`,
        tone: 'mint',
      });
    });
    const lastSuccess = successes.at(-1);
    if (lastSuccess) {
      facts.push(`The cure was completed at the end of Round ${lastSuccess.round} — Citizens win immediately.`);
      rows.unshift({
        label: 'Outcome',
        text: `Cure completed at the end of Round ${lastSuccess.round} — Citizens win immediately`,
        tone: 'mint',
      });
    } else {
      facts.push('Two successful missions develop the cure — Citizens win immediately.');
      rows.unshift({ label: 'Outcome', text: 'Two successful missions develop the cure — Citizens win immediately', tone: 'mint' });
    }
    const aliveT = win?.terrorists?.alive || [];
    if (aliveT.length) {
      facts.push(`${aliveT.length} Terrorist${aliveT.length === 1 ? '' : 's'} still alive when the cure was completed.`);
      rows.push({
        label: 'Terrorists',
        text: `${aliveT.length === 1 ? 'Still alive' : 'Both still alive'} when the cure completed: ${aliveT
          .map(winPerson)
          .join(', ')}`,
        tone: 'flame',
      });
    }
    if (cure.failures) {
      facts.push(`${cure.failures} mission${cure.failures === 1 ? '' : 's'} missed the antibody holder.`);
      rows.push({
        label: 'Misses',
        text: `${cure.failures} mission${cure.failures === 1 ? '' : 's'} missed the antibody holder`,
        tone: 'neutral',
      });
    }
  } else if (reason === 'terrorists_dead') {
    reasonTitle = 'ALL TERRORISTS ELIMINATED';
    headline = 'Every Terrorist eliminated';
    const dead = win?.terrorists?.dead || [];
    const totalT = win?.terrorists?.total ?? dead.length ?? 2;
    summary =
      totalT === 1
        ? 'The Terrorist was eliminated — the Citizens win immediately.'
        : totalT === 2
          ? 'Both Terrorists were eliminated — the Citizens win the moment the last one is out.'
          : `All ${totalT} Terrorists were eliminated — the Citizens win the moment the last one is out.`;
    if (dead.length) {
      for (const t of dead) {
        facts.push(`#${t.number} ${t.name} — ${winCause(t.cause)} in Round ${t.round ?? '?'}.`);
        rows.push({
          label: 'Terrorist',
          text: `#${t.number} ${t.name} — ${winCause(t.cause)} in Round ${t.round ?? '?'}`,
          tone: 'flame',
        });
      }
    } else {
      facts.push(totalT === 1 ? 'The Terrorist was eliminated.' : totalT === 2 ? 'Both Terrorists were eliminated.' : `All ${totalT} Terrorists were eliminated.`);
      rows.push({ label: 'Terrorists', text: totalT === 1 ? 'The Terrorist eliminated' : totalT === 2 ? 'Both Terrorists eliminated' : `All ${totalT} Terrorists eliminated`, tone: 'flame' });
    }
    const lastRound = dead.reduce((max, t) => Math.max(max, t.round || 0), 0);
    const outcome = lastRound
      ? `${totalT === 1 ? 'The Terrorist was eliminated' : 'Last Terrorist out'} in Round ${lastRound} — Citizens win immediately`
      : `${totalT === 1 ? 'The Terrorist is out' : totalT === 2 ? 'Both Terrorists out' : `All ${totalT} Terrorists are out`} — Citizens win immediately`;
    facts.push(`${outcome}.`);
    rows.unshift({ label: 'Outcome', text: outcome, tone: 'mint' });
  } else if (reason === 'citizens_dead') {
    reasonTitle = 'ALL CITIZENS ELIMINATED';
    headline = 'All citizens eliminated';
    const c = win?.citizens || {};
    const total = c.total;
    summary = `${
      total ? `All ${total} citizens` : 'All citizens'
    } — Ordinary Citizens, Researchers and the Journalist — were eliminated. The Terrorists win.`;
    const lastRound = (c.dead || []).reduce((max, p) => Math.max(max, p.round || 0), 0);
    if (lastRound) {
      const down = total ? `${c.deadCount} of ${total} eliminated` : 'All citizens eliminated';
      facts.push(`The last citizen was eliminated in Round ${lastRound}.`);
      facts.push(`Last citizen out in Round ${lastRound} — Terrorists win immediately.`);
      rows.push({
        label: 'Outcome',
        text: `Last citizen out in Round ${lastRound} — Terrorists win immediately`,
        tone: 'flame',
      });
      rows.push({ label: 'Citizens down', text: `${down} by Round ${lastRound}`, tone: 'flame' });
    } else {
      rows.push({ label: 'Outcome', text: 'All citizens eliminated — Terrorists win', tone: 'flame' });
    }
    const causeLine = citizensCauseLine(c.deathsByCause);
    if (causeLine) {
      facts.push(`Citizen deaths — ${causeLine}.`);
      rows.push({ label: 'Causes', text: causeLine, tone: 'flame' });
    }
    const aliveT = win?.terrorists?.alive || [];
    if (aliveT.length) {
      facts.push(`Living Terrorists: ${aliveT.map(winPerson).join(', ')}.`);
      rows.push({
        label: 'Still standing',
        text: `Living Terrorists: ${aliveT.map(winPerson).join(', ')}`,
        tone: 'neutral',
      });
    }
  } else if (reason === 'round_limit') {
    reasonTitle = citizensWin ? 'ROUND 7 ENDED · CITIZENS WIN' : 'ROUND 7 ENDED · TERRORISTS WIN';
    headline = citizensWin ? 'Round 7 cap — no Terrorist left alive' : 'Round 7 cap — a Terrorist survived';
    if (citizensWin) {
      summary = 'The 8-player round cap was reached: Round 7 ended with no Terrorist alive, so the Citizens win.';
      facts.push(summary);
      rows.push({ label: 'Outcome', text: 'No Terrorist alive after Round 7 — Citizens win', tone: 'mint' });
      rows.push({ label: 'Round cap', text: '8-player game ended after Round 7', tone: 'neutral' });
    } else {
      summary = 'The 8-player round cap was reached: Round 7 ended with a Terrorist still alive, so the Terrorists win.';
      facts.push(summary);
      rows.push({ label: 'Outcome', text: 'A Terrorist survived Round 7 — Terrorists win', tone: 'flame' });
      const aliveT = win?.terrorists?.alive || [];
      if (aliveT.length) {
        const names = aliveT.map(winPerson).join(', ');
        facts.push(`Still alive: ${names}.`);
        rows.push({
          label: 'Still alive',
          text: `${names} — ${aliveT.length === 1 ? 'Terrorist' : 'Terrorists'} alive at the buzzer`,
          tone: 'flame',
        });
      }
      rows.push({ label: 'Round cap', text: '8-player game ended after Round 7', tone: 'neutral' });
    }
  }

  return { title, tone, headline, reasonTitle, summary, facts, rows };
}

export function eventSummary(ev) {
  if (ev.type === 'round_started') {
    if (ev.round === 1) {
      return {
        tone: 'round',
        title: 'Round 1 begins',
        lines: [
          'The game has begun. Your number is public — your character is not.',
          'Make sure you know your role card and tips on your phone.',
        ],
      };
    }
    return {
      tone: 'round',
      title: `Round ${ev.round} begins`,
      lines: ['The host started the round — the clock is running. Good luck.'],
    };
  }
  if (ev.type === 'round_ended') {
    const lines = [];
    const cure = ev.completed
      ? 'Cure developed — Citizens win!'
      : ev.progressed
        ? `Cure research: progress made (${ev.cureProgress} of 2)`
        : `Cure research: no progress (${ev.cureProgress} of 2)`;
    lines.push(cure);
    if (ev.virusDeaths && ev.virusDeaths.length) {
      for (const d of ev.virusDeaths) {
        lines.push(`#${d.number} ${d.name} — ${roleName(d.role)} — died from the virus`);
      }
    } else {
      lines.push('No one died from the virus this round.');
    }
    if (typeof ev.infectedCount === 'number') lines.push(`Infected players: ${ev.infectedCount}`);
    if (!ev.completed && ev.nextRound) lines.push(`Waiting for the host to start Round ${ev.nextRound}.`);
    return { tone: ev.completed ? 'cure' : 'round', title: `Round ${ev.round} results`, lines };
  }
  if (ev.type === 'death') {
    const lines = ev.deaths.map((d) => `#${d.number} ${d.name} — ${roleName(d.role)} — eliminated`);
    return { tone: 'death', title: 'Elimination', lines };
  }
  if (ev.type === 'game_over') {
    const title = ev.winner === 'citizens' ? 'Citizens win' : 'Terrorists win';
    const why =
      ev.reason === 'cure'
        ? 'The cure was developed.'
        : ev.reason === 'terrorists_dead'
          ? 'All Terrorists were eliminated.'
          : ev.reason === 'citizens_dead'
            ? 'All citizens were eliminated.'
            : ev.reason === 'round_limit'
              ? ev.winner === 'citizens'
                ? 'Round 7 ended with no Terrorist alive.'
                : 'Round 7 ended with a Terrorist still alive.'
              : 'Every player except the antibody holder was eliminated.';
    return { tone: 'gameover', title, lines: [why] };
  }
  return { tone: 'info', title: ev.type || 'Update', lines: [] };
}

export function noticeSummary(n) {
  switch (n.type) {
    case 'test_result':
      return {
        tone: n.positive ? 'danger' : 'good',
        icon: 'test',
        title: n.positive ? 'Positive' : 'Negative',
        text: `Round ${n.round} self-test: you ${n.positive ? 'ARE' : 'are NOT'} infected right now.`,
      };
    case 'investigation_result':
      return {
        tone: n.role === 'terrorist' ? 'danger' : 'info',
        icon: 'eye',
        title: `${roleName(n.role)}`,
        text: `Round ${n.round}: you investigated #${n.targetNumber} ${n.targetName} — ${roleName(n.role)}.`,
      };
    case 'research_submitted':
      return {
        tone: 'info',
        icon: 'flask',
        title: 'Cure mission submitted',
        text: n.byYou
          ? `Round ${n.round}: you ran a cure-development mission on #${n.targetNumber} ${n.targetName}. Result announced at the next round start.`
          : `Round ${n.round}: ${n.byName} ran a cure-development mission on #${n.targetNumber} ${n.targetName}. Result announced at the next round start.`,
      };
    case 'virus_released':
      return {
        tone: 'danger',
        icon: 'virus',
        title: 'Virus released',
        text: n.byYou
          ? `Round ${n.round}: you released the virus on #${n.targetNumber} ${n.targetName}. It starts spreading at the next round start.`
          : `Round ${n.round}: ${n.byName} released the virus on #${n.targetNumber} ${n.targetName}. It starts spreading at the next round start.`,
      };
    case 'bullet_fired':
      return {
        tone: 'danger',
        icon: 'bullet',
        title: 'Bullet fired',
        text: n.byYou
          ? `Round ${n.round}: you shot #${n.targetNumber} ${n.targetName}.`
          : `Round ${n.round}: ${n.byName} shot #${n.targetNumber} ${n.targetName}.`,
      };
    case 'antidote_used':
      return {
        tone: 'info',
        icon: 'antidote',
        title: 'Antidote administered',
        text: n.byYou
          ? `Round ${n.round}: you administered the antidote to #${n.targetNumber} ${n.targetName}.`
          : `Round ${n.round}: ${n.byName} administered the antidote to #${n.targetNumber} ${n.targetName}.`,
      };
    case 'shot_fired':
      return {
        tone: 'danger',
        icon: 'bullet',
        title: 'You fired',
        text: `Round ${n.round}: you shot #${n.targetNumber} ${n.targetName}.`,
      };
    case 'guess_submitted':
      return {
        tone: 'info',
        icon: 'eye',
        title: 'Sealed role guess',
        text: `Round ${n.round}: you sealed a guess that #${n.targetNumber} ${n.targetName} is a ${roleName(n.role)}. It is revealed and scored at the end of the game (correct: you +2, them −1; wrong: you −1).`,
      };
    case 'you_died':
      return {
        tone: 'danger',
        icon: 'skull',
        title: 'You were eliminated',
        text: `You were eliminated in round ${n.round}. Your character (${roleName(n.role)}) has been announced.`,
      };
    default:
      return { tone: 'info', icon: 'info', title: n.type || 'Notice', text: '' };
  }
}

// ---------------------------------------------------------------------------
// Adapter for the engine's numeric role keys from TV/phone views
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Phone: full rules (accordion)
// ---------------------------------------------------------------------------

function circleSVG(n, opts = {}) {
  const size = opts.size || 220;
  const c = size / 2;
  const r = c - 28;
  const seed = Math.min(4, n);
  const cw = (seed % n) + 1;
  const ccw = ((seed - 2 + n) % n) + 1;
  const nodes = [];
  for (let num = 1; num <= n; num++) {
    // position: go clockwise starting at the top for number 1
    const angle = (-90 + ((num - 1) * 360) / n) * (Math.PI / 180);
    const x = c + r * Math.cos(angle);
    const y = c + r * Math.sin(angle);
    const isSeed = num === seed;
    const isNext = num === cw || num === ccw;
    const cls = isSeed ? 'seed' : isNext ? 'next' : '';
    nodes.push(
      `<g class="cv-node ${cls}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isSeed ? 16 : 13}"/><text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle">${num}</text></g>`,
    );
  }
  return `<svg class="circle-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle class="cv-ring" cx="${c}" cy="${c}" r="${r}" />${nodes.join('')}</svg>`;
}

export function rulesSections(roleTable) {
  const n = Object.values(roleTable).reduce((a, b) => a + b, 0);
  const hasFanatic = roleTable.fanatic > 0;
  const terroristCount = roleTable.terrorist || 0;
  const researcherCount = roleTable.researcher || 0;
  const neutralCount = (roleTable.officer || 0) + (roleTable.fanatic || 0);
  const soloT = terroristCount === 1;
  const tName = terroristCount <= 1 ? 'the Terrorist' : terroristCount === 2 ? 'both Terrorists' : `all ${terroristCount} Terrorists`;
  const tUpper = terroristCount <= 1 ? 'the Terrorist' : terroristCount === 2 ? 'BOTH Terrorists' : `ALL ${terroristCount} Terrorists`;
  const researcherTeam = researcherCount === 1 ? 'The Researcher can' : `The ${researcherCount} Researchers know each other. Together, they can`;
  const researcherTap = researcherCount === 1 ? 'the Researcher taps the button once per round' : 'any Researcher taps the button; the team shares one attempt per round';
  const seed = Math.min(4, n);
  const cw = (seed % n) + 1;
  const ccw = ((seed - 2 + n) % n) + 1;

  return [
    {
      id: 'story',
      title: '1 · The story',
      html: `
        <p>You are trapped in a house with a spreading virus. ${terroristCount === 1 ? 'One hidden <strong>Terrorist</strong> released it.' : `${terroristCount} hidden <strong>Terrorists</strong> released it.`} Most of you are <strong>Citizens</strong> trying to stop them; ${neutralCount === 1 ? 'one of you is a <strong>Neutral</strong> chasing points of their own' : `${neutralCount} of you are <strong>Neutrals</strong> chasing points of their own`}.</p>
        <p>The game is played in <strong>rounds</strong> (30 minutes each by default). Talk face-to-face, scheme in whispers, and use your phone for private actions. When a round ends, the TV announces what happened — and the virus spreads.</p>
        <p class="callout">The app has <strong>no chat</strong>. All conversation happens in person. Find ways to talk to the people you need to talk to — without being seen.</p>`,
    },
    {
      id: 'roles',
      title: `2 · The roles in this game (${n} players)`,
      html: `
        <p>Every player has a secret character and a public <strong>number</strong> (1–${n}). The role counts for this game are:</p>
        <div class="rc-list">${roleCountsList(roleTable)}</div>
        <ul>
          <li><strong>${terroristCount === 1 ? 'Terrorist' : 'Terrorists'} (${terroristCount})</strong> — ${terroristCount === 1 ? 'works alone. Has one Virus, one Bullet and one Antidote.' : 'know each other. Share one Virus; each also has one Bullet and one Antidote.'}</li>
          <li><strong>Ordinary Citizens (${roleTable.citizen})</strong> — no powers. One of them is secretly the <strong>antibody holder</strong>. Nobody knows who, not even the holder.</li>
          <li><strong>${researcherCount === 1 ? 'Researcher' : 'Researchers'} (${researcherCount})</strong> — ${researcherCount === 1 ? 'runs one cure-development mission per round.' : 'know each other. Run one cure-development mission per round.'}</li>
          <li><strong>Journalist${(roleTable.journalist || 0) === 1 ? '' : 's'} (${roleTable.journalist || 0})</strong> — ${(roleTable.journalist || 0) === 1 ? 'investigates' : 'each investigate'} one living player per round and learns their character.</li>
          <li><strong>Officer${(roleTable.officer || 0) === 1 ? '' : 's'} (${roleTable.officer || 0}, neutral)</strong> — ${(roleTable.officer || 0) === 1 ? 'can shoot' : 'each can shoot'} one player per round, every round.</li>
          ${hasFanatic ? `<li><strong>Fanatic${roleTable.fanatic === 1 ? '' : 's'} (${roleTable.fanatic}, neutral)</strong> — ${roleTable.fanatic === 1 ? 'has' : 'each have'} no powers and ${roleTable.fanatic === 1 ? 'scores' : 'score'} points by dying early.</li>` : ''}
        </ul>
        <p class="muted">All numbers and role counts are public knowledge. Only each player\'s own role (and teammates) is private.</p>`,
    },
    {
      id: 'virus',
      title: '3 · The virus and the circle',
      html: `
        <p>Players are arranged in a circle of numbers. <strong>1 and ${n} are neighbours.</strong> When the Terrorists release the virus on one player, that player becomes <strong>patient zero</strong>. At the start of every following round the infection spreads one step in each direction — two new players infected per round (only one if the two waves meet).</p>
        <div class="circle-wrap">${circleSVG(n, { size: 210 })}<div class="circle-legend"><span><i class="dot seed"></i>Infected in Round 1: #${seed}</span><span><i class="dot next"></i>Infected at the start of Round 2: #${ccw} and #${cw}</span></div></div>
        <ul>
          <li><strong>Death timing:</strong> someone infected in round R dies at the start of round R + 2, unless they are cured or immune. (#${seed} infected in round 1 dies when round 3 begins.)</li>
          <li><strong>Dead players are skipped:</strong> the wave jumps over their number in the circle.</li>
          <li><strong>Antidote:</strong> if a player receives an antidote during the round they were infected in, the infection stops permanently in that player\'s direction. An antidote given later cures that player but does not stop the wave.</li>
          <li><strong>The antibody holder</strong> can be infected and can pass the virus on, but recovers after every round and never dies from the virus.</li>
          <li><strong>Self-test:</strong> everyone has one private test for the whole game that says whether they are infected at that moment.</li>
        </ul>
        <p class="muted">Terrorists can release the virus at any time during a round. It only starts spreading at the start of the NEXT round.</p>`,
    },
    {
      id: 'cure',
      title: '4 · The cure',
      html: `
        <p>${researcherTeam} run a cure-development mission on one living player (${researcherTap}).</p>
        <ul>
          <li>If the chosen player is the <strong>living antibody holder</strong>, the mission is a success. Otherwise it fails.</li>
          <li>Results are <strong>not</strong> shown immediately. The TV announces the cure status at the start of the next round: "no progress" or "progress 1 of 2".</li>
          <li>Two successful missions develop the cure — announced at the start of the next round — and <strong>Citizens win immediately</strong>.</li>
          <li>If the antibody holder dies before the cure is complete, <strong>the cure becomes impossible</strong>. From then on, Citizens can only win by eliminating ${tName}.</li>
        </ul>`,
    },
    {
      id: 'actions',
      title: '5 · Your phone actions',
      html: `
        <p>Everything secret happens on your own phone. Actions can be used at any time during a round. Disabled buttons tell you why.</p>
        <ul>
          <li><strong>Terrorists:</strong> Release the Virus (once per game, shared) · Bullet (once per game, personal) · Antidote (once per game, personal).</li>
          <li><strong>Researchers:</strong> Develop Cure (once per round, shared). You will not learn the result until the next round\'s TV announcement.</li>
          <li><strong>Journalist:</strong> Investigate (once per round) — privately learn the target\'s character. Antibody status is never revealed.</li>
          <li><strong>Officer:</strong> Shoot (once per round, unlimited rounds).</li>
          <li><strong>Everyone:</strong> Test Yourself (once per game) — privately learn whether you are infected right now.</li>
          <li><strong>Fanatic:</strong> no abilities. Your "Test" button still works.</li>
        </ul>
        <p>You can cancel any action before confirming. Once confirmed, it happens instantly and cannot be undone.</p>`,
    },
    {
      id: 'guesses',
      title: '6 · Sealed role guesses & the Secret Keeper bonus',
      html: `
        <p>The game gives everyone a private reason to keep their character to themselves. <strong>Every player gets one sealed role guess per game.</strong></p>
        <ul>
          <li><strong>How to guess:</strong> on your phone, tap "Seal a Role Guess", choose a living player (not yourself or a teammate), choose the character you believe they hold, and confirm. It cannot be changed or cancelled.</li>
          <li><strong>It stays sealed:</strong> the TV only announces that <em>someone guessed that player's role</em> — never who guessed, and never which role they guessed. The guesser and the guessed role are revealed and scored only at the end of the game, alongside the final points.</li>
          <li><strong>Guess the character, not antibodies:</strong> the possible answers are the characters in this game — Terrorist, Ordinary Citizen, Researcher, Journalist, Officer${hasFanatic ? ', Fanatic' : ''}. Guessing "Ordinary Citizen" for the secret antibody holder counts as correct.</li>
          <li><strong>Correct guess:</strong> you gain <strong>+2 points</strong>, and the guessed player loses <strong>1 point</strong>.</li>
          <li><strong>Wrong guess:</strong> you lose <strong>1 point</strong>; the guessed player is unaffected.</li>
          <li>You can only guess a player who is alive at the moment you seal it. If they die later, your sealed guess still counts at the end.</li>
          <li>Points can go below zero. A sealed guess still counts even if the guesser or the guessed player is eliminated before the end.</li>
        </ul>
        <h4>Secret Keeper bonus</h4>
        <p>At the end of the game, count how many times each player's character was <strong>correctly guessed</strong> (wrong guesses do not count). Every player tied for the <strong>fewest correct guesses against them</strong> — zero if nobody guessed their character right — receives a <strong>Secret Keeper bonus of +3 points</strong>.</p>
        <p class="callout">So revealing your identity is expensive: someone can earn +2 by guessing you, you lose 1, and you may miss out on the +3 Secret Keeper bonus. But remember — anyone can lie about their character, and a false claim can make someone waste their only guess.</p>`,
    },
    {
      id: 'announcements',
      title: '7 · Deaths and announcements',
      html: `
        <ul>
          <li><strong>Bullet and Officer deaths</strong> happen immediately. The TV announces the victim\'s name, number, and character.</li>
          <li><strong>Virus deaths</strong> are announced at the start of the new round, together with the cure status and the total number of infected players.</li>
          <li><strong>Antibody status is never announced</strong> — even when the antibody holder dies, they are shown only as an "Ordinary Citizen". It is revealed only at the end of the game.</li>
          <li>From round 2 onward, the TV always announces: <strong>cure status</strong>, <strong>who died from the virus</strong>, and <strong>how many players are infected</strong> (a count, not names).</li>
          <li><strong>Secret actions:</strong> every secret phone action shows a faint <em>Secret action performed</em> note at the side of the TV — no names and no details. A sealed role guess is different: the TV states <em>Someone guessed #N Name's role</em> (the guessed player, never the guesser and never the guessed role).</li>
          <li>Eliminated players are out: their phone locks to a spectator view. They cannot act or speak any more.</li>
        </ul>`,
    },
    {
      id: 'points',
      title: '8 · Points',
      html: `
        <table class="pts-table">
          <tbody>
            <tr><th>Terrorist</th><td><strong>4 points</strong> each if the Terrorists win (even if dead). 0 otherwise.</td></tr>
            <tr><th>Ordinary Citizen</th><td><strong>1 point</strong> if Citizens win, <strong>+1</strong> if they survive. 0 otherwise.</td></tr>
            <tr><th>Researcher</th><td><strong>1 point</strong> if Citizens win, <strong>+1</strong> if the cure is developed. 0 otherwise.</td></tr>
            <tr><th>Journalist</th><td><strong>1 point</strong> if Citizens win, <strong>+1</strong> if they survive. 0 otherwise.</td></tr>
            <tr><th>Officer <span class="tag">neutral</span></th><td>Points <strong>only if the Officer personally shoots ${tUpper}</strong>. ${terroristCount <= 1 ? 'Kill' : terroristCount === 2 ? 'Second kill' : 'Final kill'} by round 2 → <strong>4</strong>, round 3 → <strong>3</strong>, round 4 → <strong>2</strong>, round 5 → <strong>1</strong>, round 6+ → <strong>0</strong>. If ${terroristCount <= 1 ? 'the Terrorist' : terroristCount === 2 ? 'either Terrorist' : 'any Terrorist'} dies another way → <strong>0</strong>.</td></tr>
            ${hasFanatic ? '<tr><th>Fanatic <span class="tag">neutral</span></th><td>Points for dying from <strong>any</strong> cause: round 1 → <strong>3</strong>, rounds 2–3 → <strong>2</strong>, round 4 → <strong>1</strong>, round 5+ or alive → <strong>0</strong>.</td></tr>' : ''}
            <tr><th>Sealed role guess <span class="tag">everyone</span></th><td>Once per game on another living player (not yourself or a teammate). <strong>Correct:</strong> guesser <strong>+2</strong>, guessed player <strong>−1</strong>. <strong>Wrong:</strong> guesser <strong>−1</strong>. Scored at game end.</td></tr>
            <tr><th>Secret Keeper bonus <span class="tag">everyone</span></th><td>Every player whose character was correctly guessed the <strong>fewest times</strong> (0 if nobody got it right) receives <strong>+3</strong>. Ties share the bonus.</td></tr>
          </tbody>
        </table>
        <p class="muted">Everyone also remembers: this is a game of information. Points are settled at the end.</p>`,
    },
    {
      id: 'win',
      title: '9 · Winning the game',
      html: `
        <ul>
          <li><strong>Citizens win immediately</strong> when <strong>all Terrorists are dead</strong> OR the <strong>cure is developed</strong>.</li>
          <li><strong>Terrorists win immediately</strong> when <strong>all citizens are dead</strong> — every Ordinary Citizen (including the antibody holder), every Researcher and the Journalist. Living neutrals (Officer, Fanatic) do not keep the game alive.</li>
          <li><strong>8-player round limit:</strong> if the game reaches the <strong>end of round 7</strong> in an 8-player game, it ends there — if any Terrorist is still alive, the Terrorists win; otherwise the Citizens win. (Only 8-player games have this round cap; 7 and 9+ player games do not.)</li>
          <li>If the antibody holder dies before the cure, the cure can no longer be developed — the Citizens can then only win by eliminating ${tName}.</li>
          <li>The game ends the moment a win condition is met.</li>
        </ul>
        <p>Neutrals (Officer, Fanatic) do not belong to either side — they score points by their own rules no matter who wins.</p>`,
    },
    {
      id: 'tips',
      title: '10 · Tips for success',
      html: `<ul>${TIPS_FOR_ALL.map((t) => `<li>${t}</li>`).join('')}</ul>`,
    },
    {
      id: 'secrecy',
      title: '11 · Should I keep my identity secret?',
      html: `
        <p>${SECRECY_GUIDE.intro}</p>
        <h4>Why keep it secret</h4><ul>${SECRECY_GUIDE.whyHide.map((t) => `<li>${t}</li>`).join('')}</ul>
        <h4>When revealing (or bluffing) helps</h4><ul>${SECRECY_GUIDE.whenReveal.map((t) => `<li>${t}</li>`).join('')}</ul>
        <h4>Rules of thumb</h4><ul>${SECRECY_GUIDE.rulesOfThumb.map((t) => `<li>${t}</li>`).join('')}</ul>`,
    },
    {
      id: 'host',
      title: '12 · Host controls & tech',
      html: `
        <ul>
          <li>The first player to join is the <strong>host</strong>. In the lobby the host picks the round length and can remove players.</li>
          <li>After the game starts, the host can <strong>pause / resume</strong> the clock and <strong>end the round early</strong>. Use these if the room needs a moment.</li>
          <li>After the draw, the host starts Round 1. When the game ends, the host can start a rematch.</li>
          <li>Refreshing your phone is safe: your seat and private info come back. Do not clear cookies or switch browsers mid-game.</li>
          <li>If the TV disconnects, refresh <code>/tv</code> on the laptop. Nothing secret is ever shown on the TV.</li>
        </ul>`,
    },
  ];
}

export function renderRulesHTML(roleTable) {
  return `<div class="rules-doc">${rulesSections(roleTable)
    .map(
      (s) => `<details class="rule-sec" ${s.id === 'story' ? 'open' : ''} id="rule-${s.id}"><summary>${esc(s.title)}</summary><div class="rule-body">${s.html}</div></details>`,
    )
    .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// TV slides (concise, visual, public)
// ---------------------------------------------------------------------------

export function tvSlides(roleTable) {
  const n = Object.values(roleTable).reduce((a, b) => a + b, 0);
  const hasFanatic = roleTable.fanatic > 0;
  const terroristCount = roleTable.terrorist || 0;
  const researcherCount = roleTable.researcher || 0;
  const neutralCount = (roleTable.officer || 0) + (roleTable.fanatic || 0);
  const soloT = terroristCount === 1;
  const tName = terroristCount <= 1 ? 'the Terrorist' : terroristCount === 2 ? 'both Terrorists' : `all ${terroristCount} Terrorists`;
  const tUpper = terroristCount <= 1 ? 'the Terrorist' : terroristCount === 2 ? 'BOTH Terrorists' : `ALL ${terroristCount} Terrorists`;
  const researcherTeam = researcherCount === 1 ? 'The Researcher can' : `The ${researcherCount} Researchers know each other. Together, they can`;
  const researcherTap = researcherCount === 1 ? 'the Researcher taps the button once per round' : 'any Researcher taps the button; the team shares one attempt per round';
  const citizenTeam = roleTable.citizen + roleTable.researcher + roleTable.journalist;
  const seed = Math.min(4, n);
  const cw = (seed % n) + 1;
  const ccw = ((seed - 2 + n) % n) + 1;

  return [
    {
      kicker: 'Welcome to the house',
      title: 'The Virus Game',
      html: `
        <p class="tv-lead">A virus is spreading through the circle of numbers. ${terroristCount === 1 ? 'One hidden Terrorist planted' : `${terroristCount} hidden Terrorists planted`} it. The Citizens must stop them — and ${neutralCount === 1 ? 'one Neutral is' : `${neutralCount} Neutrals are`} playing for points of their own.</p>
        <div class="tv-two-col">
          <div class="tv-pill red"><strong>${soloT ? 'Terrorist' : 'Terrorists'} ×${terroristCount}</strong><span>Spread the virus. Win when all citizens — ordinary (including the antibody holder) and special — are dead.</span></div>
          <div class="tv-pill blue"><strong>Citizens ×${citizenTeam}</strong><span>Find the Terrorists or develop the cure.</span></div>
        </div>
        <p class="tv-note">Everyone has a public number and a secret character. Your phone shows your role, abilities, and private results. The TV shows the truth — and only the truth.</p>`,
    },
    {
      kicker: `This game · ${n} players`,
      title: 'The roles in the room',
      html: `
        <div class="tv-role-grid">
          ${ROLE_ORDER.filter((r) => roleTable[r] > 0)
            .map(
              (r) => `
            <div class="tv-role" style="--rc:${ROLE_META[r].color}">
              <div class="tv-role-ico">${ROLE_META[r].icon}</div>
              <div class="tv-role-name">${esc(roleName(r))}${roleTable[r] > 1 ? 's' : ''} <b>×${roleTable[r]}</b></div>
              <div class="tv-role-team">${esc(ROLE_META[r].teamLabel)}</div>
            </div>`,
            )
            .join('')}
        </div>
        <p class="tv-note">One Ordinary Citizen secretly carries antibodies — even they don't know who. Full role cards and tips are on each player's phone.</p>`,
    },
    {
      kicker: 'The circle',
      title: 'How the virus spreads',
      html: `
        <div class="tv-circle-row">
          <div class="tv-circle">${circleSVG(n, { size: 260 })}</div>
          <div class="tv-circle-text">
            <p><strong>1 and ${n} are neighbours.</strong> The Terrorists infect patient zero. From the start of the next round, the virus spreads <strong>one number in each direction every round</strong>.</p>
            <ul>
              <li>Example: <span class="hl-seed">#${seed}</span> infected in round 1 → <span class="hl-next">#${ccw} &amp; #${cw}</span> at the start of round 2 → two more at round 3, when #${seed} dies.</li>
              <li>Infected in round R → <strong>dies at the start of round R + 2</strong> unless cured.</li>
              <li><strong>Dead numbers are skipped.</strong></li>
              <li><strong>Antidote</strong> in the infection round stops that direction forever.</li>
              <li>The <strong>antibody holder</strong> recovers every round, never dies from the virus, but still passes it on. A bullet can kill them.</li>
            </ul>
          </div>
        </div>`,
    },
    {
      kicker: 'The cure',
      title: 'Two successes and the Citizens win',
      html: `
        <div class="tv-big-icons"><span class="tv-flask">${ROLE_META.researcher.icon}</span><span class="tv-arrow">→</span><span class="tv-flask">${ROLE_META.researcher.icon}</span><span class="tv-arrow">→</span><span class="tv-cure">CURE</span></div>
        <ul class="tv-rules">
          <li>${researcherCount === 1 ? 'The Researcher gets' : `The ${researcherCount} Researchers know each other. Together they get`} <strong>one mission per round</strong> on any living player.</li>
          <li>The mission succeeds only if that player is the <strong>antibody holder</strong>.</li>
          <li>No immediate answer — the TV announces progress at the <strong>start of the next round</strong>.</li>
          <li>Two successful missions → cure developed → <strong>Citizens win</strong>.</li>
          <li>If the antibody holder dies before the cure is complete, the cure is <strong>impossible</strong>. Then only eliminating ${tName} wins.</li>
        </ul>`,
    },
    {
      kicker: 'On your phones',
      title: 'How a round works',
      html: `
        <div class="tv-steps">
          <div class="tv-step"><b>1</b><span>Talk in person. No chat in the app — whisper, pass notes, use signals.</span></div>
          <div class="tv-step"><b>2</b><span>Use your phone for secret actions: bullets, antidotes, investigations, cure missions, shooting, and your one self-test.</span></div>
          <div class="tv-step"><b>3</b><span>Watch the clock. When the round ends (or the host ends it), the virus spreads and deaths are announced here on the TV.</span></div>
        </div>
        <p class="tv-note">Every role card on your phone includes full instructions, tips for success, and a secrecy guide. Read it during round 1.</p>`,
    },
    {
      kicker: 'Truth from the TV',
      title: 'Deaths & announcements',
      html: `
        <ul class="tv-rules">
          <li><strong>Bullet and Officer kills</strong> are announced immediately with <strong>name, number, and character</strong>.</li>
          <li>At the start of every round from round 2 the TV announces: <strong>cure status</strong> · <strong>virus deaths</strong> · <strong>number of infected players</strong> (a count, never names).</li>
          <li><strong>Antibody status is never announced</strong> — not even when the holder dies. It is revealed only at the end of the game.</li>
          <li><strong>Secret phone actions</strong> show a faint <em>Secret action performed</em> note at the side of the TV. A sealed role guess shows <em>Someone guessed #N Name's role</em> — the guessed player only, never the guesser or the guessed role.</li>
          <li>Eliminated players cannot act, speak, or chat. Their phone locks to a spectator view.</li>
        </ul>`,
    },
    {
      kicker: 'Points',
      title: 'What everyone is playing for',
      html: `
        <div class="tv-points">
          <div><b style="color:${ROLE_META.terrorist.color}">Terrorist</b><span>4 pts each if Terrorists win</span></div>
          <div><b style="color:${ROLE_META.citizen.color}">Ordinary Citizen</b><span>1 pt if Citizens win · +1 if they survive</span></div>
          <div><b style="color:${ROLE_META.researcher.color}">Researcher</b><span>1 pt if Citizens win · +1 if the cure is developed</span></div>
          <div><b style="color:${ROLE_META.journalist.color}">Journalist</b><span>1 pt if Citizens win · +1 if they survive</span></div>
          <div><b style="color:${ROLE_META.officer.color}">Officer</b><span>Only if they personally shoot ${tUpper}: 4 / 3 / 2 / 1 / 0 by round of ${terroristCount <= 1 ? 'the kill' : terroristCount === 2 ? 'second kill' : 'final kill'} (R2 / R3 / R4 / R5 / R6+). Otherwise 0.</span></div>
          ${hasFanatic ? `<div><b style="color:${ROLE_META.fanatic.color}">Fanatic</b><span>Any death: R1 = 3 · R2–3 = 2 · R4 = 1 · R5+ = 0</span></div>` : ''}
        </div>
        <p class="tv-note">Plus, for everyone: sealed role guesses and the Secret Keeper bonus — explained on the next slide.</p>`,
    },
    {
      kicker: 'Hidden identities pay',
      title: 'Sealed guesses & Secret Keeper bonus',
      html: `
        <div class="tv-two-col">
          <div class="tv-pill blue"><strong>One sealed guess each</strong><span>Guess a living player's character (not yourself or a teammate). The TV only says "Someone guessed #N Name's role" (never who guessed or the guessed role); everything is revealed at the end. Correct → you +2, them −1. Wrong → you −1.</span></div>
          <div class="tv-pill gold"><strong>Secret Keeper bonus +3</strong><span>At the end, whoever's character was correctly guessed the fewest times (zero if nobody got it right) wins +3. Ties all win.</span></div>
        </div>
        <ul class="tv-rules tight">
          <li>Guesses are made secretly on your phone and revealed only in the final scores.</li>
          <li>Guess the character, not antibodies: "Ordinary Citizen" is correct for the antibody holder.</li>
          <li>Tell someone your role and they can lock in a correct guess: +2 for them, −1 for you — and you may miss the +3 bonus.</li>
          <li>Bluffing is still fair: a lie can make someone waste their one guess.</li>
        </ul>`,
    },
    {
      kicker: 'Victory & secrets',
      title: 'How to win',
      html: `
        <div class="tv-two-col">
          <div class="tv-win"><strong>Citizens win</strong><span>All Terrorists are dead — or the cure is developed.${n === 8 ? ' (8 players: if round 7 ends with no Terrorist alive, Citizens win.)' : ''}</span></div>
          <div class="tv-win dark"><strong>Terrorists win</strong><span>All citizens are dead — ordinary (including the antibody holder), Researchers and the Journalist.${n === 8 ? ' (8 players: any Terrorist alive at the end of round 7 wins.)' : ''}</span></div>
        </div>
        <ul class="tv-rules tight">
          <li><strong>Keep your identity secret by default.</strong> Revealed power roles become targets — and anyone can fake a role.</li>
          <li><strong>Reveal only when it buys something:</strong> a Journalist naming a Terrorist, a positive test rallying help, a bluff that protects you.</li>
          <li>Watch the TV timeline. Compare it with claims. Whisper carefully — especially with your teammates.</li>
          <li>Full rules, role cards, tips, and the secrecy guide are on every phone.</li>
        </ul>`,
    },
  ];
}

// ---------------------------------------------------------------------------
// TV dashboard helpers
// ---------------------------------------------------------------------------

export function tvEventLine(ev) {
  if (ev.type === 'round_started') {
    if (ev.round === 1) return { icon: 'round', text: `Round 1 begins — good luck`, tone: 'round' };
    return { icon: 'round', text: `Round ${ev.round} started — the clock is running`, tone: 'round' };
  }
  if (ev.type === 'round_ended') {
    const bits = [`Cure ${ev.completed ? 'developed!' : ev.progressed ? `progress ${ev.cureProgress}/2` : `no progress (${ev.cureProgress}/2)`}`];
    if (ev.virusDeaths?.length) bits.push(`${ev.virusDeaths.length} virus death${ev.virusDeaths.length > 1 ? 's' : ''}`);
    bits.push(`${ev.infectedCount} infected`);
    return { icon: 'round', text: `Round ${ev.round} ended — ${bits.join(' · ')}`, tone: 'round' };
  }
  if (ev.type === 'death') {
    const d = ev.deaths[0];
    return { icon: 'skull', text: `#${d.number} ${d.name} eliminated — ${roleName(d.role)}`, tone: 'death' };
  }
  if (ev.type === 'game_over') {
    return { icon: 'trophy', text: `Game over — ${ev.winner === 'citizens' ? 'Citizens' : 'Terrorists'} win`, tone: 'gameover' };
  }
  return { icon: 'info', text: ev.type, tone: 'info' };
}

/**
 * Public info log — the shared record behind the TV's PUBLIC LOG rail / full-log
 * overlay and the phone's Public info log tab. Deaths and cure-research results
 * are grouped by round, with the latest round first and newest entry first
 * inside each round. Built only from public view.events.
 * Returns [{ round, final, infectedCount, entries: [{ kind, tone, text }] }]
 * where kind is 'research' | 'death' | 'result' and tone drives styling.
 */
export function publicInfoLog(events = []) {
  const groups = new Map();
  const groupFor = (key) => {
    if (!groups.has(key)) groups.set(key, { key, round: typeof key === 'number' ? key : null, final: key === 'final', infectedCount: null, entries: [] });
    return groups.get(key);
  };
  (Array.isArray(events) ? events : []).forEach((ev, idx) => {
    if (!ev || typeof ev !== 'object') return;
    const ts = Number(ev.ts) || 0;
    if (ev.type === 'round_ended') {
      const r = Number(ev.round) || 0;
      const g = groupFor(r);
      if (typeof ev.infectedCount === 'number') g.infectedCount = ev.infectedCount;
      const research = ev.completed
        ? { kind: 'research', tone: 'cure', text: 'Cure developed — Citizens win' }
        : ev.progressed
          ? { kind: 'research', tone: 'cure', text: `Cure research: progress made (${ev.cureProgress}/2)` }
          : { kind: 'research', tone: 'neutral', text: `Cure research: no progress (${ev.cureProgress}/2)` };
      g.entries.push({ ...research, ts, seq: idx });
      for (const d of ev.virusDeaths || []) {
        g.entries.push({
          kind: 'death',
          tone: 'death',
          text: `#${d.number} ${d.name} died from the virus — ${roleName(d.role)}`,
          ts,
          seq: idx,
        });
      }
    } else if (ev.type === 'death') {
      const r = Number(ev.round) || 0;
      const g = groupFor(r);
      for (const d of ev.deaths || []) {
        g.entries.push({ kind: 'death', tone: 'death', text: `#${d.number} ${d.name} eliminated — ${roleName(d.role)}`, ts, seq: idx });
      }
    } else if (ev.type === 'game_over') {
      const g = groupFor('final');
      g.entries.push({
        kind: 'result',
        tone: 'result',
        text: `Game over — ${ev.winner === 'citizens' ? 'Citizens win' : 'Terrorists win'}`,
        ts,
        seq: idx,
      });
    }
  });
  return [...groups.values()]
    .filter((g) => g.entries.length)
    .map((g) => ({
      round: g.round,
      final: g.final,
      infectedCount: g.infectedCount,
      entries: g.entries
        .sort((a, b) => b.ts - a.ts || b.seq - a.seq)
        .map(({ kind, tone, text }) => ({ kind, tone, text })),
    }))
    .sort((a, b) => (b.final ? 1 : 0) - (a.final ? 1 : 0) || (b.round ?? -1) - (a.round ?? -1));
}

/** Client-side copy of the role table, used for lobby rules before a game exists. */
export function roleTableForClient(n) {
  const count = Math.max(7, Math.floor(Number(n) || 10));
  const terrorist = Math.max(2, Math.floor(count / 6));
  const researcher = count === 7 ? 1 : Math.max(2, Math.floor(count / 5));
  const journalist = Math.max(1, Math.floor(count / 8));
  const officer = Math.max(1, Math.floor(count / 8));
  const fanatic = count >= 9 ? Math.max(1, Math.floor((count - 1) / 8)) : 0;
  const citizen = count - (terrorist + researcher + journalist + officer + fanatic);
  return { terrorist, citizen, researcher, journalist, officer, fanatic };
}
