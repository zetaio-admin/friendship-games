// Gem Black Market — shared copy, card helpers, rules sheet and TV briefing slides.

export const CARD_META = {
  diamond: { label: 'Diamond', short: 'Diamond', tone: 'sky', color: '#7dd3fc', words: 'Diamonds' },
  gold: { label: 'Gold', short: 'Gold', tone: 'gold', color: '#fbbf24', words: 'Golds' },
  silver: { label: 'Silver', short: 'Silver', tone: 'silver', color: '#cbd5e1', words: 'Silvers' },
  copper: { label: 'Copper', short: 'Copper', tone: 'copper', color: '#f0a35c', words: 'Coppers' },
  bomb: { label: 'Bomb', short: 'Bomb', tone: 'flame', color: '#f0645f', words: 'Bombs' },
};

export const STEP_LABELS = {
  idle: 'Get ready',
  bid: 'Opening bid',
  swap: 'Swap',
  reveal: 'Round reveal',
  ended: 'Result',
};

export function cardMeta(card) {
  if (!card || card.hidden) return { label: 'Hidden', short: 'Hidden', tone: 'hidden', color: '#8b93a7', words: 'Hidden' };
  if (card.kind === 'bomb' || card.type === 'bomb') return CARD_META.bomb;
  return CARD_META[card.type] || { label: 'Gem', short: 'Gem', tone: 'spot', color: '#9a8cff', words: 'Gems' };
}

function minus(n) {
  const v = Number(n) || 0;
  return v < 0 ? `−${Math.abs(v)}` : String(v);
}

/** Human-readable card name: "Diamond 6", "Copper 1", "Bomb −6". */
export function cardLabel(card) {
  if (!card || card.hidden) return 'Hidden card';
  const m = cardMeta(card);
  if (card.kind === 'bomb' || card.type === 'bomb') return `Bomb ${minus(card.value)}`;
  return `${m.label} ${minus(card.value)}`;
}

/** Compact label for tiny chips: "Dia 6", "Gld 5", "Sil 3", "Cop 1", "Bomb −6". */
export function cardShort(card) {
  if (!card || card.hidden) return '?';
  if (card.kind === 'bomb' || card.type === 'bomb') return `Bomb ${minus(card.value)}`;
  const m = {
    diamond: 'Dia',
    gold: 'Gld',
    silver: 'Sil',
    copper: 'Cop',
  }[card.type] || 'Gem';
  return `${m} ${minus(card.value)}`;
}

export function prettyDelta(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0';
}

/** Short ticker line for a public event (TV feed + phone flashes). */
export function eventTicker(ev) {
  if (!ev) return null;
  switch (ev.type) {
    case 'bid_started':
      return { tag: 'OPENING BID', tone: 'spot', text: `Secret bids are open — bid points for first pick (${ev.seconds}s).` };
    case 'bid_submitted':
      return { tag: 'BID', tone: 'spot', text: `${ev.playerName} locked a bid (${ev.submittedCount}/${ev.totalPlayers}).` };
    case 'bid_resolved':
      return {
        tag: 'FIRST PLAYER',
        tone: 'gold',
        text: `${ev.winnerName} wins the opening bid with ${ev.amount} point${ev.amount === 1 ? '' : 's'} — leads Round 1.`,
      };
    case 'round_started': {
      const why =
        ev.firstPlayerReason === 'bid'
          ? 'won the opening bid'
          : ev.firstPlayerReason === 'minus6'
            ? 'holds the −6 bomb'
            : ev.firstPlayerReason === 'minus4'
              ? 'holds the −4 bomb'
              : 'stays first';
      return { tag: `ROUND ${ev.round}`, tone: 'mint', text: `Fresh deal — ${ev.firstPlayerName} leads (${why}).` };
    }
    case 'turn_started':
      return {
        tag: ev.pass === 'ccw' ? 'REVERSE PASS' : 'SWAP',
        tone: ev.pass === 'ccw' ? 'sky' : 'spot',
        text: `${ev.playerName} must swap${ev.pass === 'ccw' ? ' — reverse order' : ''}.`,
      };
    case 'pass_changed':
      return { tag: 'REVERSE PASS', tone: 'sky', text: 'Pass reversed — everyone swaps once more, last player first.' };
    case 'swap_made': {
      let target = '';
      if (ev.targetKind === 'slot') target = `buyer slot ${Number(ev.slotIndex) + 1}`;
      else if (ev.targetKind === 'trash') target = 'the trash';
      else target = ev.targetPlayerName || 'another player';
      return {
        tag: 'SWAP',
        tone: ev.targetKind === 'slot' ? 'gold' : ev.targetKind === 'trash' ? 'muted' : 'spot',
        text: `${ev.playerName} swapped with ${target}${ev.auto ? ' (auto)' : ''}.`,
      };
    }
    case 'bomb_bonus':
      return { tag: 'BOMB +3', tone: 'flame', text: `${ev.playerName} passed a bomb — +${ev.amount} points.` };
    case 'peeked':
      return {
        tag: 'PEEK',
        tone: 'group',
        text: `${ev.playerName} spent ${ev.cost} point${ev.cost === 1 ? '' : 's'} to peek at a hidden card.`,
      };
    case 'round_revealed':
      return {
        tag: `ROUND ${ev.round} REVEAL`,
        tone: 'group',
        text: `All cards revealed — Round ${ev.round} scored.${ev.finalRound ? ' Final manitto math next!' : ` Host starts Round ${ev.round + 1}.`}`,
      };
    case 'game_over':
      return { tag: 'GAME OVER', tone: 'mint', text: `${ev.winnerName} wins Gem Black Market!` };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Rules copy (phone briefing + rules sheet)
// ---------------------------------------------------------------------------

export function rulesSections() {
  return [
    {
      heading: 'The idea',
      html: `<p>A shady gem trading floor. Every player holds <b>one hidden card</b> — a gem or a bomb. Three cards sit in the <b>Buyers’ slot</b> and one in the <b>trash</b>. Each round you <b>must swap</b> your card twice: once clockwise, once in reverse. At the end of the round the whole table flips over and your gem is scored against what the buyers want.</p>
        <p>After the last round your points are multiplied by a <b>secret Manitto’s</b> points. You never see who your partner is until the final reveal.</p>`,
    },
    {
      heading: 'Cards & the board',
      html: `<p>Each round is dealt from a fresh deck of <b>${'{gems}'} gems + 2 bombs</b> — one card to each player, <b>3 cards in the Buyers’ slot</b>, and <b>1 card in the trash</b>.</p>
        <ul>
          <li><b>Gems:</b> Copper, Silver, Gold and Diamond, each with a point value. On the standard 9-player table: Copper 1, 1, 2, 2 · Silver 2, 3, 4 · Gold 4, 5 · Diamond 5, 6.</li>
          <li><b>Bombs:</b> <b>−6</b> and <b>−4</b>. Hold one at round end and those points are subtracted from your score.</li>
          <li>Cards stay hidden on your phone and face down on the TV until the round reveal. During the round you only see <b>your own card</b>.</li>
        </ul>`,
    },
    {
      heading: 'Opening bid — who leads Round 1',
      html: `<p>Your private draw number sets the base order. Before Round 1 everyone makes a <b>secret bid in points</b> for first player.</p>
        <ul>
          <li>Highest bid leads Round 1; ties go to the lower draw number.</li>
          <li>The <b>winner pays their bid</b> in points (subtracted from their score). Losing bids cost nothing.</li>
          <li>Play order follows the draw numbers starting from the first player — first player swaps first and last in the round.</li>
          <li>If the bid timer runs out, all missing bids count as 0.</li>
        </ul>`,
    },
    {
      heading: 'The two swap passes',
      html: `<p>Each round has <b>two mandatory swap passes</b>: first in order (<b>clockwise</b> from the first player), then in <b>reverse</b> (last player first, first player last).</p>
        <ul>
          <li>On your turn you <b>must</b> swap your current card with one target: <b>another player’s card</b>, a card in the <b>Buyers’ slot</b> (slot 1–3), or the <b>trash</b>.</li>
          <li><b>Bombs can only be swapped with another player.</b> You cannot place a bomb into the Buyers’ slot or the trash — and if you hold a bomb, only player targets are offered.</li>
          <li><b>Bomb +3:</b> whenever another player takes a bomb out of your hand, <b>you immediately gain +3 points</b>. (Taking a bomb from the slot/trash or holding one gives no bonus.)</li>
          <li>If the swap timer runs out, your card is auto-swapped with the next player in the pass.</li>
        </ul>`,
    },
    {
      heading: 'Peeking',
      html: `<p>While the swap passes are running you may <b>peek</b> at any one hidden card in the <b>Buyers’ slot</b> or the <b>trash</b>.</p>
        <ul>
          <li>Each peek costs <b>{peekCost} point{peekCostS}</b>, deducted from your score — you can peek as often as you like if you are willing to pay.</li>
          <li>Only you see the result on your phone; the table only hears that you peeked.</li>
          <li>Peeking does not use up your swap — you still must make your swap on your turn.</li>
        </ul>`,
    },
    {
      heading: 'Round scoring',
      html: `<p>When both passes finish, all cards flip face up and everyone scores:</p>
        <ul>
          <li><b>Gem match:</b> if your gem’s <b>type</b> appears in the Buyers’ slot, you score <b>your card’s value × the number of Buyers’ slot cards of that type</b>. (Two Silvers in the Buyers’ slot → your Silver 3 scores 6.) No matching buyer type → 0.</li>
          <li><b>Diamond bonus:</b> scoring with a Diamond gives <b>+1 point</b> immediately.</li>
          <li><b>Bomb:</b> holding a bomb at round end subtracts its value (−6 or −4).</li>
          <li><b>Costs:</b> subtract your peek costs and (in Round 1) your winning bid. Bomb-passing +3 bonuses are already added when they happen.</li>
          <li>Your <b>own total</b> carries across rounds. All cards and round scores are revealed after every round.</li>
        </ul>`,
    },
    {
      heading: 'Who leads the next round',
      html: `<p>The next round is dealt fresh (new hands, new Buyers’ slot, new trash) and the leader is:</p>
        <ul>
          <li>The player holding the <b>−6 bomb</b> at the end of the previous round.</li>
          <li>If the −6 is in the Buyers’ slot or the trash, the player holding the <b>−4 bomb</b>.</li>
          <li>If no player holds a bomb, the <b>previous first player stays first</b>.</li>
        </ul>
        <p>No more bidding after Round 1.</p>`,
    },
    {
      heading: 'The Manitto multiplication & payout',
      html: `<p>After the final round, a secret <b>Manitto</b> is revealed for every player. Your <b>final score = your own total × your Manitto’s own total</b>.</p>
        <ul>
          <li>Partners stay secret from everyone — including you — until the final reveal. A negative total multiplies too, so enemies can accidentally save you… or sink you.</li>
          <li>Rankings use final score (ties: higher own total, then lower draw number).</li>
        </ul>
        <div class="gbm-pay-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>`,
    },
    {
      heading: 'Timers & host',
      html: `<p>Bid timer: missing bids count as 0 when it expires. Swap timer: each player’s turn auto-swaps with the next player when it runs out. After each round reveal the race waits for the host to press <b>Start Round N</b>; after the final round the Manitto reveal resolves the game.</p>
        <p>The host can pause/resume the clock, force the current step to resolve, or restart the game.</p>`,
    },
  ];
}

export function renderRulesHTML(opts = {}) {
  const peekCost = opts.peekCost ?? 1;
  const body = rulesSections()
    .map((s) => {
      const html = s.html
        .replace(/\{gems\}/g, 'N + 2')
        .replace(/\{peekCostS\}/g, peekCost === 1 ? '' : 's')
        .replace(/\{peekCost\}/g, String(peekCost));
      return `<details class="rule-sec" open><summary>${s.heading}</summary><div class="rule-body">${html}</div></details>`;
    })
    .join('');
  return `<div class="rules-doc gbm-rules-doc">${body}</div>`;
}

// ---------------------------------------------------------------------------
// TV waiting-room / pre-game briefing slides
// ---------------------------------------------------------------------------

export function tvSlides() {
  return [
    {
      kicker: 'GEM BLACK MARKET · THE SECRET',
      title: 'Pass the gems. Dump the bombs.',
      html: `<p class="gbm-slide-lead">Everyone holds <b>one hidden card</b> — a gem or a bomb. Three cards sit in the <b>Buyers’ slot</b>, one in the <b>trash</b>. Every round you swap twice… and at the end your points are multiplied by a <b>secret Manitto’s</b> points.</p>
        <div class="gbm-slide-two">
          <div class="gbm-slide-pill"><b>Your card</b><span>Private on your phone — gems score, bombs burn.</span></div>
          <div class="gbm-slide-pill"><b>Buyers’ slot</b><span>Three hidden cards. Match a type to score.</span></div>
        </div>
        <p class="gbm-slide-note">Nobody sees anyone else’s card until the round reveal.</p>`,
    },
    {
      kicker: 'THE BOARD',
      title: 'One card each · 3 buyers · 1 trash',
      html: `<ul class="gbm-slide-list">
          <li><b>Every player:</b> one hidden gem or bomb.</li>
          <li><b>Buyers’ slot:</b> 3 hidden cards — their <b>types</b> decide what scores this round.</li>
          <li><b>Trash:</b> 1 hidden card anyone can swap with.</li>
          <li><b>Gems:</b> Copper 1–2 · Silver 2–4 · Gold 4–5 · Diamond 5–6 on a 9-player table (the deck scales with the table).</li>
          <li><b>Bombs:</b> −6 and −4. Hold one at reveal and you lose its value.</li>
        </ul>`,
    },
    {
      kicker: 'THE SWAP',
      title: 'Two passes — clockwise, then reverse',
      html: `<ul class="gbm-slide-list">
          <li><b>Pass 1:</b> in order from the first player. <b>Pass 2:</b> reverse order — first player goes first and last.</li>
          <li>On your turn you <b>must swap</b> your card with another player, a Buyers’ slot card, or the trash.</li>
          <li><b>Bombs only swap with another player</b> — never into the Buyers’ slot or trash.</li>
          <li>Whoever receives your bomb doesn’t pay you… the <b>table pays you +3 points</b> immediately.</li>
        </ul>`,
    },
    {
      kicker: 'PEEKING',
      title: 'Knowledge costs points',
      html: `<p class="gbm-slide-lead">During the swap passes you may spend points to <b>peek</b> at any card in the Buyers’ slot or the trash.</p>
        <div class="gbm-slide-two">
          <div class="gbm-slide-pill"><b>Buyers’ slot</b><span>See one hidden buyer card privately.</span></div>
          <div class="gbm-slide-pill"><b>Trash</b><span>See what’s been thrown away.</span></div>
        </div>
        <p class="gbm-slide-note">Only you see the card. The table only hears that you peeked — and the cost comes off your score.</p>`,
    },
    {
      kicker: 'ROUND SCORE',
      title: 'Match the type — multiply by buyers',
      html: `<ul class="gbm-slide-list">
          <li><b>Gem:</b> if your gem type appears in the Buyers’ slot → <b>value × number of buyers of that type</b>.</li>
          <li><b>Diamond bonus:</b> scoring with a Diamond adds <b>+1</b>.</li>
          <li><b>Bomb:</b> −6 or −4 at reveal.</li>
          <li><b>Costs:</b> peeks and the winning opening bid come off your total. Bomb-passing +3 is added immediately.</li>
          <li>No matching buyer type? Your gem scores 0.</li>
        </ul>`,
    },
    {
      kicker: 'WHO LEADS NEXT',
      title: 'The −6 bomb carries the lead',
      html: `<ul class="gbm-slide-list">
          <li>At the end of the round, the holder of the <b>−6 bomb</b> leads the next round.</li>
          <li>If −6 is in the Buyers’ slot or the trash, the <b>−4</b> holder leads.</li>
          <li>If nobody holds a bomb, the <b>previous first player</b> stays first.</li>
          <li>Rounds 2 and 3 are dealt <b>fresh</b> — new hands, buyers, trash. Only Round 1 uses the secret opening bid.</li>
        </ul>`,
    },
    {
      kicker: 'THE MANITTO MULTIPLICATION',
      title: 'Your total × your secret partner’s total',
      html: `<p class="gbm-slide-lead">After the final round every player’s secret <b>Manitto</b> is revealed. Your final score is <b>your own total × your Manitto’s own total</b>.</p>
        <div class="gbm-slide-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>
        <p class="gbm-slide-note">A negative total multiplies too. The highest final score wins.</p>`,
    },
  ];
}
