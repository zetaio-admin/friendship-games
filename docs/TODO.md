# Whisoo — Master TODO & Roadmap

> Living backlog for Whisoo (`whisoo.com` / `play.whisoo.com`). Add new items anytime; see [roadmap-briefs.md](./roadmap-briefs.md) for deep strategy briefs on Meeting Apps and AI Agent Play, and [DESIGN-PRINCIPLES.md](./DESIGN-PRINCIPLES.md) for the non-negotiable TV/Phone/Host experience laws.

## Versioning & Release Policy
- **Format:** `0.x.y.<short-hash>` pre-1.0 (`0.0.0.*` = pre-ON-AIR-STUDIO baseline; `0.0.1.*` = ON-AIR STUDIO overhaul series).
- **Release Branches:** Whenever we jump a version line (e.g. `0.0.0` → `0.0.1`, or future `0.0.1` → `0.1.0`), cut and push a permanent `release/<last-previous-tag>` branch from the final commit of the previous line (starting with `release/0.0.0.040949c`).

---

## 1. Active / Immediate (Validation & Conversion)
- [x] **Pick & ship SOTA landing page redesign** — Shipped `ON-AIR STUDIO` (late-night broadcast soundstage + live dual-screen TV/Phone simulator + Warm-Chalk physical admission tickets).
- [ ] **Deploy latest release to Hetzner VPS** — Run `sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh <latest-tag>` so the full Whisoo rebrand, `ON-AIR STUDIO` overhaul, ADHD declutter, and Free Host Pass funnel go live.
- [ ] **Gumroad portal trust & currency polish** *(manual in Gumroad)*:
  - [ ] Ensure all 3 passes (`whisoo-night`, `whisoo-5pack`, `whisoo-party`) are unified in USD (`$5.99`, `$15.99`, `$12.99`).
  - [ ] Change seller/profile name from `zetauser5` → `Whisoo`, turn off the optional tip prompt, and verify receipt email shows `Whisoo`.
- [x] **Ship Free Host Pass (1st Night Free) + Email/Phone Funnel** — Full 1st night free (all 6 games, up to 8 players, 12-hour room, 7-day key validity), strict email-only delivery via Resend, progressive 2-step optional phone/WhatsApp capture, Day-6 expiry reminder + next-day feedback/upgrade follow-up, 1-click unsubscribe, post-session Warm-Chalk upgrade card, and Admin `Leads & Funnel` tab with CSV export.

---

## 2. Analytics & Funnel Tracking
- [ ] **Add cookieless web analytics** — Wire Cloudflare Web Analytics or Umami/Plausible (GDPR-compliant, zero cookie banner required) on `whisoo.com` and `play.whisoo.com`.
- [x] **Add first-party SQLite funnel tracking in `/admin`** — Tracks Visits → Trial Claimed → Phone Captured → Key Redeemed → Session Created → Game Finished → Paid Pass Bought by UTM/referrer source inside the Admin `Leads & Funnel` tab.

---

## 3. Product, Brand & Compliance Polish
- [x] **Complete `ON-AIR STUDIO` Full-App & In-Game Overhaul (`0.0.1.*`)** — Moved completely away from the old lilac/midnight UI across **all** surfaces (guided by `ui-ux-critic` + `docs/DESIGN-PRINCIPLES.md`):
  - [x] Shared design kit (`kit.css`), **Host Dashboard**, **Admin Console**, **Phone Shell**, **TV Shell**, and legal/error pages (`/privacy`, `/terms`, `/404`, `/500`).
  - [x] In-game TV, Phone & Host experiences across all 6 games: *The Virus Game*, *Remove One*, *Hidden Word*, *Rules Race*, *Gem Black Market*, *Time Auction*.
- [ ] **Clean Naming Mode for *The Virus Game*** — Add an optional `"Infiltrators / The Outbreak"` naming preset (defaulting to clean on Party & Team passes) so corporate, family, youth, and church hosts can play comfortably.
- [ ] **Real Social Proof (post-validation)** — Add real host testimonials (with permission), one authentic living-room photo/clip, and an honest hosted-nights counter once real nights run.
- [ ] **Company & registration details** — Add legal entity / KvK details to `/privacy` and `/terms` once recurring sales ramp up.
- [ ] **Defensive brand assets (post-validation)** — Secure `whisoo.app`, `whisoo.nl`, `@whisoo` / `@playwhisoo` handles, and consider Benelux trademark filing (classes 9 & 41).

---

## 4. Major Strategic Initiatives (See `docs/roadmap-briefs.md`)
- [ ] **Meeting Platform Apps for Distributed Teams** — Build seamless meeting integrations (Zoom App, Microsoft Teams App, Google Meet Add-on, and Chrome Extension) so the Whisoo TV stage joins/shares directly inside live team meetings for B2B offsites and remote socials.
- [ ] **Experimental AI Agent / Model Play ("Human + AI Social Playground")** — Design and build the strict server-enforced enum action protocol (so LLM/video agents like ChatGPT, Claude, Gemini, or Nora can join rooms cleanly without cheating or freeform exploits) + optional higher-tier room negotiation chat for collaborative/bluffing games like *The Virus Game* and *Gem Black Market*.
  - *Reminder: Keep zero public claims about AI agent play on the marketing site until it ships (only Hidden Word's AI semantic clues are public today).*
