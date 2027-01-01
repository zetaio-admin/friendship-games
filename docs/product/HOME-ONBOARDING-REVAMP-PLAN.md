# Whisoo Homepage + Onboarding Rebuild: Plan v2

**Branch:** `feat/home-onboarding-revamp`, from `main` at `e871fb9`. No tag numbers while we work on it.
**Workflow** (checked in `deploy/hetzner/deploy-staging.sh` + `whisoo-ctl.sh`):
- While iterating: `sudo whisoo staging deploy --branch feat/home-onboarding-revamp`
- **Accept:** merge to `main` → tag `0.0.3.<hash>` → `sudo whisoo deploy 0.0.3.<hash>`
- **Abandon:** delete the branch → `sudo whisoo staging deploy 0.0.2.4ea0bf9` (or `sudo whisoo staging rollback`)

The v1 sections that aren't mentioned below still apply. The competitor checks, the rejected "nobody eliminated" line and the logged parallel-heats work are all unchanged.

---

## What your answers locked in

| # | Decision | What I'll build |
|---|---|---|
| 1 | Hero primary CTA = **Play a round now** | The demo opens full screen on mobile and inline on desktop. **Closing the demo** (or finishing it) shows a "Host for Free" layer: result, one line about the room, **Start my free trial** (email sheet), and "Not now" |
| 2 | **Emailing the link stays the way in** (a real, verified email = a real lead) | Step 2 becomes **"Check your inbox"** with a **smart Open Inbox button** picked from the email domain: Gmail, Outlook/Hotmail/Live, Yahoo, iCloud, Proton, or a generic fallback that opens the `mailto:` app on mobile. The current **dead-end "Open Host Dashboard" button is removed**. Resend link and change email stay. The key is **never shown on screen**. If Resend fails we still revoke the key, same as today |
| 3 | $29 Host Year Pass OK (price subject to review) + keep corporate plans with yearly prices + trial rethink | See sections A and B |
| 4 | Branch and tag flow | Natural branch name, staging first, tag only on merge |

---

## A. The trial: what I recommend

I weighed 4 options. The deciding fact: **Whisoo is bought for an occasion, not used daily.** Most hosts play once every few weeks.

| Option | Good | Bad | Verdict |
|---|---|---|---|
| **Free month** (time-based) | Great for corporate evaluators | A monthly host gets their one night free and then has no reason to pay. Trial emails would have to stretch over 30 days | ❌ Time isn't the value axis |
| **Free selected games** (forever) | Builds habit, competitors do this | If the free games are the good ones, nobody pays. If they're weak, first impressions suffer. Needs game gating in host, TV and engine code. Shows only part of "one scoreboard all night" | ❌ Weakens the "full show" promise, and it's the biggest build |
| **Free by player count** (e.g. free forever for 4 or fewer) | Natural, because people count *is* our value axis (12 → 40) | Free for couples and small groups forever cannibalizes the Game Night Pass. A forever-free key breaks the current trial lifecycle emails | ⏸ **Later A/B experiment**, not now |
| **Free by number of rooms, short window** ✅ | Fixes a **real blocker we have today**: the current free key is single-use, so a host who opens a **test room** alone before the party **burns their free night**. Runs on the existing reusable-key engine. No new gating code | Needs small lead-tracking changes (below) | ✅ **Recommended** |

### Recommended: "Free Trial: try everything for 14 days"
- **Every game · up to 12 players** (same as Game Night, so the trial is the real product) · **up to 3 rooms** · 12-hour rooms · valid 14 days · no card.
- Engine: **the same host-key engine**. The new trial key is `reusable: true, maxUses: 3, maxPlayers: 12, sessionHours: 12, tier: 'trial'`. The `/host/create` checks for reusable keys and `maxUses` already exist at `server.js:3394–3409`.
- Upgrade triggers: a 4th room, the 14-day expiry, or 13+ guests → Game Night / Year Pass / Big Party.
- Headline: *"Try everything free for 14 days. Test it alone, then host the real night."*
- The podium guest loop (`podium_guest`) gives out the same trial.

### The host key itself: keep it, add an email-code wallet
The long UUID isn't a blocker **for the first night**, because it travels inside the emailed 1-click link. It **becomes** one with the **Year Pass** and corporate yearly plans: a long-lived reusable key gets used on many devices (TV laptop, office PC, a new phone).
- **Add "Host sign-in with email code"** on `/host`: enter email → 6-digit one-time code (10 minutes, rate-limited, counts toward the transactional Resend reserve) → list of **your valid passes**, with tap-to-host. It looks up keys by the `buyerEmail` they already store.
- No accounts and no passwords. Pasting a UUID still works. Nothing existing breaks.

---

## B. Pricing layout (everything stays one-time, nothing auto-renews)

**Home & Parties tab**

| Plan | Price | Status |
|---|---|---|
| Free Trial | $0 · 14 days · 3 rooms · 12 players | **Replaces** the Free 1st Night on the page |
| Game Night Pass | $5.99 · 12 players · 12h | Keep |
| **Host Year Pass** | **$29** · reusable · unlimited nights · 12 players · 365 days | **New** |
| Big Party Pass | $19.99 · 40 players · 24h | Keep |
| 5-Night Bundle | $15.99 | Hidden from the page, still sellable (old links, gifts) |

**Teams & Venues tab** (prices are a proposal for your review)

| Plan | Price | Status |
|---|---|---|
| Team Event Pass | $69 · 1 event · 40 players · 24h · PDF receipt + run-of-show | Keep (renamed from "Team & Offsite Pass" on the page only; the SKU `team` is unchanged) |
| **Team Year Pass** | **$299** · reusable · unlimited events · 40 players · 24h rooms · 365 days · PDF receipt + run-of-show | **New.** Priced at about 4 events, against vendors charging $1,000+ per session |
| Venue & Campus Season | $99 · 90 days | Keep |
| **Venue & Campus Year** | **$299** · 365 days | **New.** Same engine as the Season pass, longer validity |

**Needs from you later:** create 3 Gumroad products (Host Year, Team Year, Venue Year) and send me the permalinks. Until then those cards show "Coming soon" on staging. Terms and refund copy go to the CLO for a redline.

---

## C. Backward compatibility and downstream changes

**Rule: the key engine and all existing key records stay exactly as they are.** Old keys keep their own `reusable`, `maxUses`, `maxPlayers`, `sessionHours` and `expiresAt`, so they behave exactly as before.

| Existing thing | What happens |
|---|---|
| Already-issued Free 1st Night keys (single-use, 10 players) | Work as issued. Their lifecycle emails still make sense |
| Paid keys (night, bundle, party, team, venue) | Untouched |
| **Marketplace reviewer keys** (Google Meet `13174449196`, Zoom: reusable 90-day test host key) | Untouched, with a **regression test** that locks their behaviour. Embed auth (`/api/embed/*`) isn't modified |
| `tier: 'trial'`, `leadType: 'trial'`, `podium_guest` | Kept as they are, so admin filters, campaigns segments and the host.js trial cap keep working |

| Downstream piece | Change |
|---|---|
| `src/leads.js` `TRIAL_PLAN` | Add `reusable: true, maxUses: 3`, `maxPlayers: 12`. Versioned as `trialVersion: 2` on new keys and leads |
| `src/server.js` trial claim + `/host/create` lead link | A lead can now have **several sessions**: keep `sessionId` (first), add `sessionIds[]`, look up by `keyId` (`findLeadByKeyId` already exists) |
| `src/email-templates.js` | Trial email + Day-1 / mid / expiry / follow-up / Day-14 copy: "free night" becomes "14-day trial, 3 rooms" **only for v2 leads**. v1 leads keep their current copy. Add the OTP code email |
| Lifecycle sweep (`server.js` ~488–620) | Still paused by default (`EMAIL_CAMPAIGNS_ENABLED=false`). Only the copy is version-aware |
| `public/js/admin.js` | Keys list shows trial version + rooms used (x/3). Leads show rooms hosted. New plans appear in the pricing/keys views |
| `public/js/host.js` | Trial banner: "Room 1 of 3 · 12 players · ends in X days". Email-code sign-in + passes list |
| `src/billing.js` | 3 new plans (Host Year, Team Year, Venue Year) + webhook mapping; `bundle` flagged `hiddenOnPage` |
| Marketing, SEO pages, `llms.txt`, FAQ JSON-LD, terms and privacy | Trial wording updated via `npm run seo:gen`. The CLO reviews terms |
| Tests | Old-key regression suite + new trial, OTP and plan tests. Full `npm test` + `security:scan` must pass |

---

## D. Build order on `feat/home-onboarding-revamp`

| # | Step | Gate |
|---|---|---|
| 0 | Cut the branch, commit the competitor docs + this plan (`docs/product/`), local free-pass funnel check | — |
| 1 | **Remove One vs 2 bots demo** (real engine + bot modules) + "Host for Free" layer when it closes | — |
| 2 | **Isolated preview** of the new homepage: mobile app shell, desktop, light mode, demo, trial sheet with the smart inbox button, new pricing tabs. Playwright screenshots | **Your approval** |
| 3 | Trial v2 (server, emails, host banner, admin) + backward-compat tests | — |
| 4 | Email-code host sign-in + passes wallet | — |
| 5 | New plans in `billing.js` + pricing UI (Gumroad links when you have them) | Gumroad permalinks |
| 6 | Move the preview into live `marketing.*`, lineup SEO pages, analytics events, QA | — |
| 7 | Deploy the branch to staging for you to review, keep iterating → accept (merge, tag `0.0.3.<hash>`, prod) or abandon | **Your sign-off** |

## Still open (confirm or adjust)
1. **Trial = 14 days · 3 rooms · 12 players** (recommended), or a different number of rooms, days or players?
2. **Corporate yearly:** Team Year **$299** and Venue & Campus Year **$299**, or other prices?
