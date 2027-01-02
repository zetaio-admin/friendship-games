// Pure browser-and-Node 1-round Time Auction demo running on the real
// Time Auction gem values & all-pay blind clock rules (zero network calls).
// Human "You" holds a tactile bid button to spend private seconds from a 5:00
// bank against 2 bots (Maya & Kenji) for a high-value gemstone lot.

export const START_BANK_MS = 300_000; // 5:00.00
export const MAX_DEMO_HOLD_MS = 12_000;

const LOTS = Object.freeze([
  { id: 'diamond-3k', label: 'Diamond 3K', value: 18, note: '6× multiplier · 3 Karats' },
  { id: 'sapphire-4k', label: 'Sapphire 4K', value: 20, note: '5× multiplier · 4 Karats' },
  { id: 'emerald-4k', label: 'Emerald 4K', value: 16, note: '4× multiplier · 4 Karats' },
]);

export function formatSec(ms) {
  const s = Math.max(0, Number(ms) || 0) / 1000;
  return `${s.toFixed(2)}s`;
}

export function formatClock(ms) {
  const clamped = Math.max(0, Math.round(Number(ms) || 0));
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function createTimeAuctionDemo({ rng = Math.random } = {}) {
  const lot = LOTS[Math.floor(rng() * LOTS.length)] || LOTS[0];
  // Maya bids boldly (2.2s - 5.1s), Kenji tries to snipe efficiently (1.1s - 3.6s)
  const mayaBidMs = Math.round(2200 + rng() * 2900);
  const kenjiBidMs = Math.round(1100 + rng() * 2500);

  let step = 'bidding'; // 'bidding' | 'revealed'
  let result = null;

  function resolve(yourBidMsRaw) {
    if (step === 'revealed') return { ok: true, snapshot: snapshot() };
    const yourBidMs = Math.max(0, Math.min(MAX_DEMO_HOLD_MS, Math.round(Number(yourBidMsRaw) || 0)));
    const rows = [
      { id: 'you', name: 'You', isYou: true, bidMs: yourBidMs, remainingMs: START_BANK_MS - yourBidMs },
      { id: 'bot-maya', name: 'Maya', isYou: false, bidMs: mayaBidMs, remainingMs: START_BANK_MS - mayaBidMs },
      { id: 'bot-kenji', name: 'Kenji', isYou: false, bidMs: kenjiBidMs, remainingMs: START_BANK_MS - kenjiBidMs },
    ];
    const positive = rows.filter((r) => r.bidMs > 0);
    positive.sort((a, b) => b.bidMs - a.bidMs || b.remainingMs - a.remainingMs);
    const winner = positive[0] || null;

    rows.sort((a, b) => b.bidMs - a.bidMs);
    const runnerUp = rows[1] || null;
    const marginMs = winner && runnerUp ? Math.max(0, winner.bidMs - runnerUp.bidMs) : 0;

    let reaction;
    if (!winner) {
      reaction = { speaker: 'Maya', quote: '“Nobody bid? We all waited for each other to flinch.”' };
    } else if (winner.isYou) {
      reaction =
        marginMs < 600
          ? { speaker: 'Maya', quote: `“Are you kidding me?! You beat me by ${formatSec(marginMs)}!”` }
          : { speaker: 'Kenji', quote: `“You burned ${formatSec(yourBidMs)} for that gem. Let’s see if your clock survives.”` };
    } else if (yourBidMs === 0) {
      reaction = { speaker: winner.name, quote: '“Thanks for passing — I’ll gladly take the Diamond.”' };
    } else {
      reaction = {
        speaker: winner.name,
        quote: `“You let go ${formatSec(Math.max(0, winner.bidMs - yourBidMs))} too early — and you still lose the time you burned.”`,
      };
    }

    step = 'revealed';
    result = {
      lot,
      rows,
      winnerId: winner?.id || null,
      winnerName: winner?.name || null,
      youWon: !!winner?.isYou,
      marginMs,
      reaction,
    };
    return { ok: true, snapshot: snapshot() };
  }

  function snapshot() {
    return {
      step,
      lot,
      startBankMs: START_BANK_MS,
      maxHoldMs: MAX_DEMO_HOLD_MS,
      result,
    };
  }

  return { snapshot, resolve };
}
