# Reminder server — setup

A tiny Cloudflare Worker that sends the app's reminders ("✦ Return to your line.")
at the times each phone chose. It keeps only each phone's push address, times,
days and time zone — never anything written in the app. Free tier is plenty.

## Set it up from your phone (no code to edit)

1. Tap this link:

   **[Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/arti47/prayer-card/tree/main/push)**

2. Sign in to Cloudflare (or make a free account), and connect GitHub when it asks —
   Cloudflare makes its own copy of this small folder in your GitHub account.
3. Leave every setting as it is and tap **Create and deploy** (or **Deploy**).
   It creates the storage (`SUBS`), the every-minute timer and the
   `APP_ORIGIN` setting by itself, from [`wrangler.jsonc`](wrangler.jsonc).
4. When it finishes, it shows the Worker's address, like
   `https://prayer-card.YOURNAME.workers.dev`. **Copy it and send it to Claude**
   (or set it yourself as `REMINDER_SERVER` near the Reminders code in `index.html`).

After the next app update: open the Home Screen app → **Settings (gear) → Reminders**,
turn it on, allow notifications, choose your times, and tap **Send one now**.

## If the address shows a blank page
Cloudflare built the whole app instead of this folder. In Cloudflare: **Workers & Pages →
prayer-card → Settings → Build** → **Root directory** → type `push` → **Save** → then
**Deployments → Retry build** (or **Redeploy**). Opening `…workers.dev/key` in Safari should
then show `{"error":"origin"}` — that's the right answer; the app is the only site allowed in.

## Notes
- iPhone: web push works only for the app added to the Home Screen (iOS 16.4 or later).
- The Worker makes its own signing keys the first time it runs and stores them in
  its storage; there is nothing secret to paste anywhere.
- Turning Reminders off in the app removes the phone from the list. A phone that
  has deleted the app is removed automatically the next time a push fails.
- If the app ever moves to a different address, change `APP_ORIGIN` in
  `wrangler.jsonc` in your copy on GitHub (Cloudflare redeploys by itself), or in the
  Worker's **Settings → Variables**.

## If the button doesn't work (manual way, best on a computer)
1. **Workers & Pages → Create → Create Worker**, name it `prayer-reminders`, **Deploy**.
2. **Edit code**, replace everything with [`worker.js`](worker.js), **Deploy**.
3. **Storage & Databases → KV → Create a namespace**; in the Worker → **Bindings →
   Add binding → KV namespace**, variable name `SUBS`.
4. Worker → **Settings → Variables and Secrets → Add**: Text, `APP_ORIGIN` =
   `https://arti47.github.io`.
5. Worker → **Settings → Trigger events → Add → Cron trigger → Every minute**.
