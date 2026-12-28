# Whisoo — Master TODO & Roadmap

> Living backlog for Whisoo (`whisoo.com` / `play.whisoo.com`). Add new items anytime; see [roadmap-briefs.md](./roadmap-briefs.md) for deep strategy briefs on Meeting Apps and AI Agent Play, and [DESIGN-PRINCIPLES.md](./DESIGN-PRINCIPLES.md) for the non-negotiable TV/Phone/Host experience laws.

## Versioning & Release Policy
- **Format:** `0.x.y.<short-hash>` pre-1.0 (`0.0.0.*` = pre-ON-AIR-STUDIO baseline; `0.0.1.*` = ON-AIR STUDIO overhaul series).
- **Release Branches:** Whenever we jump a version line (e.g. `0.0.0` → `0.0.1`, or future `0.0.1` → `0.1.0`), cut and push a permanent `release/<last-previous-tag>` branch from the final commit of the previous line (starting with `release/0.0.0.040949c`).

---

## 1. Active / Immediate (Validation & Conversion)
- [x] **Pick & ship SOTA landing page redesign** — Shipped `ON-AIR STUDIO` (late-night broadcast soundstage + live dual-screen TV/Phone simulator + Warm-Chalk physical admission tickets).
- [ ] **Deploy latest release to Hetzner VPS** — Run `sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh <latest-tag>` so the full Whisoo rebrand (`/host`, `/play`, `/tv`), unified `€` pricing, and `whisoo-v41` service worker go live.
- [ ] **Gumroad portal trust & currency polish** *(manual in Gumroad)*:
  - [ ] Switch `whisoo-night` from `$5.99` → `€5.99` so all 3 passes are unified in `€` (`€5.99`, `€15.99`, `€12.99`).
  - [ ] Change seller/profile name from `zetauser5` → `Whisoo`, turn off the optional tip prompt, and verify receipt email shows `Whisoo`.
- [ ] **Decide on Free 30-Minute Trial Host Pass** — Build a real rate-limited 30-minute free trial session generator (for host recruitment/validation) if we want a "Try free for 30 minutes" hero CTA beside Buy.

---

## 2. Analytics & Funnel Tracking
- [ ] **Add cookieless web analytics** — Wire Cloudflare Web Analytics or Umami/Plausible (GDPR-compliant, zero cookie banner required) on `whisoo.com` and `play.whisoo.com`.
- [ ] **Add first-party SQLite funnel tracking in `/admin`** — Track high-signal events without third-party trackers: hero simulator interactions, live demo opens, Buy Pass clicks per tier (`night`, `bundle`, `party`), host sessions created, and games completed.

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
