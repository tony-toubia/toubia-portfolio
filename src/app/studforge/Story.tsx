'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './story.module.css';

const words = ['race car', 'rocket', 'robot', 'castle', 'plane', 'magic'];
const chapters = [
  {
    name: 'The brick bin',
    title: '',
    text: 'Explore 3D kits, design with AI, and trade bricks with other builders.',
  },
  {
    name: '3D explorer',
    title: 'Take it\napart.',
    text: 'Open a kit, spin it around and pull the pieces apart in 3D. See how every brick fits before you start.',
  },
  {
    name: 'My Brick Vault',
    title: 'What’s in\nyour bin?',
    text: 'Scan loose pieces with your camera or add sets you own. Your Brick Vault shows how close you are to your next build.',
    detail: '84% of this kit in your vault',
  },
  {
    name: 'AI designer',
    title: 'Dream it up.',
    text: 'Describe an idea, add a reference photo and choose a 3D design to build. AI design requires a designer password.',
    detail: '“A seaside castle with a tall watchtower and blue roofs.”',
  },
  {
    name: 'Building guide',
    title: 'One brick\nat a time.',
    text: 'Follow the build in 3D, step by step. Rotate the model or go back a step whenever you need a closer look.',
    detail: 'Step 12 of 14  ·  Add the roof',
  },
  {
    name: 'Marketplace  /  Buy',
    title: 'So close.',
    text: 'Compare a kit with your collection. Find the missing pieces from other builders, or shop complete and partial sets.',
  },
  {
    name: 'Marketplace  /  Sell',
    title: 'Spare bricks?\nSomeone’s\nlooking.',
    text: 'List loose bricks, bundles or whole sets. See which pieces in your collection match another builder’s request.',
  },
  {
    name: 'Bounty board',
    title: 'Put a bounty\non it.',
    text: 'Name a reward for a hard-to-find piece, a set or a custom build. Other builders can offer a match.',
  },
  {
    name: 'Marketplace  /  Match',
    title: 'Your spare.\nTheir missing\npiece.',
    text: 'One builder clears space in their bin. Another finally finishes that race car.',
  },
  {
    name: 'Custom 3D printing',
    title: 'What if it\ndoesn’t exist?',
    text: 'We’re developing a custom 3D printing service. The orange mount shows how a tiny action camera could clip onto a 2 × 4 brick.',
    print: 'camera mount',
  },
  {
    name: 'Custom resin printing',
    title: 'Meet the\nQuarterquack.',
    text: 'A mascot for your stadium? We could print this duck in resin, with four sockets on the back of its helmet to snap onto the stands.',
    print: 'helmeted duck',
  },
  {
    name: 'Start building',
    title: 'What will\nyou build?',
    text: 'Explore the kit library and play in 3D for free. No account needed.',
  },
];

const market = '/studforge/app?market=browse';
const last = chapters.length + words.length - 2;
const positionOf = (chapter: number) => (chapter === 0 ? 0 : chapter + words.length - 1);
const pad = (n: number) => String(n).padStart(2, '0');

function printInquiry(example: string) {
  const subject = 'StudForge custom print inquiry';
  const body = `Hi Tony, I saw the ${example} on StudForge and would like to discuss a custom print.\r\n\r\nMy idea: \r\nHow it should attach: \r\nApproximate size: `;
  return `mailto:tony@tonytoubia.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function MarketExample({ frame }: { frame: number }) {
  if (frame === 13)
    return (
      <div className={styles.labels}>
        <span>Buyer</span>
        <span>Seller</span>
      </div>
    );
  if (frame < 10 || frame > 12) return null;
  return (
    <div className={styles.receipt} key={frame}>
      {frame === 10 && (
        <>
          <span className={styles.ring}>94%</span>
          <div>
            <small>Example kit match</small>
            <strong>18 pieces missing</strong>
            <span>287 of 305 in your vault</span>
          </div>
          <b>$12.40</b>
        </>
      )}
      {frame === 11 && (
        <>
          <div>
            <small>Example seller match</small>
            <strong>34 bricks wanted</strong>
            <span>6 requests match your bin</span>
          </div>
          <b>
            $47<small>Est. value</small>
          </b>
        </>
      )}
      {frame === 12 && (
        <>
          <div>
            <small>Example bounty</small>
            <strong>Blue 2 × 4 brick</strong>
            <span>Wanted in new condition</span>
          </div>
          <b>
            $5<small>● Open</small>
          </b>
        </>
      )}
    </div>
  );
}

function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={down ? 'M12 3v18m-8-8 8 8 8-8' : 'M5 19 19 5M5 5h14v14'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Story() {
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flight = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);
  const chapter = Math.max(0, frame - words.length + 1);
  const { name, title, text, detail, print } = chapters[chapter];
  const dark = frame >= 5 && frame < last;

  useEffect(() => {
    const root = container.current!,
      surface = canvas.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = true,
      raf = 0,
      progress = 0,
      target = 0,
      x = 0,
      y = 0,
      mx = 0,
      my = 0;
    let lastTime = 0,
      lowPower = false;
    const strip = flight.current!;
    const sheets = new Map<number, HTMLImageElement>();
    const posters = new Map<number, HTMLImageElement>();
    function load(cache: Map<number, HTMLImageElement>, index: number) {
      if (cache.has(index)) return;
      const image = new Image();
      cache.set(index, image);
      image.onload = () => {
        if (active) schedule();
      };
      image.src = '/studforge/story/' + (cache === sheets ? 'journey-' : '') + index + '.webp';
    }
    function lightweight() {
      lowPower = true;
      setReady(false);
      schedule();
    }
    // Only keep the neighboring transitions decoded. On a slow connection
    // leave the full-sized chapter image in place until its sheet arrives.
    function flightFrame() {
      const row = Math.floor(progress);
      const column = Math.round((progress - row) * 16) - 1;
      for (const cache of [sheets, posters]) {
        for (const i of cache.keys()) if (i < row - 1 || i > row + 1) cache.delete(i);
      }
      load(posters, row);
      if (row < last) load(posters, row + 1);
      if (row > 0) load(posters, row - 1);
      if (!motion.matches) {
        if (row < last) load(sheets, row);
        if (row > 0) load(sheets, row - 1);
        if (row + 1 < last && progress - row > 0.3) load(sheets, row + 1);
      }
      const atlas = sheets.get(row);
      if (!motion.matches && column >= 0 && column < 15 && atlas?.naturalWidth) {
        strip.style.backgroundImage = 'url(' + atlas.src + ')';
        strip.style.backgroundPosition = (column % 5) * 25 + '% ' + Math.floor(column / 5) * 50 + '%';
        strip.hidden = false;
      } else strip.hidden = true;
    }
    const smooth = (p: number) => {
      const t = Math.max(0, Math.min(1, p));
      return t * t * (3 - 2 * t);
    };
    let painted = -1;
    function stage(progress: number) {
      if (painted === progress) return;
      painted = progress;
      const current = Math.round(progress);
      setFrame(current);
      const distance = Math.abs(current - progress);
      const change = smooth((distance - 0.26) / 0.24);
      // Keep dusk through the exchange, then let the harbor emerge in daylight.
      const dusk = smooth((progress - 4.17) / 0.66) * (1 - smooth((progress - (last - 0.83)) / 0.66));
      root.style.setProperty('--dusk', String(dusk));
      if (dusk > 0) root.style.setProperty('--glow', 64 + 10 * Math.sin(progress * 1.35) + '%');
      root.style.setProperty('--read', String(1 - change * 0.16));
      root.style.setProperty('--lift', (current < progress ? -1 : 1) * change * 5 + 'px');
      root.style.setProperty('--reveal', String(1 - smooth((distance - 0.16) / 0.27)));
      root.style.setProperty('--meter', ((progress + 1) / (last + 1)) * 100 + '%');
    }
    let scene: ReturnType<typeof import('./scene').createScene> | undefined;
    const render = (time: number) => {
      // Keep the same damping on both fast phones and lower frame-rate displays.
      const amount = 1 - Math.exp(-Math.min(100, time - lastTime) / 62);
      lastTime = time;
      raf = 0;
      const approach = (a: number, b: number) =>
        motion.matches || Math.abs(b - a) < 0.002 ? b : a + (b - a) * amount;
      progress = approach(progress, target);
      x = approach(x, mx);
      y = approach(y, my);
      stage(motion.matches ? Math.round(progress) : progress);
      if (lowPower) flightFrame();
      else if (scene && !motion.matches) scene.draw(progress, x, y);
      if (progress !== target || x !== mx || y !== my) schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(render);
    };
    const scroll = () => {
      const raw = Math.min(
        last,
        Math.max(0, (root.scrollTop * last) / Math.max(1, root.scrollHeight - root.clientHeight)),
      );
      // A small rest around each build makes it easy to inspect. No timeout
      // or scroll hijack: stopping anywhere in a flight preserves that pose.
      const fraction = raw % 1;
      target = Math.floor(raw) + Math.min(1, Math.max(0, (fraction - 0.055) / 0.89));
      if ((!scene && !lowPower) || Math.abs(target - progress) > 2) progress = target;
      schedule();
    };
    const resize = () => {
      scene?.resize();
      scroll();
    };
    const pointer = (event: PointerEvent) => {
      if (!scene || event.pointerType !== 'mouse' || motion.matches) return;
      mx = (event.clientX / innerWidth) * 2 - 1;
      my = (event.clientY / innerHeight) * 2 - 1;
      schedule();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      lightweight();
    };
    const restored = () => {
      if (scene) {
        lowPower = false;
        strip.hidden = true;
        resize();
        setReady(!motion.matches);
      }
    };
    const start = async () => {
      schedule();
      if (motion.matches) {
        sheets.clear();
        strip.hidden = true;
        setReady(false);
        return;
      }
      if (lowPower) return;
      try {
        // Never run a full shadow pass on a software rasterizer.
        const gl = surface.getContext('webgl2', {
          alpha: true,
          antialias: true,
          powerPreference: 'low-power',
          failIfMajorPerformanceCaveat: true,
        });
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        if (
          !gl ||
          (info &&
            /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
        ) {
          lightweight();
          return;
        }
        const { createScene } = await import('./scene');
        if (!active || motion.matches) return;
        scene ??= createScene(surface);
        scene.resize();
        scene.draw(progress);
        setReady(true);
      } catch {
        // Static renders share the same camera and poses when WebGL is unavailable.
        scene?.dispose();
        scene = undefined;
        lightweight();
      }
    };
    // The portfolio shell has a fixed body. Route initial keyboard scrolls
    // into this page until a control or the scroll region has focus.
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.target !== document.body ||
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      const unit = (root.scrollHeight - root.clientHeight) / last;
      const keys: Record<string, number> = {
        ArrowDown: 60,
        ArrowUp: -60,
        PageDown: unit,
        PageUp: -unit,
        Home: -root.scrollHeight,
        End: root.scrollHeight,
        ' ': event.shiftKey ? -unit : unit,
      };
      if (!Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      root.scrollBy({ top: keys[event.key], behavior: motion.matches ? 'instant' : 'smooth' });
    };
    document.addEventListener('keydown', keyboard);
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    observer.observe(surface);
    surface.addEventListener('webglcontextlost', lost);
    surface.addEventListener('webglcontextrestored', restored);
    root.addEventListener('scroll', scroll, { passive: true });
    root.addEventListener('pointermove', pointer);
    motion.addEventListener('change', start);
    scroll();
    void start();
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      sheets.clear();
      posters.clear();
      observer.disconnect();
      document.removeEventListener('keydown', keyboard);
      root.removeEventListener('scroll', scroll);
      root.removeEventListener('pointermove', pointer);
      motion.removeEventListener('change', start);
      surface.removeEventListener('webglcontextlost', lost);
      surface.removeEventListener('webglcontextrestored', restored);
      scene?.dispose();
    };
  }, []);

  function jump(to: number) {
    const root = container.current!;
    const top = ((root.scrollHeight - root.clientHeight) * to) / last;
    root.scrollTo({
      top,
      behavior:
        Math.abs(frame - to) > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
    });
  }

  return (
    <main ref={container} className={styles.story} tabIndex={0} aria-label="Discover StudForge">
      <noscript>
        <style>
          {'.' + styles.track + '{height:100%!important} .' + styles.bottom + '{display:none!important}'}
        </style>
      </noscript>
      <div className={styles.track} style={{ height: 100 + last * 72 + '%' }}>
        <div className={styles.stage} data-dark={dark} data-scene={frame}>
          <header className={styles.top}>
            <button className={styles.logo} onClick={() => jump(0)} aria-label="StudForge, back to start">
              <span aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
              StudForge
            </button>
            <a className={styles.open} href="/studforge/app">
              Open app <Arrow />
            </a>
          </header>
          <div className={styles.art}>
            <canvas
              aria-hidden="true"
              ref={canvas}
              className={styles.canvas}
              style={{ opacity: ready ? 1 : 0 }}
            />
            {!ready && (
              <div
                className={styles.poster}
                style={{ backgroundImage: 'url(/studforge/story/' + frame + '.webp)' }}
              />
            )}
            <div hidden aria-hidden="true" className={styles.flight} ref={flight} />
            {frame === 7 && <div className={styles.scanner} />}
            <MarketExample frame={frame} />
          </div>
          <section className={styles.copy} aria-live="polite" aria-atomic="true">
            {chapter === 0 ? (
              <h1>
                There’s{frame < 5 ? ' a' : ''} <em>{words[frame]}</em>{' '}
                <span>
                  in your brick bin<span className={styles.period}>.</span>
                </span>
              </h1>
            ) : (
              <>
                <div className={styles.kicker}>
                  {pad(chapter + 1)} &nbsp; / &nbsp; {name}
                </div>
                <h2>{title}</h2>
              </>
            )}
            <p>{text}</p>
            {detail && (
              <div className={styles.detail}>
                <small>Example</small>
                {detail}
              </div>
            )}
            {print && (
              <a className={styles.action} href={printInquiry(print)}>
                Ask about a custom print <Arrow />
              </a>
            )}
            {frame >= 10 && frame <= 13 && (
              <a className={styles.action} href={market}>
                Explore the marketplace <Arrow />
              </a>
            )}
            {frame === last && (
              <div className={styles.finish}>
                <a className={styles.open} href="/studforge/app">
                  Start building free <Arrow />
                </a>
                <a className={styles.action} href={market}>
                  Explore the marketplace
                </a>
              </div>
            )}
          </section>
          <footer className={styles.bottom}>
            {frame === last ? (
              <a href="mailto:tony@tonytoubia.com?subject=StudForge%20project%20estimate">For businesses ↗</a>
            ) : (
              <button className={styles.next} onClick={() => jump(frame + 1)}>
                <span>
                  <Arrow down />
                </span>{' '}
                {chapter === 0 ? 'Scroll to build' : 'Next chapter'}
              </button>
            )}
            <button
              className={styles.index}
              aria-label="Choose a chapter"
              aria-haspopup="dialog"
              onClick={() => menu.current?.showModal()}
            >
              <span>{pad(chapter + 1)}</span>
              <span className={styles.meter}>
                <span />
              </span>
              <span>{pad(chapters.length)}</span>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M2 2h6.5v6.5H2zm9.5 0H18v6.5h-6.5zM2 11.5h6.5V18H2zm9.5 0H18V18h-6.5z" />
              </svg>
            </button>
          </footer>
          <dialog
            className={styles.menu}
            ref={menu}
            aria-label="Story chapters"
            onClick={(e) => {
              if (e.target === menu.current) menu.current.close();
            }}
          >
            <div>
              <div className={styles.menuTitle}>
                Chapters
                <button aria-label="Close chapters" onClick={() => menu.current?.close()}>
                  ×
                </button>
              </div>
              {chapters.map(({ name }, i) => (
                <button
                  key={name}
                  aria-current={i === chapter ? 'step' : undefined}
                  onClick={() => {
                    menu.current?.close();
                    jump(positionOf(i));
                  }}
                >
                  <span>{pad(i + 1)}</span>
                  {name}
                </button>
              ))}
              <a href={market}>
                Marketplace <Arrow />
              </a>
              <a href="mailto:tony@tonytoubia.com?subject=StudForge%20project%20estimate">
                For businesses <Arrow />
              </a>
            </div>
          </dialog>
        </div>
      </div>
    </main>
  );
}
