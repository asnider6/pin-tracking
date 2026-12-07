# Deploying Pin Ledger

Pin Ledger is a static site. The build output in `dist/` is everything; there is no server.

## Publish on Cloudflare Pages (free)

1. In the Cloudflare dashboard, go to Workers & Pages, then Create, then Pages, then Connect to Git, and pick the `pin-tracking` repo.
2. Build command: `npm run build`. Build output directory: `dist`. Branch: `main` (merge the feature branch first).
3. Save and deploy. Cloudflare gives you a `https://<name>.pages.dev` address. HTTPS is required for the offline app and storage features.

Every push to `main` redeploys. The app updates itself the next time she opens it with a connection.

## What to send her

> Open this link in **Safari** on your iPhone: `https://<name>.pages.dev`
> Tap the **Share** button, then **Add to Home Screen**, then **Add**.
> Open it from the new icon from then on. It works without internet.

Use Safari, not another browser, and open it from the Home Screen icon afterwards. Her data lives in that installed app, separately from any Safari tab.

Data stays on each device. To move pins between her phone and iPad (or to back up), use **Backup**, then **Export backup**, and **Load a backup** on the other device.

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

### Results

_Not run yet._
