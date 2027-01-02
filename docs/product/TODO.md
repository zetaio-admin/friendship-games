# Whisoo — Master TODO & Roadmap

> Active product backlog for Whisoo (`whisoo.com` / `play.whisoo.com`). External setup guides live in [guides/](./guides/). See [roadmap-briefs.md](./roadmap-briefs.md) for strategy briefs on Meeting Apps and AI Agent Play, and [DESIGN-PRINCIPLES.md](./DESIGN-PRINCIPLES.md) for TV/Phone/Host design laws.

## Versioning & Release Policy
- **Format:** `0.x.y.<short-hash>` pre-1.0 (`0.0.0.*` = baseline; `0.0.1.*` = ON-AIR STUDIO overhaul; `0.0.2.*` = Meeting Plugins & 8-game suite; `0.0.3.*` = Homepage, `/pricing`, `/games`, dual demo & Trial v2 rebuild).
- **Release Branches:** Cut a permanent `release/<last-previous-tag>` branch whenever jumping a version line.

---

## 1. Immediate Launch & Ops
- [ ] **Deploy `feat/home-onboarding-revamp` to Staging & verify** (`sudo whisoo staging deploy --branch feat/home-onboarding-revamp`), then merge to `main`, tag `0.0.3.<hash>`, and deploy to production (`sudo whisoo deploy 0.0.3.<hash>`).
- [ ] **Gumroad portal setup & 0.0.3 yearly passes:** Complete [guides/GUMROAD-SETUP.md](./guides/GUMROAD-SETUP.md) (seller name `Whisoo`, USD, tipping OFF, create `$29` Host Year & `$299` Annual Team & Venue passes, unpublish legacy `$5.99`/`$15.99`, wire `.env`).
- [ ] **Marketplace sign-off:**
  - [ ] Complete **Google Workspace Marketplace** review (Google Meet Add-on) and **Zoom App Marketplace** review.
  - [ ] Follow `docs/marketplaces/MEETING-APPS-LAUNCH-UPDATES.md` as each store approves.

---

## 2. Brand, Trust & Compliance
- [ ] **Operator entity & postal address:** Add legal entity name, KvK/registration details, governing law, and physical notice address to `/terms`, `/privacy`, and email footers once finalized.
- [ ] **Demo video clip:** Record and host the 30-second living-room clip ([WHISOO-CLIP-SCRIPT.md](../brand/WHISOO-CLIP-SCRIPT.md)) to complement the landing-page interactive demo.
- [ ] **Real social proof (post-validation):** Add real host testimonials (with permission), an authentic living-room photo, and a live hosted-nights counter.
- [ ] **Cookieless external web analytics (optional):** Wire Cloudflare Web Analytics or Plausible/Umami alongside the existing first-party SQLite funnel dashboard if desired.
- [ ] **Defensive brand assets (post-validation):** Secure `whisoo.app`, `whisoo.nl`, `@whisoo` / `@playwhisoo` handles, and commission formal trademark clearance/filing.

---

## 3. Major Strategic Initiatives (See `docs/product/roadmap-briefs.md` & `FUTURE-PLANS.md`)
- [ ] **Parallel Tournament Heats & Saved Event/Lineup Builder** (post-0.0.3 P1).
- [ ] **Microsoft Teams App (`archive/teams-app`)** — Native Meeting Side Panel (`/play` / `/host`) + Meeting Stage (`/tv` via `shareAppContentToStage`), staging first.
- [ ] **Experimental AI Agent / Model Play ("Human + AI Social Playground")** — Server-enforced enum `legalActions` protocol (`dp_agent_<token>` + thin MCP/REST gateway) + optional Tier A/B negotiation and Voice AI pilot.
  - *Keep zero public claims about AI agent play on the marketing site until shipped.*
- [ ] **Additional original strategy games** from `game-briefs/` beyond the current 8-game lineup.
