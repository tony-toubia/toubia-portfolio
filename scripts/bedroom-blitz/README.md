# Bedroom Blitz asset pipeline

Rebuilds the models and baked lighting in `public/bedroom-blitz-explorer/room.js` with Blender.
Needs Python with `bpy`, `pillow` and `scipy`, plus Node.

Start from the original asset pack (`git show dce74ab:public/bedroom-blitz-explorer/room.js > room.js`), then:

    node pack.mjs unpack room.js raw
    python room.py model raw
    python room.py rug raw
    python room.py bake raw ao        # also: window, lamp, sun, bounce
    python room.py pack raw
    python cars.py raw                # --only Nightfall --preview out/ to look at one car
    node pack.mjs pack raw ../../public/bedroom-blitz-explorer/room.js

`game.js` is a bundle, so renderer changes are made in it directly. Mesh data is stored as
delta-encoded byte planes; `encode` in `pack.mjs` and `Unplane` in `game.js` must match.
`room.py pack` prints the bounce peak that the sun-bounce scale in `game.js` is based on.
