# Super Kick Squad models

The players, goalie, defenders, crowd and props are sculpted and baked by Blender from these scripts. The result is
`public/super-kick-squad/models/squad.glb`, which the game loads directly. You only need this folder to change the models.

| File | What it does |
| --- | --- |
| `shapes.py` | Sculpts the characters: bodies, clothes, faces, hair |
| `props.py` | Sculpts the crowd, seats, photographers and trophy |
| `build.py` | Finishes everything in Blender: smoothing, triangle budgets, skeleton weights, shirt UVs, baked ambient occlusion (Cycles), GLB export |
| `pack.mjs` | Compresses the export for the web |

To rebuild (about a minute; Python 3.13, no Blender install needed because `bpy` is Blender as a Python module):

```bash
python3.13 -m venv venv && venv/bin/pip install bpy==5.3.1 numpy scipy scikit-image
venv/bin/python build.py squad.glb --blend squad.blend
```

`--blend` is optional and saves a scene you can open in Blender. Then, in a scratch folder holding a copy of `pack.mjs`:

```bash
npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
node pack.mjs squad.glb squad-packed.glb
```

Copy the packed file over `public/super-kick-squad/models/squad.glb`.

Colours, team kits, expressions and poses are not in the models. They live in `public/super-kick-squad/characters.mjs`.
