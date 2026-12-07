# Make a Google Drive library

One Google Drive **file** contains the library. Both apps read the same ZIP. Folder names on Drive do not define games. The catalog maps a figure to one or more games by its 16-digit amiibo ID. A BIN is optional for browsing rewards.

## Make a library without any BINs

From the repository root in PowerShell, after installing the Windows dependencies:

```powershell
New-Item -ItemType Directory -Force my-figures
node windows/pack-library.mjs my-figures my-library.zip examples/catalog.json
```

Open the ZIP in either app and search for **Garden Scout**. Select it to see the fictional Moon Garden reward. Its card will say **No BIN**. To use your own data, place authorized raw files in the input directory or its subdirectories, edit a copy of the example, and run the packer with a **new output filename**. The packer refuses to overwrite an existing ZIP. Omit the final argument to use only the standard catalog.

## Connect it

1. Upload the ZIP as a single file. Google Drive must return the file without interactive sign-in for automatic loading. **Anyone with the link can download the whole archive.** Only share material you have permission to share. To keep it private, transfer the ZIP directly and choose **Open ZIP**.
2. On Android, open the gear, paste the Drive **file** sharing link and choose **Connect library**. The app remembers the link and reloads on launch. Use Reload after replacing the Drive file. Imported keys and BIN contents stay in session memory.
3. On Windows, download the file and choose **Open library ZIP**. For automatic sync, set `$env:STUDIO_DRIVE_URL` to the same link in PowerShell before starting `windows/Start.cmd`. A newly started server checks at launch and every five minutes. The last valid ZIP stays in the ignored local data folder when the server is offline.
4. Upload a new version of the same Drive file to keep its link. If you create a new Drive file instead, change the saved link. Google download quotas or sign-in prompts can interrupt automatic loading. Both apps accept a local ZIP.

## ZIP layout

```text
manifest.json
catalog.json               optional game metadata
bins/<sha256>.bin          zero or more, only in your own ZIP
```

These entries sit directly at the ZIP root. An empty library has this `manifest.json`:

```json
{"format":"powertag-library","version":1,"files":[]}
```

For each supplied BIN, the packer creates an entry with `id` (lowercase SHA-256 of the exact file), `amiiboId` (16 lowercase hex digits from bytes 84–91), `size` in bytes and `name` for display. The corresponding entry is `bins/<id>.bin`. Structure and hashes are checked when opening the ZIP. Matching files are deduplicated. Limits are 4,000 files and an 8 MiB ZIP. Recognized raw sizes are 532, 540 and 572 bytes. Windows treats 532-byte files as browse-only.

## Game records

[The complete working example](examples/catalog.json) uses an invented figure, ID, game and reward. Replace its ID with the actual catalog ID, divided into eight-digit `head` and `tail` values. Keep both as strings so leading zeroes survive. Include `name` and `amiiboSeries`. Optional platform arrays are `games3DS`, `gamesWiiU`, `gamesSwitch` and `gamesSwitch2`.

| Field | Meaning |
| --- | --- |
| `gameName` | The displayed game title. Match the existing spelling to update that game's rewards. |
| `gameID` | Array of known title IDs. Use an empty array if unknown. |
| `amiiboUsage[].Usage` | Your own description of the reward, where to scan, limits and whether it is guaranteed. Capitalization matters. |
| `amiiboUsage[].write` | Whether **the game** can save data to the figure. |
| `rewardSources` | Optional array of objects with a descriptive `title` and an HTTPS `url` for the evidence. |

A matching game on the same figure and platform is replaced. Other games stay in the list. A catalog-only ZIP can add a new game or figure without an app release. The apps use compatible remote preview URLs supplied by the upstream catalog. The example figure uses original artwork included in this repository.
