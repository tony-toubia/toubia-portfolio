# StudForge idea designer

**Preview Ideas** shows up to three choices before replacing the current kit. **Quick Build** still generates supported subjects immediately. Artwork prompts open the reference chooser in either mode. If Quick cannot match a subject, it points to the designer instead of producing a monogram.

## Try it

- **Search existing kits** filters the catalog. **Local builder → Preview** runs the built-in generator. An unsupported idea offers a separate AI action. **AI designer → Generate AI previews** requests a new design. Review the rendered choices, select one and choose **Build selected**.
- **From a photo** accepts a PNG, JPEG or WebP up to 20 MB. Choose **Make a mosaic** to stay local or **Design 3D from photo** to send the resized reference and description to OpenAI. A single image leaves the sides and back to interpretation.

- Open [Highlands mascot collage](/studforge/index.html?preview=Highlands%20mascot%20collage) and compare the 48-stud tiled and raised portraits with the 32-stud mini mosaic. Change the backdrop, select a card, build it, save and reopen. The viewer should face the artwork and stay still.
- Open [red dragon with gold wings](/studforge/index.html?preview=red%20dragon%20with%20gold%20wings) to compare wing shapes, or [red cottage with a green roof and no chimney](/studforge/index.html?preview=red%20cottage%20with%20a%20green%20roof%20and%20no%20chimney) to compare buildings. Inspiration buttons also open local previews when a matching builder is available.
- Enter "my school logo" and pick a PNG, JPEG or WebP. Local brick art uses the file in this browser. To ask the AI for a sculpture based on the image, explicitly select **Custom 3D · AI**.
- Try an unusual description or a named object through **Preview Ideas** to request custom drafts. These requests use the existing designer gate. A URL with `?preview=` can only start a local preview, never an AI call.

## What runs where

**Ready builds** use `design-options.js` and the normal generator. Part-specific color words, explicit feature choices, some exclusions, scale, stage, tier and story counts steer the available builders. The supported terms depend on the subject. Up to six candidates are checked for size, overlaps and automatic assembly repairs. Options with over 80% overlap in their main part placements are filtered. The selected seed and settings replay the displayed kit. Scenery and construction data can change across generator versions.

**Brick art** uses `brick-art.js`. The [Highlands Elementary website](https://highlands.smsd.org/) uses a [wide vector lockup](https://resources.finalsite.net/images/v1528228146/smsdorg/yvxlmn6p4ngmplcxqr2o/logo-highlands-elementary.svg). The public `/api/studforge/mascot` handler accepts no input and fetches only this fixed source. It checks the banner proportions, crops the square containing the bird and returns a cached PNG. A different school or personal image needs a user-provided reference. A supplied file takes priority.

A reduced palette and coverage-aware sampling retain thin edges at stud resolution. The recipe records at most 48 rows of 48 palette indices, the finish and the base. Crossed backing plates support the surface. Smooth tiles are grouped over matching cells, while relief varies the elevation. Steps advance from the backing to the surface in groups of at most 14 pieces. The recipe contains a recognizable rendition of the reference. Saving it stores that rendition locally, without the original image or selection token. Custom blueprints use local resume links.

**Custom 3D** can use official source links, web search or a supplied image. The chooser distinguishes sourced descriptions from verified images. Custom prompts and selected reference images go to the designer service. The AI proposes a structure using boxes, slabs, elliptical columns and tapered stacks. The browser assembles and renders these drafts with the existing studio, falling back to a geometry diagram for custom layouts if necessary. The server binds each choice to the prompt and image digest. It appends only new details to the approved geometry, checks for excessive repainting or growth and supports older clients that still send full designs. A failed assembly check can trigger one repair per phase. If finishing fails, a separate click can build the checked draft.

These are digital models. Footprint and attachment checks catch overlaps, rescue columns and detached groups. They do not certify physical stability, clearances through the full range of joint motion, real color availability or artistic accuracy. Small lettering and photographic gradients are particularly sensitive to stud resolution.

## Architectural interiors

Open [the London arena example](/studforge/index.html?preview=O2%20Arena%20in%20London) to compare two hand-authored local builds. The same models are offered for “02 Arena in London”. There is no network generation charge for the example. Choosing **Custom 3D · AI** explicitly requests new concepts. The original saved model stays available.

The client advertises `shells: true` for custom sketches and detailing. A hollow box or oval paints just the perimeter, leaving any interior work in place. Older recipes with omitted flags retain solid geometry. An `ovaldeck` crosses two sets of plate rows in the same ellipse at y and y+1. Width and depth must each be 6–32 studs. The `ovalTrim` detail module can repeat up to 24 supported features around a rim. The server counts the actual hollow footprints when checking proposed detail volume.

Before approval and again after detailing, the browser measures the middle half of each axis of the largest qualifying architectural footprint (at least 10×10 studs). Four consecutive layers at 80% occupancy or higher flag a solid core. Empty venues with no partial layer in the center are flagged too. Both checks share the existing single repair attempt. This is a heuristic based on the subject and placed pieces. It may miss irregular buildings or reject an intentional dense podium. Explicit solid models, art and small forms skip this check.

**Preview interiors** shows the checked pieces before the first broad covering above clear headroom. **Look inside** goes to that same step in the viewer for a supported shell. These are digital sections. Test physical connections and load paths before trying to lift a roof on a real build.

## OpenAI configuration

Visitors without an access code see early access. [Free designs](studforge-site.md#free-ai-designs) are optional and off by default.

Set sensitive server variables `STUDFORGE_OPENAI_API_KEY` and `STUDFORGE_AI_PASSWORD` separately per environment. Restrict a dedicated project service account to Responses write and enable the selected model. The default is [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra). Override with `STUDFORGE_OPENAI_MODEL` only after checking vision, structured output, web search and reasoning support. A private branch preview needs branch-specific variables and a new deployment. Never copy preview secrets into production.

The route calls the OpenAI Responses API with strict JSON schemas and `store: false`. The latter disables stored Responses retrieval and is not a data retention guarantee. User-selected photos bypass web search. Text prompts without a supplied or official image may use [web search](https://developers.openai.com/api/docs/guides/tools-web-search). Planning and finishing are separate paid calls. Each can request one repair when generated geometry fails the checks. Keep usage limits and the designer gate in place. Collection passkeys do not authorize designer spending.

## Verification

Run `npm run studforge:test` and `node node_modules/typescript/bin/tsc --noEmit --incremental false`. The concept-flow tests use provider fixtures. The persistence tests use the actual generator and gallery, cover all built-in inspiration prompts, and compare each exposed pixel and saved brick arrangement for synthetic artwork. Use the links above to check rendering and the current official school source in a browser. Live custom generation requires the existing AI configuration and an unlocked browser.
