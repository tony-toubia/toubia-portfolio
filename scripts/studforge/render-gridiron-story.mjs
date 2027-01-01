// Run from the repo root with Chrome, playwright-core and the StudForge
// part cache. Use the same camera and joint transforms for the print and
// the brick assembly. Only the finished still includes the custom head.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
import { players } from '../../src/app/studforge/gridiron-story.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
const root = resolve('public/studforge');
const origin = 'http://studforge.test';
const save = (file, url) => {
  assert.ok(url.startsWith('data:image/webp;base64,'));
  const data = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(resolve(root, 'story', file + '.webp'), data);
  console.log(file, data.length);
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (request) => {
    const url = new URL(request.request().url());
    const file = resolve('public', '.' + url.pathname);
    if (url.origin !== origin) return request.abort();
    if (url.pathname.startsWith('/api/')) return request.fulfill({ json: {} });
    if (!file.startsWith(root + sep) || !existsSync(file)) return request.abort();
    if (file.endsWith('viewer.js')) {
      // Ask for an alpha framebuffer before the WebGL context is created.
      const js = readFileSync(file, 'utf8').replace('this.renderer = StudForgeStudio.createRenderer();',
        'this.renderer = StudForgeStudio.createRenderer(true);');
      return request.fulfill({ contentType: 'text/javascript', body: js });
    }
    return request.fulfill({ path: file });
  });
  for (const player of players) {
    await page.goto(origin + player.href.replace('/app?', '/index.html?standalone=1&quality=high&'), {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() => window.studForge?.articulation?.active);
    await page.evaluate(async (player) => {
      await document.fonts.ready;
      const { viewer: v, model: m } = window.studForge;
      if (m.player.id !== player.id || m.pieces !== player.count || m.motion.openingPose !== player.pose)
        throw Error('Update story metadata to match ' + m.name);
      v.paused = true;
      v.scene.background = null;
      v.scene.fog = null;
      v.renderer.setClearColor(0, 0);
      v.renderer.setPixelRatio(1);
      for (const item of [v.pedestal, v.grid, v.studioFloor, v.contactShadow]) if (item) item.visible = false;
      v.camera.clearViewOffset();
      v.camera.aspect = 1;
      v.camera.updateProjectionMatrix();
      v.spherical.radius = player.pose === 'Throw' ? 119 : 115;
      v.target.y = player.pose === 'Throw' ? 28 : 26.4;
      v.updateCameraPosition();
      v.renderer.toneMappingExposure *= 1.06;
      if (!v.renderer.getContext().getContextAttributes().alpha) throw Error('Expected alpha');
      // Render the posed bricks against transparent pixels. No studio floor,
      // CSS backdrop, UI, postprocessing, or animated player likenesses.
      window.drawKit = (size) => {
        if (v.renderer.domElement.width !== size) v.renderer.setSize(size, size, false);
        v.fitCasterBounds();
        v.renderer.shadowMap.needsUpdate = true;
        v.batches.begin();
        v.renderer.render(v.scene, v.camera);
        v.batches.end();
        return v.renderer.domElement;
      };
    }, player);
    const still = await page.evaluate(() => window.drawKit(1152).toDataURL('image/webp', 0.94));
    save('kc-' + player.id, still);
    if (!process.argv.includes('--posters')) {
      const sheet = await page.evaluate(() => {
        const { viewer: v, model: m } = window.studForge;
        const size = 384;
        const sheet = document.createElement('canvas');
        sheet.width = size * 5;
        sheet.height = size * 3;
        const ctx = sheet.getContext('2d');
        const start = m.bricks[m.bodyStart].layer;
        const [rightLeg, leftLeg, waist, rightArm, leftArm, head] = Object.keys(m.sections).map(Number);
        if (m.sections[waist] !== null || m.bricks[m.headStart].layer !== head)
          throw Error('Unexpected guide sections');
        const rank = (layer) => {
          if (layer < start) return 0.05 + 0.3 * layer / start;
          if (layer < rightLeg) return 0.36;
          if (layer < waist) return layer < leftLeg ? 0.46 : 0.55;
          if (layer < rightArm) return 0.59 + 0.15 * (layer - waist) / (rightArm - waist);
          return layer < leftArm ? 0.83 : 0.94;
        };
        const fitted = v.brickMeshes.map((mesh) => mesh.position.clone());
        for (let i = 0; i < 15; i++) {
          const t = (i + 1) / 16;
          v.brickMeshes.forEach((mesh, index) => {
            const b = m.bricks[index];
            const slide = Math.max(0, (rank(b.layer) - t) / 0.18);
            mesh.visible = slide < 1 && index < m.headStart;
            if (!mesh.visible) return;
            mesh.position.copy(fitted[index]);
            // Modules approach their pin axes laterally. Courses stack vertically.
            const side = b.layer < start ? 0 : b.layer >= leftArm ? 1 : b.layer >= rightArm ? -1
              : b.layer >= waist ? 0 : b.layer >= leftLeg ? 1 : b.layer >= rightLeg ? -1 : 0;
            if (side) mesh.position.x += side * 19 * slide * slide;
            else {
              mesh.position.y += 17 * slide * slide;
              mesh.position.x += Math.sin(index * 2.39996) * 11 * slide ** 3;
            }
            mesh.updateMatrix();
          });
          ctx.drawImage(window.drawKit(size), (i % 5) * size, Math.floor(i / 5) * size);
        }
        return sheet.toDataURL('image/webp', 0.85);
      });
      save('kc-' + player.id + '-bricks', sheet);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
