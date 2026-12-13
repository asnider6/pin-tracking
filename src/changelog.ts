export type ChangelogEntry = { readonly version: string; readonly date: string; readonly changes: readonly string[] };

/** Newest first. Written for the person using the app, not for developers. A test keeps the top entry in step with package.json. */
export const changelog: readonly ChangelogEntry[] = [
  {
    version: "3.0.6",
    date: "2026-12-12",
    changes: [
      "A photo that was too big to back up at first now reaches your other devices once it has been made smaller, instead of leaving them waiting for it.",
    ],
  },
  {
    version: "3.0.5",
    date: "2026-12-09",
    changes: [
      "Photos fetched from online backup are checked first, so a damaged download is never kept as your photo.",
      "Putting back a deleted pin now always works, even if your device's clock is off.",
      "When online backup is stuck, the reminder now says why: update the app, or check Backup, instead of always asking for a connection.",
      "Online backup double-checks what it is about to send, and sends nothing if it can't be read back.",
    ],
  },
  {
    version: "3.0.4",
    date: "2026-12-08",
    changes: [
      "Turning on online backup now checks first whether you already have a code, so a reinstalled app gets your pins back instead of starting an empty backup.",
      "Getting your pins on a new device keeps every photo it has fetched, even if the connection drops partway.",
    ],
  },
  {
    version: "3.0.3",
    date: "2026-12-08",
    changes: [
      "Online backup: turn it on under Backup and your pins and photos are saved automatically. Use your code to get them on your iPad or a new phone.",
    ],
  },
  {
    version: "3.0.2",
    date: "2026-12-07",
    changes: ["Deleted a pin by mistake? Find it under Backup → Recently deleted for 30 days."],
  },
  {
    version: "3.0.1",
    date: "2026-12-07",
    changes: [
      "Behind the scenes: your pins are stored in a way that's ready for online backup. Undo and loading a backup are also more reliable.",
    ],
  },
  {
    version: "3.0.0",
    date: "2026-12-07",
    changes: [
      "A reminder that your pins live on your phone: delete the app and they go too, unless you've saved a backup.",
      "The Backup screen now explains where your pins live and how to keep them safe.",
    ],
  },
  {
    version: "2.6.1",
    date: "2026-12-07",
    changes: [
      "Undo now shows after a delete from the Sets, Stats and Trade tabs too.",
      "Saving or cancelling a pin you opened from Sets, Stats or Trade takes you back to where you were, including the open set.",
      "Sharing a long trade list sends all its pictures in one go, and uses less memory.",
    ],
  },
  {
    version: "2.6.0",
    date: "2026-12-07",
    changes: [
      "Share any pin as a picture: open it and tap Share. The picture never shows prices, where you got it or your notes.",
      "New Trade tab: your pins marked For trade in one place, to copy as text or share as pictures.",
    ],
  },
  {
    version: "2.5.0",
    date: "2026-12-07",
    changes: [
      "New Stats tab: what you've spent, what it's worth, your favorite characters and makers, and how many pins you got each year.",
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-07",
    changes: ["Deleting a pin now asks by name, and you can undo it for 10 seconds."],
  },
  {
    version: "2.3.0",
    date: "2026-12-07",
    changes: ["When you add a pin you already have, the app lets you know. If it's on your wishlist, it offers to mark it as got it."],
  },
  {
    version: "2.2.0",
    date: "2026-12-07",
    changes: [
      "Switch your collection between a list and a grid of photos.",
      "Your wishlist shows big photo cards.",
      "Tap Got it! on a wishlist pin to move it to your collection and record what you paid.",
    ],
  },
  {
    version: "2.1.0",
    date: "2026-12-07",
    changes: [
      "New Sets tab: see how many pins you own in each set and how many are left to find.",
      "Type a series you've used before and tap one button to fill in its set size, maker and year.",
      "Look-up links on each pin that open PinPics, Pin Trading Database, or eBay's sold prices, so you can check a pin's set, year and what it really sells for.",
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-07",
    changes: [
      "Tabs along the bottom: Collection and Wishlist. Your wishlist has its own page now, and adding a pin from it starts the pin as Want.",
      "New Set size field under More details, for how many pins are in a set.",
      "More details opens by itself when a pin already has details in it.",
      "The Category field is gone. Anything you already typed there is kept safe.",
      "A new name, My Pins, and a new icon. To see the new icon on your Home Screen, tap Backup first, then remove the app and add it again. Your Home Screen app works fine if you leave it as it is.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-07",
    changes: ["A gentle reminder to back up your collection if it has been more than a month."],
  },
  {
    version: "1.2.0",
    date: "2026-12-06",
    changes: [
      "A new storybook-night look: midnight blue, gold and a little sparkle.",
      "A friendlier title, and a line at the top telling you how your collection is growing.",
      "A small sparkle and a message when you add a new pin.",
      "Gold glow around the pins you own.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-12-06",
    changes: [
      "Every field now has a short description, and most have an example.",
      "Category now suggests Mystery, Park exclusive, Hidden Mickey and more. You can still type your own.",
      "More details is easier to spot and says what is inside it.",
      "New What's new page, and the version number at the bottom of your list.",
      "The Rate button is now called CAD/USD rate.",
    ],
  },
  {
    version: "1.0.1",
    date: "2026-12-06",
    changes: ["Fixed pins failing to save on iPhone, especially ones with a photo.", "If a pin can't be saved, the message now says why."],
  },
  {
    version: "1.0.0",
    date: "2026-12-06",
    changes: [
      "First release: keep track of pins you own and want, with a photo, what you paid and what it could sell for in CAD or USD.",
      "Sort and filter by category, maker, series, character and more.",
      "Back up your collection to a file and restore it later.",
    ],
  },
];

export const APP_VERSION: string = changelog[0]?.version ?? "0.0.0";
