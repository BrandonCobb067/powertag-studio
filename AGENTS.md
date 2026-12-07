# Working with BINs and figure images

These instructions apply to the public Windows and Android apps. Keep the public catalog separate from each person's private library. A figure can have a preview and game rewards even when its card says **No BIN**.

## Find and identify a BIN

1. Start with the source the user names: a folder of backups, an existing Studio library ZIP, or a Drive file they have permission to use. For a Windows installation, individual imports are in `windows/data/bins/` and the last opened archive is `windows/data/opened-library.zip`, unless the data directory was changed. A fresh clone has neither. If the user supplies a Studio ZIP, open it directly in the app. No unpacking or keys are needed to browse it.
2. If searching a folder, search only the supplied location. In PowerShell, `Get-ChildItem -LiteralPath $folder -Recurse -File -Filter '*.bin'` lists candidates. A filename alone cannot distinguish figure variants. The apps use the 16-digit figure ID inside the file. The 64-digit SHA-256 identifies the exact backup, so multiple backups can match one figure.
3. If the requested figure is missing locally, follow [the online lookup steps](#look-online-for-a-missing-bin). The public figure catalog supplies metadata and preview URLs only.

From the repository root, set `$bin` to the path of one candidate and run:

```powershell
$id = node --input-type=module -e "import fs from 'node:fs'; import {inspectBin} from './windows/lib.mjs'; console.log(inspectBin(fs.readFileSync(process.argv[1])).amiiboId)" "$bin"
if ($LASTEXITCODE -ne 0) { throw 'Unsupported BIN. Keep the original unchanged.' }
```

This checks raw structure and reads the ID. It does not authenticate the dump or write to a tag.

## Look online for a missing BIN

1. Identify the exact figure in the catalog first. Record its name, series, variant and 16-digit ID (`head` followed by `tail`). Characters can have multiple releases with the same name.
2. Check [AmiiboDB/Amiibo](https://github.com/AmiiboDB/Amiibo). In GitHub's **Go to file** box, type the character name and look for a `.bin` under **Amiibo Bin**. Check the series and variant in the path. The separate **Amiibo NFC** folder contains a different format. Read the upstream README for known problems. Coverage and filenames can change.
3. A filename match is a candidate. For a lookup request, report the upstream path and whether the ID was verified. If the user also wants an import, use a copy they are authorized to obtain, save it in their private library outside this checkout, and run `inspectBin` as shown above. Import it only if its embedded ID matches the requested variant. A public listing alone does not establish redistribution rights.
4. If there is no verified match, report the figure and source checked, leave the card marked **No BIN**, and continue with its image and rewards. Keep this repository source-only. Do not vendor the upstream collection, add it as a submodule, or attach BINs or library ZIPs to issues or releases.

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
