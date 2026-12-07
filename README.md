# PowerTag Studio

An independent Windows and Android app for browsing an amiibo collection, checking game rewards, and using your own compatible NFC files. Search by figure, platform or game. Each card shows whether your library contains a matching BIN.

![Windows collection and reader panel showing the fictional Garden Scout](docs/windows-preview.png)

[View the Android reward screen](docs/android-preview.png). Both previews use the included fictional game and original art.

**[Make a Google Drive library](LIBRARY-FORMAT.md)** · **[Find BINs and preview images (agent guide)](AGENTS.md)** · **[Example game rewards](examples/catalog.json)** · **[Third-party credits](THIRD-PARTY.md)**

| | Windows | Android |
| --- | --- | --- |
| Browse figures, preview art and game rewards | Local browser UI | Installed app or browser preview |
| Load personal data | Individual BINs, a library ZIP or a configured Drive file | Local ZIP or a saved Google Drive file link |
| Hardware | USB PowerSaves for amiibo reader and supported PowerTag | Compatible phone NFC, blank NTAG215 or supported PowerTag |
| No reader or keys | Catalog and imports work | Catalog and imports work |

The shared PowerTag writer is experimental. It confirms the target and verifies readable data after writing. Some games restrict repeat scans. NTAG215 writing permanently locks a blank tag. Kirby Air Riders is outside the supported mobile writer scope. Do not rely on this project for your only copy of saved data.

## Run on Windows

Install Node.js 22 or 24 and pnpm 11. In PowerShell from this repository:

```powershell
cd windows
pnpm install --frozen-lockfile
.\Start.cmd
```

The launcher opens the local app and reuses its running instance. A first online launch fetches the catalog. Remote previews need connectivity unless already cached by the browser. **Open library ZIP** accepts the format described above. Personal imports, settings, cached library and backups stay under the ignored Windows data directory. To use the experimental writer, provide your own compatible retail key and PowerTag table locally as `.private/key_retail.bin` and `.private/powertag-keytable.json` at the repository root. Never commit either.

## Build Android

Use Node.js and pnpm as above, Android Studio with Android SDK 35, and JDK 21. From the repository root:

```powershell
cd android
pnpm install --frozen-lockfile
pnpm run build
pnpm exec cap add android
pnpm run native:setup
pnpm exec cap sync android
pnpm run android
```

Add the Android platform only on the first build. In Android Studio, choose your device and **Run**. For a debug APK, run `.\android\gradlew.bat -p android :app:assembleDebug` from this folder. The APK is created under `android/app/build/outputs/apk/debug/` relative to the current folder. The community app has its own package ID. It will not replace the personal build or inherit its settings. For a browser-only preview, use `pnpm run dev` and **Open ZIP**. Native NFC and Drive downloading require the installed app.

The installed app checks NFC availability, remembers a supplied Drive link, and accepts keys separately in Settings. No key, private server, default library, BIN, or official image is supplied. The original standalone [fictional browser demo](index.html) still works offline.

## Test and contribute

Install dependencies in both app directories, then run `node --test android/tests/*.test.mjs` from the repository root. Tests create synthetic bytes in temporary storage and never write to a tag. Before pushing, stage the intended files and run `node tools/check-public.mjs` to check tracked paths and text for common private artifacts. Review the diff as well. Keep game notes factual and cite a source when available. Use fictional or permission-cleared artwork for repository previews.

This product includes software developed by AbandonedCart. The project is unaffiliated with Nintendo and Datel. The names amiibo, PowerSaves and PowerTag identify compatible products. See [third-party notices](THIRD-PARTY.md) before redistributing builds.
