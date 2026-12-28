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
    python surfaces.py raw sunny_vondelpark_4k.hdr   # sky and detail maps; HDRI from Poly Haven
    node pack.mjs pack raw ../../public/bedroom-blitz-explorer/room.js

`game.js` is a bundle, so renderer changes are made in it directly. Mesh data is stored as
delta-encoded byte planes; `encode` in `pack.mjs` and `Unplane` in `game.js` must match.
`room.py pack` prints the bounce peak that the sun-bounce scale in `game.js` is based on.

## High quality frame

1. Car shadow map, then the room mirrored in the floor at half size (`mirrorView`).
2. The room in linear HDR with 4x antialiasing. Alpha holds distance / 85; `store` squeezes colour.
3. `Fx`: ambient occlusion, sunlit dust and lamp glow at half size, smoothed by `Fy`.
4. `Mb`: motion blur, off when the system asks for reduced motion.
5. `Bh`: bloom. `Rh`: depth of field, compositing, colour grade and grain.

Performance mode skips all of this and tone maps in the surface shader.
