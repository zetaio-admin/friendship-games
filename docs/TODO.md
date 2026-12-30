# Whisoo — Master TODO & Roadmap

> Active backlog for Whisoo (`whisoo.com` / `play.whisoo.com`). See [roadmap-briefs.md](./roadmap-briefs.md) for strategy briefs on Meeting Apps and AI Agent Play, and [DESIGN-PRINCIPLES.md](./DESIGN-PRINCIPLES.md) for TV/Phone/Host design laws.

## Versioning & Release Policy
- **Format:** `0.x.y.<short-hash>` pre-1.0 (`0.0.0.*` = baseline; `0.0.1.*` = ON-AIR STUDIO overhaul; `0.0.2.*` = Meeting Plugins & 8-game suite).
- **Release Branches:** Cut a permanent `release/<last-previous-tag>` branch whenever jumping a version line.

---

## 1. Immediate Launch & Ops
- [ ] **Deploy latest release to Staging & Production** (`sudo whisoo staging deploy <tag>` → verify → `sudo whisoo deploy <tag>`).
- [ ] **Gumroad portal trust & currency polish** *(manual in Gumroad)*:
  - [ ] Verify all 5 passes (`$5.99`, `$15.99`, `$19.99`, `$69`, `$99`) are unified in USD with active Ping webhooks.
  - [ ] Change seller/profile name from `zetauser5` → `Whisoo`, turn off the optional tip prompt, and verify receipts show `Whisoo`.
- [ ] **Marketplace sign-off:**
  - [ ] Complete **Google Workspace Marketplace** review (Google Meet Add-on) and **Zoom App Marketplace** review.
  - [ ] Remove *"Coming soon"* remote-play badges on `marketing.html` once Meet & Zoom go live.

---

## 2. Brand, Trust & Compliance
- [ ] **Operator entity & postal address:** Add legal entity name, KvK/registration details, governing law, and physical notice address to `/terms`, `/privacy`, and email footers once finalized.
- [ ] **Demo video clip:** Record and host the 30-second living-room clip ([WHISOO-CLIP-SCRIPT.md](./WHISOO-CLIP-SCRIPT.md)) to complement the landing-page interactive simulator.
- [ ] **Real social proof (post-validation):** Add real host testimonials (with permission), an authentic living-room photo, and a live hosted-nights counter.
- [ ] **Cookieless external web analytics (optional):** Wire Cloudflare Web Analytics or Plausible/Umami alongside the existing first-party SQLite funnel dashboard if desired.
- [ ] **Defensive brand assets (post-validation):** Secure `whisoo.app`, `whisoo.nl`, `@whisoo` / `@playwhisoo` handles, and commission formal trademark clearance/filing.

---

## 3. Major Strategic Initiatives (See `docs/roadmap-briefs.md`)
- [ ] **Slack `/whisoo` workspace launcher** — Staging integration in progress (`deploy/slack/manifest.staging.json`), then submit to Slack App Directory.
- [ ] **Microsoft Teams App** — Side Panel (`/play`) + `shareAppContentToStage` (`/tv`) once enterprise demand warrants.
- [ ] **Experimental AI Agent / Model Play ("Human + AI Social Playground")** — Server-enforced enum `legalActions` protocol (`dp_agent_<token>` + thin MCP/REST gateway) + optional Tier A/B negotiation and Voice AI pilot.
  - *Keep zero public claims about AI agent play on the marketing site until shipped.*
- [ ] **Additional original strategy games** beyond the current 8-game lineup.
