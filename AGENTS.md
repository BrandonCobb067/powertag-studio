# Working with BINs and figure images

These instructions apply to the public Windows and Android apps. Keep the public catalog separate from each person's private library. A figure can have a preview and game rewards even when its card says **No BIN**.

## Find and identify a BIN

1. Start with the source the user names: a folder of backups, an existing Studio library ZIP, or a Drive file they have permission to use. For a Windows installation, individual imports are in `windows/data/bins/` and the last opened archive is `windows/data/opened-library.zip`, unless the data directory was changed. A fresh clone has neither. If the user supplies a Studio ZIP, open it directly in the app. No unpacking or keys are needed to browse it.
2. If searching a folder, search only the supplied location. In PowerShell, `Get-ChildItem -LiteralPath $folder -Recurse -File -Filter '*.bin'` lists candidates. A filename alone cannot distinguish figure variants. The apps use the 16-digit figure ID inside the file. The 64-digit SHA-256 identifies the exact backup, so multiple backups can match one figure.
3. If no source is available, ask for the backup folder or a permitted source. For online BINs, use files the provider is authorized to distribute. The public catalog provides metadata and image URLs only. If a BIN is missing, leave it missing and continue with the preview and rewards.

From the repository root, set `$bin` to the path of one candidate and run:

```powershell
$id = node --input-type=module -e "import fs from 'node:fs'; import {inspectBin} from './windows/lib.mjs'; console.log(inspectBin(fs.readFileSync(process.argv[1])).amiiboId)" "$bin"
if ($LASTEXITCODE -ne 0) { throw 'Unsupported BIN. Keep the original unchanged.' }
```

This checks raw structure and reads the ID. It does not authenticate the dump or write to a tag.

## Match the figure and find its preview

Fetch the [same catalog the apps use](https://amiiboapi.org/api/amiibo/?showusage) once per batch. Look up the exact ID from the step above, preserving leading zeroes:

```powershell
$rows = (Invoke-RestMethod -Uri 'https://amiiboapi.org/api/amiibo/?showusage').amiibo
$figure = $rows | Where-Object { ($_.head + $_.tail) -eq $id }
$figure | Select-Object name, amiiboSeries, head, tail, image
```

If the user has only a name, filter `$rows` by `name` and compare the series and IDs before choosing a variant. Use the matched record's `image` URL for the runtime preview. Both apps currently allow HTTPS images on `raw.githubusercontent.com`. If a record or URL is missing, report that and keep the card usable. Do not substitute another variant's art. For a repository screenshot or test, use the [original Garden Scout artwork](shared/garden-scout.svg) or other art cleared for redistribution. A runtime image URL is not permission to publish a copy.

## Pack and verify

With Windows dependencies installed, set `$folder` to the input directory and `$outputZip` to a **new** ZIP path outside the repository:

```powershell
node windows/pack-library.mjs "$folder" "$outputZip"
```

The packer searches subdirectories, validates each BIN and deduplicates identical files. For custom game rewards, pass a local `catalog.json` as the third argument. See the [Drive layout and examples](LIBRARY-FORMAT.md). Open the resulting ZIP in either app, select a known figure, and check its BIN badge, preview and game reward separately. No NFC write is needed. For an asset-free test, pack an empty input directory with [the fictional catalog](examples/catalog.json).

Keep BINs, keys, private ZIPs, Drive links and device backups out of commits, issues and screenshots. Before publishing changes, stage only the intended files, inspect `git diff --cached`, and run `node tools/check-public.mjs`.
