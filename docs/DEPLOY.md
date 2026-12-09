# Deploying My Pins

My Pins is a static single-page app served by a Cloudflare Worker (the Worker and its D1 and R2 resources are named `pin-ledger`, the app's original name). The build output in `dist/` is the app; the optional online backup is a small API in the same Worker (see below).

## Publish on Cloudflare (free)

Cloudflare now deploys static apps like this one as a Worker with static assets, using its `wrangler` command line tool. `wrangler.jsonc` in the repo tells it to publish the built `dist/` folder, and `wrangler` is a pinned dev dependency.

### Option A: automatic deploys from GitHub (recommended)

1. In the Cloudflare dashboard, go to Workers & Pages, then Create, then import a repository (Workers Builds), and pick the `pin-tracking` repo.
2. Project name: `pin-ledger` (it must match `name` in `wrangler.jsonc`, and it becomes the address `https://pin-ledger.<your-subdomain>.workers.dev`).
3. Production branch: `main`.
4. Build command: `npm run build`.
5. Deploy command: `npx wrangler deploy`.
6. Non-production branch deploy command (the "preview" one): `npx wrangler versions upload`. This builds a preview address for other branches without touching the live app.
7. Save and deploy. Every push to `main` redeploys.

### Option B: deploy from your own machine

```
npx wrangler login      # once, opens a browser
npm run deploy          # builds, then publishes dist/
```

HTTPS is required for the offline app and storage features, and both options give you it automatically.

## What to send your user

> Open this link in **Safari** on your iPhone: `https://pin-ledger.<your-subdomain>.workers.dev`
> Tap the **Share** button, then **Add to Home Screen**, then **Add**.
> Open it from the new icon from then on. It works without internet.

Use Safari, not another browser, and open it from the Home Screen icon afterwards. Their data lives in that installed app, separately from any Safari tab.

### Updating the Home Screen icon and name (version 2.0.0)

iPhone only reads an app's icon and name when it is added to the Home Screen, so an existing Home Screen app keeps the old Pin Ledger icon and name. The app works fine that way. To get the new My Pins icon they have to remove the app and add it again, and **removing a Home Screen app on iPhone deletes that app's stored pins**. So first tap **Backup**, then **Export backup**, and save the file to Files. After adding the app again, open **Backup** and **Load a backup** to put everything back.

Data stays on each device. To move pins between the phone and iPad (or to back up), use **Backup**, then **Export backup**, and **Load a backup** on the other device.

## Online backup server (one-time setup, before version 3.0.3)

Online backup adds a small API to the same Worker: `worker/index.ts` answers `/api/*`, and every other address is still the app's static files. It keeps accounts in a D1 database and the snapshot and photos in a private R2 bucket, both named `pin-ledger`. Each step needs the maintainer, because it creates Cloudflare resources.

1. `npx wrangler login` (once, opens a browser).
2. `npx wrangler d1 create pin-ledger` and note the `database_id` it prints.
3. `npx wrangler r2 bucket create pin-ledger`. In the dashboard (R2, `pin-ledger`, Settings), check that **Public access** is off and the **r2.dev** address is disabled. Every read must go through the Worker with a device token.
4. If the account offers it, add a billing notification (Manage account, Notifications) so a surprise in usage shows up by email.
5. Add to `wrangler.jsonc`, with the real `database_id`:

   ```jsonc
   "main": "worker/index.ts",
   "d1_databases": [{ "binding": "DB", "database_name": "pin-ledger", "database_id": "<DATABASE_ID>", "migrations_dir": "worker/migrations" }],
   "r2_buckets": [{ "binding": "BUCKET", "bucket_name": "pin-ledger" }],
   "vars": {
     "MAX_ACCOUNTS": "4",
     "MAX_SNAPSHOT_BYTES": "5000000",
     "MAX_PHOTO_BYTES": "1048576",
     "MAX_PHOTOS_PER_ACCOUNT": "3000",
     "MAX_WRITES_PER_DAY": "2000",
     "MAX_FAILED_SIGN_INS_PER_HOUR": "10",
     "MAX_ACCOUNT_CREATIONS_PER_IP_PER_DAY": "3",
   },
   ```

   and inside `"assets"`: `"binding": "ASSETS"` and `"run_worker_first": ["/api/*"]`. The caps are `vars`, so they can change without a code change (edit, push).

6. In Workers Builds (Settings, Build), change the deploy command to `npx wrangler d1 migrations apply pin-ledger --remote && npx wrangler deploy`, so each deploy applies new migrations first. The non-production deploy command stays `npx wrangler versions upload`.
7. Try it locally before pushing: `npx wrangler d1 migrations apply pin-ledger --local`, `npm run build`, `npx wrangler dev`, then `curl -X POST localhost:8787/api/accounts -H 'Content-Type: application/json' -d '{}'` returns a code and a token.
8. Push. When the deploy finishes, `curl https://pin-ledger.<your-subdomain>.workers.dev/api/nope` returns `{"error":"Not found."}` with status 404, and the app still loads. Then, with a device token from step 7's kind of call (made against the live address), `curl -sI -H 'Accept-Encoding: gzip, br' -H 'Authorization: Bearer <token>' https://pin-ledger.<your-subdomain>.workers.dev/api/snapshot` shows the ETag. The app copes with `W/"v1"` (Cloudflare marks it weak when it compresses), but anything other than `"vN"` or `W/"vN"` means syncing will keep failing.

   That check leaves a real account on the live Worker, and the Worker allows only `MAX_ACCOUNTS` of them (4 in step 5's config), so remove it. Find its id with `npx wrangler d1 execute pin-ledger --remote --command "SELECT id, snapshot_key, created_at FROM accounts"`, then, with `<accountId>` as the id (a UUID) of the newest row, run these in order:

   ```
   npx wrangler d1 execute pin-ledger --remote --command "DELETE FROM devices WHERE account_id = '<accountId>'"
   npx wrangler d1 execute pin-ledger --remote --command "DELETE FROM photos WHERE account_id = '<accountId>'"
   npx wrangler d1 execute pin-ledger --remote --command "DELETE FROM accounts WHERE id = '<accountId>'"
   ```

   If you uploaded a snapshot or photos under it, also delete its objects from the R2 bucket: the snapshot's full key is the `snapshot_key` value from that SELECT (empty means none), and photos are at `accounts/<accountId>/photos/<hash>`. Use `npx wrangler r2 object delete pin-ledger/<key> --remote` for each, or delete the `accounts/<accountId>/` folder in the dashboard. A check that only makes the account and reads the ETag stores no objects.

### A new code for an account

If a user's code is lost or someone else has seen it: find the account's id (`npx wrangler d1 execute pin-ledger --remote --command "SELECT id, created_at FROM accounts"`), then run `npm run admin:new-code -- <accountId>`. It changes nothing itself: it prints a new code and the `wrangler d1 execute` command that swaps the stored code hash (and an optional one that signs every device out). Run the command, then give the user the new code. Only the SHA-256 of a code is ever stored, so an old code can't be looked up, only replaced.

## Real-device checklist

Run these on an actual iPhone and iPad. Record the date, device and iOS version, and the result next to each item.

- [ ] Add to Home Screen works, the icon looks right, and the app opens full screen without Safari's address bar.
- [ ] Add a pin using the camera for its photo. It saves, and the photo shows in the list and form.
- [ ] Add a photo from the photo library (iPhone photos are often HEIC). It saves with a thumbnail, and if it can't be read the app says so and the pin still saves.
- [ ] Add one pin priced in USD and one in CAD. The CAD | USD switch converts rows and totals, and the original amount shows in small text.
- [ ] Rate screen: editing the rate changes converted amounts. Refresh updates it when online and fails gracefully (the saved rate stays) in airplane mode.
- [ ] Airplane mode, force-quit, reopen from the icon: the app and all data load.
- [ ] Backup: **Export backup** hands the file to Files, the share sheet or a download. (Risk noted during the build: the download uses a blob link, which iOS may treat differently inside an installed app. If it fails, switch it to the Web Share API with the file.)
- [ ] On the other device, **Load a backup** shows the preview, Apply adds the pins, and totals match the first device. Loading the same file again shows 0 added.
- [ ] Open `pins.csv` from the export in Numbers or Excel: all columns are readable, characters are separated by `;`, and amounts show their currency.
- [ ] Dark mode (Settings, Display) looks right.
- [ ] Version 2.0.0: the Collection and Wishlist tabs sit above the home indicator and don't hide the **+ Add pin** button; each shows only its own pins.
- [ ] Version 2.0.0: a pin with a series opens the form with More details already open; a new pin has it closed. Set size saves and shows again on edit.
- [ ] Version 2.0.0: after removing and re-adding the app (with a backup first), the new My Pins icon and name appear and the backup restores every pin and photo.
- [ ] Version 2.1.0: on a pin with a name, the PinPics, Pin Trading Database and eBay sold prices links each open the right search in a new tab from the installed app, and eBay shows only sold listings (check on ebay.ca).
- [ ] Version 2.1.0: Sets tab shows progress, and the "Fill in from your other ... pins" button appears after typing a series the user has used.
- [ ] Version 2.2.0: the List / Grid switch changes the layout and is remembered after closing the app; Wishlist cards show photos; **Got it!** opens the sheet above the keyboard and moves the pin to Collection.
- [ ] Version 2.3.0: adding a pin with the name of one they already have shows "You already have this one" (or the wishlist note with **Mark as got it**) and still lets them save; editing a pin and the Duplicate button show no note.
- [ ] Version 2.4.0: Delete asks "Delete “name”?"; after deleting, the Undo button shows for about 10 seconds above the tab bar and brings the pin back with its photo; after that it is gone.
- [ ] Version 2.5.0: the Stats tab shows counts, spent and worth that match the Collection totals, and the CAD/USD switch there converts the figures.
- [ ] Version 2.6.0: open a pin, tap Share, and the iPhone share sheet offers the picture (Save Image, Messages). Check the picture has the photo, name and set progress but no price. On the Trade tab, Copy as text pastes into Messages, and Share as image works with more than 12 pins (one picture per 12).
- [ ] Version 2.6.1: with more than 12 pins For trade, Share as image offers all the pictures in a single share sheet. Delete a pin from the Trade tab and the Undo message appears.
- [ ] Version 3.0.0: on a real iPhone with at least one pin and no backup made, the safety notice shows once. "Back up now" opens Backup, "Got it" closes it, and it never comes back after either. The Backup screen has the "Where your pins live" box.
- [ ] Version 3.0.1: after updating, every pin and photo is still there (count them before updating), Undo still works, and loading a backup still adds pins.
- [ ] Version 3.0.2: delete a pin, wait past the Undo, close and reopen the app, then Backup, Recently deleted shows it with days left. Put back returns it to its tab with its photo and the "Put back" message.
- [ ] Version 3.0.3: on the iPhone, Backup, **Turn on online backup**, and save the code to Passwords (Safari should offer to keep it as "My Pins (first word of the code)"). Enter the code on the iPad with **I already have a code** and see every pin and photo.
- [ ] Version 3.0.3: edit a pin on one device, open the other, and see the change. Delete a pin on one and find it under Recently deleted on the other.
- [ ] Version 3.0.3: delete the app on the iPad, add it back, tap **I already have a code**: Keychain should offer the saved code, and every pin and photo returns.
- [ ] Version 3.0.3: in airplane mode add a pin; the list says "Not backed up yet" and Backup shows the same. Turn the connection back on and it says "Backed up just now" without opening Backup.
- [ ] Version 3.0.3: **Turn off on this device** asks first, keeps every pin, and the other device keeps working. **Show my code** and **Copy** work.
- [ ] Version 3.0.4 (server): before this deploy, check the Workers Builds deploy command applies migrations (step 6), since the Worker now reads the `snapshot_key` column from `0002_snapshot_key.sql`. After it, `npx wrangler d1 migrations list pin-ledger --remote` shows nothing left to apply.
- [ ] Version 3.0.4: on a device with online backup off, **Turn on online backup** asks "Used online backup before…?" first; **Use my code** opens the code field and makes no new backup.
- [ ] Version 3.0.4: on the iPad, turn online backup off, delete the app, add it back and enter the code; switch to another app (or turn on airplane mode) while photos are coming in, then come back: the photos that had arrived are still there, and the rest arrive.

### Results

_Not run yet._

## Releasing a change

1. Add an entry at the top of `src/changelog.ts` in plain language (it's what users read on the What's new page).
2. Set the same version in `package.json`. A test fails if they differ, so a release can't skip the changelog.
3. `npm run verify`, commit, push to `main`. Cloudflare deploys it; users see "Updated to version X" the next time they open the app (it can take a second open for the new version to load).

Use a patch bump (1.1.1) for fixes, a minor bump (1.2.0) for new things users will notice.
