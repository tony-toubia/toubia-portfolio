"""Regenerate StudForge story WebPs from the live geometry, with Playwright and Chromium.

Run from the repository root after editing the models, camera or lighting.
Each sheet contains the 15 intermediate poses leading to the next chapter.
Optionally pass individual frame numbers to regenerate just those posters and outgoing sheets.
"""
import sys
from base64 import b64decode
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

OUT = Path('public/studforge/story')
MODULES = {
    '/src/app/studforge/models.js',
    '/src/app/studforge/scene.js',
    '/src/app/studforge/prints.js',
    '/src/app/studforge/decal.js',
    '/src/app/studforge/hinges.js',
    '/src/app/studforge/journey.js',
    '/public/studforge/vendor/three.module.js',
}


def serve(route):
    path = urlsplit(route.request.url).path
    if path == '/':
        route.fulfill(content_type='text/html', body='<canvas></canvas>')
    elif path in MODULES:
        route.fulfill(path=path[1:], content_type='text/javascript')
    else:
        route.abort()


def save(name, data):
    prefix = 'data:image/webp;base64,'
    if not data.startswith(prefix):
        raise RuntimeError('Chromium could not encode WebP')
    (OUT / f'{name}.webp').write_bytes(b64decode(data[len(prefix):]))
    print(name, flush=True)


def render():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(device_scale_factor=1)
        page.route('**/*', serve)
        page.goto('http://studforge.test/')
        page.evaluate("""async () => {
          const { createScene } = await import('/src/app/studforge/scene.js');
          window.canvas = document.querySelector('canvas');
          canvas.style.width = '850px';
          window.art = createScene(canvas);
          art.resize();
        }""")
        frames = list(map(int, sys.argv[1:])) or range(18)
        if 15 in frames:
            save('stand', page.evaluate("""() => {
              canvas.style.width = '1084px';
              art.resize();
              art.renderStand();
              const data = canvas.toDataURL('image/webp', .91);
              canvas.style.width = '850px';
              art.resize();
              return data;
            }"""))
        for frame in frames:
            save(frame, page.evaluate("""frame => {
              art.draw(frame);
              return canvas.toDataURL('image/webp', .91);
            }""", frame))
        page.evaluate("""() => {
          canvas.style.width = '270px';
          art.resize();
          window.strip = document.createElement('canvas');
          strip.width = 360 * 5;
          strip.height = 360 * 3;
        }""")
        for row in frames:
            if row == 17:
                continue
            save(f'journey-{row}', page.evaluate("""row => {
              const ctx = strip.getContext('2d');
              ctx.clearRect(0, 0, strip.width, strip.height);
              for (let k = 0; k < 15; k++) {
                art.draw(row + (k+1)/16);
                ctx.drawImage(canvas, (k%5)*360, Math.floor(k/5)*360, 360, 360);
              }
              return strip.toDataURL('image/webp', .81);
            }""", row))
        browser.close()


if __name__ == '__main__':
    render()
