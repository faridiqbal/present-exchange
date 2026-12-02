# 🎁 Secret Gift Exchange

A small web app for an office gift exchange. It draws names so that:

- everyone gives exactly one present and receives exactly one,
- nobody draws themselves,
- everyone forms **one big loop** (A → B → C → … → A), so there are no closed pairs like A ↔ B,
- **exclusion rules** are respected (for example, "Ana and Budi can't draw each other").

Each giver gets an email naming the person they give a present to. Receivers never learn who their giver is.

It's plain HTML and JavaScript, with no build step. All data stays in your browser (`localStorage`).

## Using it

1. Open `index.html` in a browser, or host the folder anywhere (for example, GitHub Pages).
2. **People:** add names and emails one at a time, paste a list, or import a CSV (`Name, email` per line).
3. **Rules:** optionally add pairs who shouldn't draw each other.
4. **Email setup:** connect Google Apps Script (see below). Only Live mode needs this.
5. **Draw & send**
   - **🧪 Trial mode:** draws names and shows a preview of every email. Nothing is sent, and you can redraw freely.
   - **📨 Live mode:** sends the real emails, one by one, with a status for each person. Failed sends can be retried without redrawing.
   - **Admin list:** hidden behind **Reveal full list**, and hidden again when you leave the tab. Export it to CSV as a backup.

Once any real email has gone out, the draw is **locked** so it can't be changed by accident. **Start over** unlocks it.

## Google Apps Script setup (about 5 minutes)

Emails are sent from your own Gmail or Google Workspace account through a small script you own.

1. Go to <https://script.google.com> and create a **New project**.
2. Replace the code with the contents of [`apps-script.gs`](apps-script.gs), then save.
3. **Project Settings** (gear icon) → **Script properties** → add `TOKEN` with a long random value. The app's Email setup tab has a **Generate a token** button.
4. In the editor, select the `authorize` function and click **Run**. Allow Gmail access when Google asks.
5. **Deploy → New deployment** → type **Web app**. Set *Execute as: Me* and *Who has access: Anyone*, then click **Deploy**.
6. In the app, paste the **Web app URL** and the token, then click **Test connection** and **Send a sample email to me**.

Notes:

- Gmail sends up to about **100 emails a day** on a personal account and about 1,500 on Workspace. Test connection shows how many you have left.
- The script only sends a fixed "you're giving a present to X" email and requires the token, so it can't be used as an open mail relay.
- If you change the script later, use **Deploy → Manage deployments → Edit → New version** to keep the same URL.

## Tests

```bash
node --test tests/draw.test.js
```

These check the draw thousands of times (no self-matches, everyone receives once, one single loop, rules respected, receivers spread fairly) and check impossible rule sets.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page layout |
| `app.js` | UI: participants, rules, settings, draw, sending, admin list |
| `draw.js` | Draw algorithm and email wording (shared with tests) |
| `styles.css` | Styles (keyboard focus rings, reduced-motion support) |
| `apps-script.gs` | Google Apps Script email relay |
| `tests/draw.test.js` | Draw algorithm tests |
