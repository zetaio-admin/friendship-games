# Whisoo — Gumroad Portal Setup Guide (0.0.3 Passes)

> Complete click-by-click guide for configuring Whisoo's Gumroad storefront, keeping existing passes live, unpublishing legacy passes safely, creating the new **Host Year Pass ($29)** and **Annual Team & Venue Pass ($299)**, and wiring the raw environment keys on Hetzner.

---

## 1. Account-Wide Trust, Currency & Webhook Check

1. Open **Gumroad → Settings → Profile**:
   - Set display/seller name from `zetauser5` → **`Whisoo`**.
   - Upload `public/icons/icon-512.png` as the profile avatar.
   - Confirm receipts display **`Whisoo`**.
2. Open **Gumroad → Settings → Payments**:
   - Confirm account currency is **USD ($)**.
   - Confirm **Tipping / Pay-what-you-want** is turned **OFF** on every product.
3. Open **Gumroad → Settings → Advanced → Ping**:
   - Confirm the account-wide Ping URL is active:
     ```text
     https://play.whisoo.com/api/billing/webhook?gumroad_secret=YOUR_GUMROAD_WEBHOOK_SECRET
     ```
   - *(Gumroad fires this account-wide Ping automatically for every newly published product — no per-product webhook setup is needed.)*

---

## 2. Existing Active Passes (Keep Live in USD)

Verify these 3 existing passes stay published as **Digital products** in **USD** (one-time, tipping OFF):
- **Big Party Pass (`$19.99` USD)** — permalink `whisoo-party`
- **Team & Offsite Pass (`$69` USD)** — permalink `whisoo-team`
- **Venue & Campus Season Pass (`$99` USD)** — permalink `whisoo-venue`

---

## 3. Legacy Passes (Unpublish / Unlist — Do NOT Delete)

- Open **Game Night Pass (`$5.99`, `whisoo-night`)** and **5-Night Bundle (`$15.99`, `whisoo-5pack`)**.
- Click **Unpublish** (or hide from your Gumroad profile) so new visitors don't see them on your storefront.
- **Do NOT delete them** so past customer receipts, Gumroad VAT records, and 14-day refunds remain intact. Keep existing `GUMROAD_PERMALINK_NIGHT` and `GUMROAD_PERMALINK_BUNDLE` entries in your production `.env` so legacy webhooks remain compatible.

---

## 4. Create New Product #1 — Host Year Pass (`$29` USD)

1. Go to **Products → New product**.
2. Select Type: **Digital product** *(NOT Membership — strictly one-time payment, never auto-renews)*.
3. **Name:**
   ```text
   Whisoo Host Year Pass (12 Players · 365 Days)
   ```
4. **Price:** `$29` **USD** *(one-time; keep "Allow customers to pay what they want" / tipping **OFF**)*.
5. **Custom URL / Permalink:** `whisoo-year`
6. **Summary:**
   ```text
   One reusable Whisoo host key for 365 days of unlimited living-room game nights (up to 12 players). One-time payment, never auto-renews.
   ```
7. **Description:**
   ```text
   Turn any TV into a live bluffing & strategy game show all year long.

   What's included:
   • 1 reusable personal Whisoo Host Key valid for 365 days
   • Unlimited game nights for up to 12 players per room (12-hour rooms, 1 active room at a time)
   • Every live Whisoo game included — plus all new games released during your year
   • Friends always join free on Safari or Chrome via QR code (zero app downloads, zero guest accounts)
   • Sign in anytime on play.whisoo.com/host using your email + 6-digit code (no password needed)
   • One-time payment — zero subscriptions, never auto-renews

   How delivery works:
   Within seconds of checkout, Whisoo automatically emails your 1-click Host Link and reusable Host Key to your checkout email address. You can also sign in with a 6-digit email code at https://play.whisoo.com/host anytime.

   Refunds & support: Unused keys are refundable within 14 days. Email hello@whisoo.com with your receipt anytime.
   ```
8. **Cover & Thumbnail:**
   - Cover image (`1200×630`): upload `public/icons/og-image.png`
   - Thumbnail (`512×512`): upload `public/icons/icon-512.png`
9. **Content tab (post-purchase screen & receipt message):**
   - Set Call to Action button to `Get Pass` (or `Buy this`).
   - Keep Gumroad's built-in "Generate a unique license key per sale" **OFF** *(Whisoo mints and emails its own cryptographically verified reusable key automatically via the Ping webhook)*.
   - Paste this confirmation text in the Content editor:
     ```text
     Your Whisoo Host Year Pass is on the way!

     1. Check your email inbox for your 1-click Host Link & reusable Host Key from Whisoo (arrives in ~15 seconds).
     2. Or go straight to https://play.whisoo.com/host, tap "Sign in with email code", and enter this same email address to launch your room immediately.

     Need help? Email hello@whisoo.com.
     ```
10. Click **Publish and continue**, then copy the live checkout URL (e.g. `https://whisoo.gumroad.com/l/whisoo-year`) and product ID.

---

## 5. Create New Product #2 — Annual Team & Venue Pass (`$299` USD)

1. Go to **Products → New product**.
2. Select Type: **Digital product** *(NOT Membership — strictly one-time commercial pass, never auto-renews)*.
3. **Name:**
   ```text
   Whisoo Annual Team & Venue Pass (40 Players · 365 Days)
   ```
4. **Price:** `$299` **USD** *(one-time; tipping **OFF**; confirm Gumroad PDF VAT/tax invoice generation is enabled)*.
5. **Custom URL / Permalink:** `whisoo-annual`
6. **Summary:**
   ```text
   One reusable commercial Whisoo key for a full year of 40-player company socials, offsites, campus events, and venue nights. One-time payment, never auto-renews.
   ```
7. **Description:**
   ```text
   A full year of zero-setup, 40-player live TV + phone bluffing and strategy events for your company, campus, or venue.

   What's included:
   • 1 reusable commercial Whisoo Host Key valid for 365 days
   • Unlimited 40-player events (24-hour room windows, 1 active room at a time)
   • Automatic Tournament Batches for 15–40 guests (Qualifiers → Grand Final on one big screen)
   • Commercial license for one company, campus organization, or physical venue
   • Instant Gumroad PDF tax receipt / invoice for expense reimbursement
   • 60-minute Host Run-of-Show guide + printable QR table cards
   • Every live Whisoo game included — plus all new games released during your year
   • Sign in anytime on play.whisoo.com/host using your email + 6-digit code
   • One-time payment — zero subscriptions, never auto-renews

   How delivery works:
   Within seconds of checkout, Whisoo automatically emails your 1-click Host Link, reusable commercial key, and Run-of-Show kit to your checkout email. You can also access your pass anytime via email-code sign-in at https://play.whisoo.com/host.

   Refunds & procurement: Unused keys are refundable within 14 days. For billing questions or team onboarding, email hello@whisoo.com.
   ```
8. **Cover & Thumbnail:**
   - Cover image (`1200×630`): upload `public/icons/og-image.png`
   - Thumbnail (`512×512`): upload `public/icons/icon-512.png`
9. **Content tab (post-purchase screen & receipt message):**
   - Keep Gumroad's built-in license key generator **OFF**.
   - Paste this confirmation text in the Content editor:
     ```text
     Your Whisoo Annual Team & Venue Pass is active!

     1. Check your email inbox for your 1-click Host Link, reusable commercial key, and 60-minute Host Run-of-Show guide from Whisoo (arrives in ~15 seconds).
     2. Or open https://play.whisoo.com/host, tap "Sign in with email code", and enter your checkout email to launch an event immediately.
     3. Download your PDF tax receipt directly from your Gumroad confirmation email.

     Need help with a large event? Email hello@whisoo.com.
     ```
10. Click **Publish and continue**, then copy the live checkout URL (e.g. `https://whisoo.gumroad.com/l/whisoo-annual`) and product ID.

---

## 6. Production Environment Keys (`sudo whisoo env`)

SSH into Hetzner, run `sudo whisoo env`, and add these raw keys (known values are prefilled; fill in each line ending with `=` using the values from Gumroad):

```text
CHECKOUT_URL_YEAR=
GUMROAD_PERMALINK_YEAR=whisoo-year
GUMROAD_PRODUCT_YEAR=
CHECKOUT_URL_ORG_YEAR=
GUMROAD_PERMALINK_ORG_YEAR=whisoo-annual
GUMROAD_PRODUCT_ORG_YEAR=
```

*(Tip: append `?plan=year` to `CHECKOUT_URL_YEAR` and `?plan=org_year` to `CHECKOUT_URL_ORG_YEAR`, e.g. `https://whisoo.gumroad.com/l/whisoo-year?plan=year`. Leave your existing `CHECKOUT_URL_PARTY`, `CHECKOUT_URL_TEAM`, `CHECKOUT_URL_VENUE`, `GUMROAD_WEBHOOK_SECRET`, `GUMROAD_SELLER_ID`, and legacy `GUMROAD_PERMALINK_NIGHT` / `GUMROAD_PERMALINK_BUNDLE` keys untouched.)*

---

## 7. Post-Setup Verification

1. Restart production cleanly:
   ```bash
   sudo whisoo restart
   ```
2. Verify all active plans expose live checkout URLs:
   ```bash
   curl -s https://whisoo.com/api/billing/plans
   ```
   Confirm `year`, `party`, `team`, `venue`, and `org_year` each have a populated `checkoutUrl`.
3. Run a **100%-off personal coupon test order** (or Gumroad **Settings → Advanced → Send test ping**) on `whisoo-year` and verify:
   - Resend delivers the branded Host Year Pass email with the reusable key.
   - `https://play.whisoo.com/host` → **Sign in with email code** lists the newly minted Host Year Pass (`maxPlayers: 12`, `reusable: true`).
