# Whisoo — 20-Second Living-Room Hero Clip Script (Option A)

> **Purpose:** When you have 4–6 friends in a living room and one smartphone on a tripod (or propped on a stack of books), this 20-second silent-autoplay-ready clip replaces (or pairs with) the 3-panel storyboard right below the Hero.
>
> **Format:** 16:9 landscape (for Desktop & Mobile inline embed), **muted autoplay loop** with bold burnt-in captions (`Bricolage Grotesque` / `Newsreader` italic), optional audio toggle. Target file size: `< 2.5 MB` MP4 (`H.264`, 720p, 24fps) + `WebM` fallback + crisp `.webp` poster frame — hostable directly on **Cloudflare R2** (already configured in this repo, zero extra SaaS cost!).

---

## Pre-Shoot Setup (5 Minutes, Zero Gear)
- **Room:** Living room at evening / warm lamp light (matches Whisoo's `ON-AIR STUDIO` palette — avoid harsh overhead white bulbs).
- **TV:** Whisoo running **Remove One** (Round 3 or 4) OR **Russian Roulette** in full-screen dark mode on the living-room TV.
- **Cast:** 4–6 friends on a couch + chairs facing the TV, each holding their own phone.
- **Camera:** One phone shooting 1080p/30fps horizontally, positioned slightly over the shoulder of 2 players so the TV is visible in the background and phones/faces are clear in the foreground.

---

## Shot-by-Shot Script (20 Seconds Total)

| Time | Shot & Camera Angle | Action on Screen | Burnt-In Caption (Works Muted) |
| :--- | :--- | :--- | :--- |
| **0:00 – 0:03** | **Wide living room shot** (over-the-shoulder toward TV showing QR lobby) | 3–4 friends point phone cameras at the TV QR code; names pop onto the TV lobby live. | **Put Whisoo on your TV. Friends scan in free.** |
| **0:03 – 0:08** | **Tight two-shot** (two friends leaning in on couch, phones tilted away from each other) | Player A smirks while holding phone low; Player B squints suspiciously at Player A's face, whispering across the cushion. | **“Wait… why are you smiling?”** |
| **0:08 – 0:11** | **Over-the-shoulder close-up of ONE phone** (shallow focus, TV glowing behind) | Player's thumb taps **`Keep [ 1 ]`** (in *Remove One*) or **`Peek Chamber → Pass Gun`** (in *Russian Roulette*). Phone flashes crimson/brass. | **Secret moves on your phone.** |
| **0:11 – 0:16** | **Whip-pan / cut to the TV reveal + immediate reaction shot** | TV flips the cards / fires the live chamber. One friend leaps off the couch pointing; two friends burst out laughing. | **Big reveals on the TV.** |
| **0:16 – 0:20** | **Medium shot of TV Victory Podium** (friends cheering in foreground) | Confetti drops on the TV, champion's secret Winning Phrase flashes big on screen: *“Stop trusting me just because I poured your drink.”* | **7 mind-games. One scoreboard all night.** |

---

## Export & Free Hosting Checklist (When Ready)
1. **Trim & burn captions** in CapCut / DaVinci Resolve (free) using `Bricolage Grotesque Bold` (white on subtle `#0C0B0A` pill) and `Newsreader Italic` for spoken table quotes.
2. **Compress to `< 2.5 MB`** with `ffmpeg`:
   ```bash
   ffmpeg -i whisoo-raw.mp4 -vf "scale=1280:-2" -c:v libx264 -crf 27 -preset slow -an -movflags +faststart whisoo-hero-20s.mp4
   ffmpeg -i whisoo-raw.mp4 -ss 00:00:12 -vframes 1 -vf "scale=1280:-2" whisoo-hero-poster.webp
   ```
3. **Host free on Cloudflare R2** (public custom domain like `media.whisoo.com`, zero egress fees!) and swap it into `#story` on `public/marketing.html` as:
   ```html
   <video autoplay muted loop playsinline preload="metadata" poster="https://media.whisoo.com/whisoo-hero-poster.webp">
     <source src="https://media.whisoo.com/whisoo-hero-20s.mp4" type="video/mp4" />
   </video>
   ```
   *(Keep the 3-panel SVG storyboard as the instant fallback for `prefers-reduced-motion: reduce` and slow connections!)*
