# My Pins

A local-first web app for keeping track of a pin collection: what you own, what you want, what you paid and what it might be worth. You install it from Safari onto an iPhone or iPad Home Screen and it works offline.

I built it for one real, non-technical user who needed a personal ledger that pin-lookup apps lack: what they paid, what it could sell for and where it came from. The design rule was no accounts, no logins and no hoops: if using it takes effort, it won't get used. Your data stays on your own device. An optional online backup exists, and it uses a generated recovery code instead of a username and password.

> Not affiliated with, endorsed by or sponsored by The Walt Disney Company. It is a personal tool for a hobby collection.

Live at <https://pins.urheim.net>. The page holds no data of its own: everything you enter is stored in your browser.

## What it does

- **Collection and Wishlist tabs**, as a list or a grid, each pin with a photo, price paid, estimated value, where it was acquired, edition, series and set size.
- **Money in USD or CAD.** Every amount keeps its own currency, and totals can be viewed in either with an editable rate.
- **Sets**: progress through each set and what is left to find, with a "fill in from your other pins" shortcut.
- **Stats**: spent versus worth, favourites and pins per year.
- **Trade tab and sharing**: copy your "for trade" pins as text, or share a pin or a list as pictures (prices, source and notes are never in the pictures).
- **Duplicate check** while adding, **named delete with Undo**, and a **Recently deleted** list that keeps pins for 30 days.
- **Backup**: export and import everything, photos included, as a file. Optional online backup keeps your phone and iPad in step.
- **Look-up links** to PinPics, Pin Trading Database and eBay sold prices.
- Installable (PWA), works offline, dark mode.

## How it is built

- TypeScript, React 19 and Vite. Data lives in IndexedDB; photos are stored as bytes.
- Served as static assets by a **Cloudflare Worker**. The same Worker answers `/api/*` for the optional online backup, using **D1** (accounts, devices, photo index, rate-limit counters, versioned migrations in `worker/migrations`) and a private **R2** bucket (snapshots and photos).
- **Sign-in without accounts:** the app generates a 12-word recovery code (128 random bits). Only its SHA-256 hash is stored, and every device gets its own random token, also stored only as a hash.
- **Safe concurrent writes:** a snapshot write needs an `If-Match` ETag, so two devices cannot overwrite each other. Account size and daily write caps are enforced atomically in SQL, and sign-in and sign-up are rate limited.
- **Sync:** the client merges snapshots with a deletion-tombstone rule (deleted pins are kept for 30 days), uploads only the photos the server lacks, and will not overwrite a backup it cannot read.
- The online backup is built for a handful of people (the default cap is 4 accounts), not for scale.
- 540 Vitest tests, ESLint with functional rules at zero warnings, Prettier. Built with [Claude Code](https://claude.com/claude-code).

## Development

```
npm install
npm run dev          # the app, with hot reload
npm run verify       # typecheck, lint, format check and tests
npm run build        # production build into dist/
```

To run the online backup API locally, apply the migrations and start Wrangler:

```
npx wrangler d1 migrations apply pin-ledger --local
npm run build
npx wrangler dev
```

`docs/DEPLOY.md` covers deploying to your own Cloudflare account, the one-time D1 and R2 setup, issuing a new recovery code, and a real-device checklist.

## Privacy

The app has no analytics and no accounts. Pins and photos are stored in your browser unless you turn on online backup, in which case a snapshot and your photos are stored in a private R2 bucket under your recovery code. Fonts are bundled with the app. The only request to a third party is the exchange-rate refresh on the Rate screen (`api.frankfurter.dev`, USD to CAD), which you trigger yourself and which sends no pin data. The look-up links open PinPics, Pin Trading Database and eBay only when you tap them.

## License

Apache License 2.0. See [LICENSE](LICENSE).
