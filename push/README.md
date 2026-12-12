# Reminder server — setup

A tiny Cloudflare Worker that sends the app's reminders ("✦ Return to your line.")
at the times each phone chose. It keeps only each phone's push address, times,
days and time zone — never anything written in the app. Free tier is plenty.

You do this once. About 10 minutes; it works from a phone browser.

## 1. Create the Worker
1. Go to **dash.cloudflare.com** and sign up (free) or sign in.
2. **Compute (Workers)** → **Workers & Pages** → **Create** → **Create Worker**
   (the "Hello World" starter is fine).
3. Name it `prayer-reminders` → **Deploy**.
4. **Edit code**. Delete everything in the editor, then paste the whole of
   [`worker.js`](worker.js) (on GitHub, open the file → **Raw** → select all → copy).
5. **Deploy**.

## 2. Give it somewhere to keep the list
1. **Storage & Databases** → **KV** → **Create a namespace**, name it `prayer-reminders`.
2. Back in the Worker → **Bindings** → **Add binding** → **KV namespace**.
   - Variable name: `SUBS`
   - Namespace: `prayer-reminders`

## 3. Tell it which site may use it
Worker → **Settings** → **Variables and Secrets** → **Add**:
- Type: **Text** · Name: `APP_ORIGIN` · Value: `https://arti47.github.io`
  (the start of the app's address — no path, no trailing slash).

## 4. Run it every minute
Worker → **Settings** → **Trigger events** (or **Triggers**) → **Add** → **Cron trigger**
→ **Every minute** (`* * * * *`).

## 5. Connect the app
Copy the Worker's address — it looks like `https://prayer-reminders.YOURNAME.workers.dev`
— and send it to Claude (or set it yourself as `REMINDER_SERVER` near the
Reminders code in `index.html`). After the next deploy, open the Home Screen app →
**Settings (gear) → Reminders**, turn it on, allow notifications, pick your times,
and tap **Send one now** to check.

## Notes
- iPhone: web push works only for the app added to the Home Screen (iOS 16.4 or later).
- The Worker makes its own signing keys the first time it runs and stores them in
  the KV namespace; there is nothing secret to paste.
- Turning Reminders off in the app removes the phone from the list. A phone that
  has deleted the app is removed automatically the next time a push fails.
- Changing the app's address later? Update `APP_ORIGIN` to match.
