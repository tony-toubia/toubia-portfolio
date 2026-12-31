// Pull the actual sculpt primitives, before the viewer merges finish layers.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const primitives = [];
const context = vm.createContext({ console, LEGO_COLORS: {} });
context.window = context.self = context;
for (const file of ['vendor/three.min.js', 'js/gridiron-head.js']) {
  vm.runInContext(readFileSync('public/studforge/' + file, 'utf8'), context);
}
const T = context.THREE;
const cache = new Map([['3020', { geometry: new T.BoxGeometry(4, 0.4, 2) }]]);
context.BrickBuilder = {
  bakedCache: cache,
  bounded: (g) => {
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  },
  protos: () => ({
    helper: {
      merge(geos) {
        const bounds = new T.Box3();
        for (const g of geos) {
          g.computeBoundingBox();
          bounds.union(g.boundingBox);
          if (g.type === 'BoxGeometry') continue;
          const attr = g.getAttribute('position');
          const points = Array.from({ length: attr.count }, (_, i) => [
            attr.getX(i),
            -attr.getZ(i),
            attr.getY(i),
          ]);
          const stride =
            g.type === 'LatheGeometry'
              ? g.parameters.points.length
              : g.type === 'TubeGeometry'
                ? g.parameters.radialSegments + 1
                : 0;
          primitives.push({ type: g.type, stride, points });
        }
        const size = bounds.getSize(new T.Vector3()),
          p = bounds.getCenter(new T.Vector3());
        return new T.BoxGeometry(...size.toArray()).translate(...p.toArray());
      },
    },
  }),
};
context.StudForgeResin.register();
console.log(JSON.stringify({ mount: context.StudForgeResin.mount, primitives }));
