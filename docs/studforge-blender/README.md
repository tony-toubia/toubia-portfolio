# StudForge · Blender trial

**Stopping point** — Three side-by-side studies are complete. The owner wants to review these before any library-wide work. No public images, catalogs, build steps, inventory photos or interactive viewer behavior changed. The optional raster multiplier defaults to 1. Nothing in this experiment runs on page load or during a deployment.

| Study | Model credit and source | Triangles | Blender CPU time |
| --- | --- | ---: | ---: |
| [1989 Batmobile](batmobile.jpg) · 76139-1 | [Orion Pobursky, OMR 1094](https://library.ldraw.org/omr/sets/1094) | 1,404,031 | 28.6 s |
| [Tree House](tree-house.jpg) · 21318-1 | [Orion Pobursky, OMR 1286](https://library.ldraw.org/omr/sets/1286) | 1,116,513 | 34.0 s |
| [Millennium Falcon](millennium-falcon.jpg) · 10179-1 | [Roland Dahl, OMR 320](https://library.ldraw.org/omr/sets/320) | 3,119,936 | 42.7 s |

The comparisons are new renders of these [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) community models using geometry derived from the [LDraw parts library](https://www.ldraw.org/). Changes include primitive optimization, material conversion, lighting and matched cropping. Source omissions such as stickers and missing parts persist. The white accessory alongside the Batmobile is part of the original display stand. The Falcon includes its figures and plaque.

## What the comparison measures

Left is StudForge's software **thumbnail** renderer. Right is Blender 5.2.6 LTS Cycles with a studio lighting rig, AgX, glossy plastic, transmissive material, shader bevels, denoising and 32 maximum samples. The test used eight CPU threads on an i7-1355U. Times cover Blender scene setup and rendering, excluding package installation, initial process startup and export. Each additional kit needs its own render. A batch can run without any language model calls.

Both sides use the same geometry, orthographic view and 1600 × 1250 output, with a common crop. Production thumbnails are 320 × 250. The normal-size rerenders of Tree House and the Batmobile matched the published PNGs byte for byte. The Falcon has no published thumbnail. The importer skipped it because its optimized mesh exceeds the interactive two-million-triangle budget. The offline trial renders it directly from the cached OMR source. Keep the interactive limit intact.

The biggest gain is separation of the Batmobile's black surfaces. The Falcon gains depth between panels. Review Tree House's bright foliage and the Batmobile's dim headlights before adopting the lighting. Exposure is tuned per kit and the Tree House has extra fill. This is a proof of concept for stills. The real-time Three.js viewer has its own renderer.

## Reproduce one study

From the repository root with Node 22+, installed project dependencies and Python 3.13. The original workstation already has Blender's Python module in the ignored cache. Install only on a fresh machine.

```powershell
python -m pip install --only-binary=:all: --target .cache/studforge-render/blender bpy==5.2.6
```

Select one of the three IDs. Each step can run independently once its inputs exist. The comparison step writes only the selected JPEG in this folder.

```powershell
$kit = '76139-1'
node scripts/studforge/blender-trial/export.mjs $kit
python scripts/studforge/blender-trial/studio.py $kit
node scripts/studforge/blender-trial/compare.mjs $kit
node --test scripts/studforge/preview-scene.test.mjs
```

- The exporter reuses StudForge's preview scene, stores shared meshes in a float32 binary file and writes instance transforms, materials and the camera in JSON. The module runs in a separate local process. All intermediate assets are in `.cache/studforge-render/`, including `<id>-studio.png` and `thumbnails/<id>-xl.png`. Keep this cache out of Git.
- For 10179-1 only, the exporter needs `scripts/studforge/.cache/batch/10179-1.source` from the [original MPD](https://library.ldraw.org/library/omr/10179-1.mpd) and the extracted `scripts/studforge/.cache/ldraw/{parts,p}` library. See the [import guide](../../scripts/studforge/README.md) for the library setup. Both are present on the original workstation. Use the saved comparison if the source files are unavailable.
- The three trial IDs are explicit in the scripts. There is no automatic loop over the library. The compare script prints both silhouette bounds. Each corresponding edge was within two pixels in this trial.

## Next decision

If the owner selects Blender for library cards, test a 320 × 250 downsample against the current cards on a phone first. Generalize the lighting and source metadata, then cache by model, geometry, camera and material version. Add an opt-in offline job that stages only changed images for review. Keep the existing fallback and the separate Rebrickable collection images. No additional models have been queued.
