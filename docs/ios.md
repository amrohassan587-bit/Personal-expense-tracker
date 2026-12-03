# Ledger on iPhone and iPad

Apple does not allow apps to be installed from a downloadable file the way Android
does. Installing an app on an iPhone or iPad requires **the App Store or TestFlight**,
and both need a build signed with an Apple Developer account. Because of that, this
repository does not ship an `.ipa` file.

There are two supported paths, and the first one needs nothing from Apple.

---

## 1. Install the web app (works today, free)

The site is a full PWA: same build, same data, same offline support.

1. Open <https://ledger-expense-tracker-vvaiic.freebuff.site> in **Safari**.
   Chrome and Firefox on iOS cannot add sites to the Home Screen.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Launch **Ledger** from the Home Screen.

It opens full screen without browser chrome, keeps working with no connection, and
stores everything in the device's local storage for that origin. Sharing a payment
notification into Ledger also works from the iOS share sheet when the installed app
is registered as a share target by the browser.

Notes:

- iOS may clear website data for sites that go unused for a long time. Use
  **Settings → Encrypted backup** regularly, or **Add to Home Screen** so the app
  gets its own storage container.
- Encrypted backups work in Safari (WebCrypto needs a secure context, which the
  site has).

---

## 2. Build a TestFlight / App Store version

This produces a real native wrapper around the exact same `dist/` build. You need:

- A Mac with **Xcode 15 or newer**.
- An **Apple Developer Program** membership (99 USD/year).
- A bundle identifier you own, for example `app.ledger.tracker`.

The project does not include the generated Xcode project, because it can only be
created and signed on macOS. Generate it yourself:

```bash
npm install
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap init "Ledger" app.ledger.tracker --web-dir=dist
npx cap add ios
npm run build
npx cap copy ios
npx cap open ios
```

In Xcode:

1. Select the **App** target → **Signing & Capabilities** → choose your team.
2. Set the deployment target to **iOS 16.0** or newer.
3. Confirm the display name is **Ledger** and the bundle identifier matches the one
   registered in App Store Connect.
4. Run on a simulator to check the layout, then **Product → Archive**.
5. In the Organizer choose **Distribute App → App Store Connect → Upload**, and
   enable **TestFlight** for internal testers.

### App Review notes

Finance apps attract extra review attention, so spell these out in the review
notes field:

- Ledger has **no accounts, no servers and no bank connections**.
- All data is entered by the user and stored **on the device**.
- There is **no in-app purchase** and no subscription.
- The app is a personal budgeting tool, not a financial service.

If you ever add bank syncing, encrypted cloud sync or payments, the review notes and
privacy nutrition label must change with it.

### Keeping the two apps in step

The iOS build is just a WebView around `dist/`; run `npm run build && npx cap copy
ios` after every web change. Version bumps go in `package.json` and in Xcode's
**Version**/**Build** fields together.
