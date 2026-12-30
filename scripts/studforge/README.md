# StudForge community library

Kit imports, collection geometry backfills and published Blender renders now stage a portable asset release. See [private R2 sync, restoration, delivery and S3 migration](ASSETS.md) for setup and rollback.

## Single-piece inspection

Run `node scripts/studforge/piece-coverage.mjs --report` after importing kits or refreshing inventory. It checks the live resolver against the library and the Collection snapshot, then writes unserved part/color keys, quantities in the latest bundled inventories, quantities across all versions and names to `.cache/studforge-missing-pieces.json`. Add `--meshes` for the slower Three.js build, framing and disposal check on every distinct model. The check excludes generated segments and whole-figure rows. Baseplates use the viewer's own geometry.

To reproduce the local geometry, use `.cache/studforge-inventory` as the input directory. Keep the [LDraw archive](https://library.ldraw.org/library/updates/complete.zip) extracted under `ldraw/` (2026-11 for this batch) alongside [Rebrickable part relationships](https://cdn.rebrickable.com/media/downloads/part_relationships.csv.gz) saved as `part_relationships.csv.gz`. Keep this export in sync with the local catalog and image snapshot.

1. For a rebuild of the legacy kit repairs only, download the original MPDs from each kit's source page in the [Official Model Repository](https://library.ldraw.org/omr). Save them as `<set>.mpd` for 311-1, 5934-1, 6414-1, 6379-1, 10159-1, 112-2, 10001-1, 6678-1 and 7730-1. Run `node scripts/studforge/restore-kit-pieces.mjs`. The embedded definitions preserve the local part origins.
2. Run `node scripts/studforge/backfill-pieces.mjs`. This reuses existing undecorated molds, converts additional geometry to content-addressed gzip packs, publishes the index and credits, and archives superseded packs in the cache. Review `piece-skips.json` for conversion failures such as unsupported texture maps or oversized parts.
3. Run the coverage check and `npm run studforge:test`. Review ID collisions, printed details, and representative undersides in Collection before publishing. Keep the generated indexes and their packs together. Save files and inventory fingerprints are independent of this display mapping.

### Community previews

The Collection backfill runs [community-previews.mjs](community-previews.mjs) after normal resolution. Every fallback lives in `shapes` with an inspector note in `notes`. Existing kit geometry, exact matches, known parent molds, blocked IDs and unspecified colors take precedence. A catalog refresh can promote a part to an exact match without removing a fallback by hand. The previews never enter the physical inventory or the kit parts list.

- The [LDraw library](https://library.ldraw.org/) supplies all geometry. The five historic bricks and wings use the standard molds with the underside differences spelled out. Only explicit Rebrickable print or pattern children inherit a historic brick preview. No Brickalike print files are used. The [part listing](https://brickalike.com/part/3010a) credits LDraw for a generic shape and the [set file terms](https://brickalike.com/terms) specify personal use.
- The build uses the same end and segment approach as [LDCad path templates](https://www.melkert.net/LDCad/tech/templates). It adapts the official 76277, 21767-f1 and 75652 assemblies for straight hoses and electrical leads. LDraw supplies the caps and cable segments. No editor, template archive or runtime download is required. Contradictory lengths such as 75c66 and 5102c43 stay unresolved. The 1/3-height wire 5306ac015 cannot use the 2/3-height connector.
- Cord samples use a short run of 56823 or the center of 71149. Very long tubes, ribbed hoses over the mesh budget and long wires share short examples. A nozzle-only preview leaves its string out. Each inspector note describes the limitation. The [Wright Flyer](https://library.ldraw.org/omr/sets/1145) supplies the stretched 71509 band. For relaxed square bands, u151 uses inside diameters from [BrickLink x137](https://www.bricklink.com/v2/catalog/catalogitem.page?ccName=71156&id=3316&idColor=11) (70012 at 22 mm and 71156 at 25 mm) and [x138](https://www.bricklink.com/v2/catalog/catalogitem.page?P=x138&idColor=6) (70158 at 45 mm). The section thickness remains approximate.

Run `node scripts/studforge/piece-coverage.mjs --report` to refresh both `.cache/studforge-missing-pieces.csv` and `.cache/studforge-community-previews.csv`. The second file keeps the original ID, color, quantities, source and disclosure for each new fallback so a more accurate model can replace it later. A source skipped in `piece-skips.json` can still have a labeled preview.

## Construction patterns

A successful backfill updates [the engineering audit](../../docs/studforge-engineering.json) and [the design profile](../../public/studforge/data/engineering.json) before the asset publishing step. Rebuilding assembly guides also refreshes both files. Include them with the model index in the same change. If a run stops after saving a kit, run `npm run studforge:engineering` from the repository root and verify with `npm run studforge:engineering -- --check` before resuming publication.

The [engineering pilot and manual index](../../docs/studforge-engineering.md) describe coverage, tests and booklet checks. Importing a kit needs neither manual downloads nor an AI key. A changed guide revision hides its old printed links until someone reviews them again.

## Assembly guides

The regular backfill worker generates a versioned [assembly guide](../../docs/studforge-instructions.md) for each new import or rebuild. Commit the corresponding `public/studforge/data/guides/<id>.json` and `data/omr/index.json` together. These files reference placements in the existing model and ship with the site. No extra asset upload is needed for guide-only changes. The usual asset release still applies to new kits.

If a plan cannot be validated, the import report records `guide.skipped` with the cause, the index omits the revision and the standard timeline remains available. Verify that the packed source, orientation and installed model agree before retrying. Never copy a revision from another import.

To rebuild the whole set of guides from the repository root, follow these steps.

1. Restore the packed sources for current imports as described in [ASSETS.md](ASSETS.md). For the older imports only, put the LDraw parts library with `LDConfig.ldr` under `scripts/studforge/.cache/ldraw/` and run `node scripts/studforge/restore-guide-sources.mjs`. This uses the recorded LDraw download links, caches missing originals and replays the legacy converter under `.cache/legacy-guide/`. A replay must match the installed placements before it is accepted.
2. Run `npm run studforge:guides`. It rebuilds from available sources and checks the existing plans for kits without local sources. Review the rebuilt and retained counts. The rollout rebuilt 157 packed sources and 94 legacy models.
3. Run `node --test scripts/studforge/assembly-guide.test.mjs` to check every indexed guide, repeat counts, module joins, visual details, final placement coverage and a new fixture through the importer. The original three examples also compare with fresh source compilations when packed files are present.

## Kit imports

Library cards are rendered offline in Blender. `node scripts/studforge/blender-library.mjs` stages changed cards for review and `--publish` installs them; see the [Blender guide](../../docs/studforge-blender/README.md) for setup. No Blender dependency is required for regular imports: a new or rebuilt kit gets a software card first, then run `blender-library.mjs --only <id> --publish` to upgrade it. The integration tests flag a Blender card that a rebuild replaced.

Adding a supported community model now takes a set number, rather than set-specific application code:

```powershell
node scripts/studforge/backfill-library.mjs --only 75053-1
node scripts/studforge/backfill-library.mjs --limit 100
npm run studforge:test
```

The first batch stopped after 15 candidates at the user's request: eight imported and seven skipped, plus The Ghost imported in the initial trial. The second batch imported six personally selected sets in 72 seconds. A third batch added ten varied sets in 221 seconds of processing, including four automatically skipped candidates and their replacements. The geometry repair pass recovered 10 of the 11 skipped sets and rebuilt six older models with missing strings or custom surfaces. The next batch imported all 15 queued sets in 109 seconds of model processing, including two successful retries and one validation rebuild using shared support for collapsed cable endpoints and legacy blended colors. That batch brought the library to 166 sets; three coaster/crane additions then brought it to 169. The October batch added 20 more queued designs without kit-specific code, bringing the library to 189 sets. The 2007 UCS Millennium Falcon was skipped because its optimized geometry exceeds the existing two-million-triangle limit; the next queued UCS Batmobile replaced it. The first December batch added 22 of the best-known sets the library was missing, bringing it to 211: five modular buildings (Cafe Corner, Green Grocer, Parisian Restaurant, Detective's Office and Brick Bank), Tower Bridge, Emerald Night, the Creator Expert Roller Coaster, Ford Mustang, Ferrari F40, Aston Martin DB5, Space Shuttle Discovery, The Simpsons House, Benny's Spaceship, Technic Super Car and Dodge Charger, Space Cruiser and Moonbase, King's Castle, the Futuron Monorail, Bonsai Tree, and the UCS Death Star II and Rebel Snowspeeder. They were chosen by hand for recognition and variety among exact OMR matches, not from a measured popularity ranking. Five picks were skipped: the Technic Bugatti Chiron and Porsche 911 GT3 RS and the 2002 UCS Star Destroyer exceed the triangle limit, Palace Cinema's file returns 404 from OMR, and the Volkswagen T1 Camper Van source contains an invalid color. The next batch added 20 more chosen the same way, bringing the library to 231: Fire Brigade, Pet Shop, Town Hall, Bookshop, Big Ben, London Bus, Crocodile Locomotive, Volkswagen Beetle, Harley-Davidson Fat Boy, Gingerbread House, Flower Bouquet, the Architecture Statue of Liberty and New York City, Black Monarch's Castle, Mega Core Magnetizer, Fort Legoredo, Santa Fe Super Chief, Technic Corvette ZR1, and the UCS Y-wing and Rebel Blockade Runner. Himeji Castle was skipped because its file returns 404 from OMR, and the Technic Unimog U400 because it exceeds the triangle limit by about 21,000 triangles. The latest batch adds 20 more, bringing the library to 251: Market Street, Corner Garage, Taj Mahal, Sopwith Camel, Fiat 500, Vespa 125, Porsche 911, Horizon Express, Maersk Line Triple-E, the Architecture London and United States Capitol, Black Falcon's Fortress, Galaxy Commander, Ice Station Odyssey, Skull Island, the Burlington Northern Santa Fe Locomotive, Marty McFly & Doc Brown, Technic Ducati Panigale, and the UCS TIE Interceptor and X-wing Fighter. The Technic Super Street Sensation was skipped because its file exceeds the download budget. The next 22 candidates remain in [the saved queue](../../docs/studforge-import-queue.json); its reserve list contains another 22 candidates beyond the original 100. Nothing is scheduled to run automatically. To process the next small batch:

```powershell
node scripts/studforge/backfill-library.mjs --queue docs/studforge-import-queue.json --limit 15
```

To choose specific pending entries rather than the next ones in order, combine `--queue` with `--only 75969-1,75253-1` (replace these example IDs with pending set numbers).

The queue advances after each attempted set. Failed imports retain their reasons in the report and completed queue entries; they are not repeatedly retried by queue runs. No two import commands should run concurrently.

The first command imports one exact OMR set number; comma-separated numbers work too. The second checks Brick Ranker's user-rated top 100 against LDraw OMR, prioritizes exact versions, then fills out the batch with available Star Wars, Marvel, DC, Harry Potter, Lord of the Rings, Indiana Jones, Minecraft, Ideas and Speed Champions models. Existing sets are preserved and skipped. A new kit never replaces the title or license credit of a part another kit already uses; only `--rebuild` refreshes them. Repeating an import is safe.

Optional switches: `--rebuild` refreshes existing entries, `--refresh` bypasses the seven-day download cache, and `--complete-only` excludes sources whose authors report omitted physical parts. The default includes such recreations with visible source-omission disclosures. `--limit` caps attempts, not successful imports (maximum 200).

One command downloads the source, recursively bundles the official part definitions, validates dependency resolution and licenses, converts geometry, preserves colors and source STEP records, renders a thumbnail, writes the catalog entry and inventory, and regenerates credits. Each model runs in an isolated worker with a 300-second conversion limit. A failed import stays in staging and receives a reason in [the backfill report](../../docs/studforge-backfill-report.json). The viewer currently accepts up to 10,000 physical pieces and 2 million placed triangles per imported model. Large UCS sets can exceed those limits.

A community set listing, parts inventory or product photo alone cannot produce the interactive model: a compatible LDraw model must exist. The report distinguishes exact ranked versions from supplemental picks; older versions are never reported as exact matches. Availability is an OMR search result, not a claim that models cannot exist elsewhere. Ranking facts come from [Brick Ranker](https://brickranker.com/hall-of-fame/sets/top); geometry and author disclosures come from [LDraw OMR](https://library.ldraw.org/omr).

## One-time maintenance setup

Use the repository's installed Node dependencies and bundled Three.js loader. The ignored official part cache is needed when importing additional sets:

```powershell
node scripts/studforge/import-library.mjs --download-parts
Expand-Archive -LiteralPath scripts/studforge/.cache/complete.zip -DestinationPath scripts/studforge/.cache -Force
```

Published assets live under `public/studforge` and load without a community API key. The cache contains original downloads and staging output, not runtime assets. Legacy `import-library.mjs` forwards to the same importer; `integrate-workbench.mjs` rebuilds the existing community catalog through it.

## Inventory, steps and attribution

The converter preserves source subassembly instance identity and automatically detects supported hinges, turntables, Technic pins and axles after baking. Official connector primitives and shared part rules identify pivots; stud connections, keyed axle holes and source groups identify attached members. Circular bearings allow rotation, while cross-shaped holes stay locked to their axles. No per-kit code is required for supported mechanisms. Ambiguous boundaries, bare shafts and geared groups stay unposed. `npm run studforge:motion` applies the detector to installed kits without geometry conversion. It now supplies 597 joints across 110 kits; with the two reviewed complex rigs, 112 library kits carry the Movable label. See [the motion report](../../docs/studforge-motion-report.json) for supported kits and skip reasons. Detection does not imply every moving feature of a kit is supported.

Pirate Roller Coaster, Mobile Crane and Crawler Crane were added before the latest queued batch. `node scripts/studforge/library-thumbnails.mjs` links previews for every installed kit, renders missing kit/starter previews and refreshes repaired kits using the actual part builder and the viewer placement conventions. Kits with a Blender card are left alone unless named with --only. Adding --all replaces every card with a software preview. Missing legacy geometry is omitted from cards and recorded in docs/studforge-thumbnail-report.json; known geometry that fails to load stops publication. `node scripts/studforge/repair-moved-frames.mjs` repairs legacy moved-to aliases once, carrying their rotations/translations and preserving inventory. This fixed 42 placements in nine kits, including all six Jet Airliner tires. The modern converter already retains redirect geometry; the legacy converter now carries the frame too.

Inventories describe the community recreation, not the official boxed-set inventory. They retain LDraw identifiers and export CSV; these have not been mapped to verified BrickLink inventory IDs. Generated builds retain their existing BrickLink XML export. Printed geometry receives distinct content-hashed render IDs, while inventory rows retain their source part identifiers. Counts exclude spares and may differ from boxed sets.

Source STEP records drive assembly mode. Models without them provide inspection layers and a link to LEGO's original instructions. The library surfaces missing parts, patterns and stickers reported by each contributor. Favorites and step/checklist progress are stored locally and are not account synced.

Original model and embedded part author/license headers are retained in bundled MPDs. Applicable LDraw notices and generated attribution are published with the library. Geometry, placements, source colors and prints are preserved; unsupported or unresolved files are skipped rather than guessed. Tests verify packed dependency graphs, finite geometry and placements, palette coverage, inventories, thumbnails and unique catalog IDs.

## Flexible geometry and large models

The converter separates physical Part records from supplemental surfaces in Model groups. Generated strings, hose sections and custom scenery render at their source transforms and steps, but are excluded from stock counts, prices, CSV exports, checklists and the parts tray. Identified physical string or rigging parts remain in inventory. Mixed assemblies retain their own surface meshes alongside their ordinary bricks without counting or baking children twice.

Models above one million source triangles use available official LDraw 8-segment primitive equivalents before the two-million-triangle limit is applied. Physical part IDs, placement matrices, source colors and printed face colors remain unchanged; full-detail packed source files and their author/license notices are retained. Loader edge geometry and normal smoothing are bypassed only during baking because the viewer reconstructs normals from the indexed output.

Ten previously skipped models now load automatically. Titanic remains above the interactive budget: 4,700,775 source triangles become 2,745,665 triangles after primitive reduction. Enabling it needs another measured optimization, such as rendering sections separately or instancing repeated parts, with desktop and phone validation. The importer reports exact source and optimized counts rather than raising its limit silently. Detailed outcomes and prior failure history are in the backfill report.

Publication uses temporary files and atomic replacement with bounded retries for transient Windows locks. This prevents readers from observing partially written catalogs. Use the direct Node command shown above on PowerShell; some npm versions consume importer flags such as --only instead of forwarding them.

Generated cable references that collapse to a line or point have no visible surface area. The renderer excludes these endpoints before matrix decomposition; the original references remain in the archived MPD and the omission count is recorded in model statistics. Visible cable segments remain rendered and excluded from inventory. Legacy blended colors absent from current official definitions follow the original RGB averaging rules in the [LDraw file specification](https://www.ldraw.org/article/218.html#colours); current official color definitions take precedence.
