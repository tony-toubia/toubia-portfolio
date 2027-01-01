'use client';

import { useEffect, useRef, useState } from 'react';
import { atLineup, storyProgress, nextPose } from './scroll';
import { players, clubFrame, chapterStart, gridironFrame, kitArt } from './gridiron-story';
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
    text: 'Drag the car to turn it. Slide to pull the bricks apart, then fit them back together.',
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
    text: 'Try a new roof color on this seaside castle. Unlock AI design with a designer password to turn your own idea or photo into a build.',
  },
  {
    name: 'Building guide',
    title: 'One brick\nat a time.',
    text: 'Build the castle from the ground up. Scrub through the layers and rotate it to see where each brick goes.',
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
    text: 'Name a reward for a hard-to-find piece, a set or a custom build. Invite builders to make an offer.',
  },
  {
    name: 'Marketplace  /  Match',
    title: 'Your spare.\nTheir missing\npiece.',
    text: 'Match a spare brick with a builder who needs it. Help them finish the race car.',
  },
  {
    name: 'Custom 3D printing',
    title: 'Make the\nmissing part.',
    text: 'Turn a 2 × 4 brick into a camera base. Explore this mount concept at GoPro HERO13 Black scale, then design your own.',
    print: 'camera mount',
  },
  {
    name: 'Custom printing  /  Fan concept',
    title: 'Bring game\nday home.',
    text: 'Snap custom bricks onto your build. Each resin figure has a 2 × 4 base. The 3D-printed helmet fits a hinged 2 × 2 platform.',
    print: 'stadium display',
  },
  ...players.map((p) => ({
    name: 'KC Gridiron / ' + p.name,
    title: p.first + '\n' + p.name,
    text: p.text,
    detail: undefined,
    print: undefined,
  })),
  {
    name: 'Schools & nonprofit clubs',
    title: 'One bin.\nA whole club.',
    text: 'Brick Club is free for schools and nonprofit clubs. Scan a bin, find rare pieces and see what your teams can build together. No student accounts needed.',
  },
  {
    name: 'Start building',
    title: 'What will\nyou build?',
    text: 'Explore the kit library and play in 3D for free. No account needed.',
  },
];

const market = '/studforge/app?market=browse';
const roofs = ['Blue', 'Red', 'Green'] as const;
const destinations = new Map([
  ['#rocket', 1],
  ['#explore', 6],
  ['#vault', 7],
  ['#design', 8],
  ['#guide', 9],
  ['#camera', 14],
  ['#helmet', 15],
  ['#gridiron', players[0].frame],
  ...players.map((p): [string, number] => ['#' + p.id, p.frame]),
  ['#clubs', clubFrame],
  ['#business', clubFrame + 1],
]);
type Demo = {
  frame: number;
  yaw: number;
  pitch: number;
  explode: number;
  step: number;
  roof: number;
  hinge?: number;
  fullStand?: boolean;
};
const last = chapters.length + words.length - 2;
const positionOf = (chapter: number) => (chapter === 0 ? 0 : chapter + words.length - 1);
const storyImage = (index: number, sheet = false) =>
  '/studforge/story/' + (sheet ? 'journey-' : '') + index + '.webp' + (index >= 15 ? '?v=2' : '');
const sheetPosition = (tile: number) => (tile % 5) * 25 + '% ' + Math.floor(tile / 5) * 50 + '%';
const pad = (n: number) => String(n).padStart(2, '0');

function printInquiry(example: string) {
  return '/studforge/parts-lab?shape=' + (example === 'camera mount' ? 'Bracket' : 'Stand');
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

// The stand stays in the scene. Only the still resin artwork and labels
// are layered over its final pose, in the same 600-unit camera frame.
function DisplayStudy() {
  return (
    <svg
      className={styles.lineup}
      viewBox="0 0 600 600"
      role="img"
      aria-label="Chiefs fan concept. A printed helmet snaps onto a hinged mount. Resin figures of Patrick Mahomes, Travis Kelce and Kenneth Walker snap onto stepped brick towers."
    >
      {[
        [306.5, 262, 382],
        [413.8, 313, 1084],
        [521.1, 356, 1799],
      ].map(([x, y, center]) => (
        <svg
          key={center}
          x={x - 52}
          y={y - 134}
          width="104"
          height="134"
          viewBox={`${center - 268} 13 536 690`}
          overflow="hidden"
        >
          <image href="/studforge/story/arrowhead-display.webp" width="2172" height="724" />
        </svg>
      ))}
      <g fill="#fff">
        <text x="22" y="152" transform="rotate(-5 22 152)">
          3D-printed helmet
        </text>
        <text x="392" y="114" transform="rotate(4 392 114)">
          Resin figures
        </text>
      </g>
      <path
        className={styles.sketch}
        d="M24 163Q112 150 231 148M85 170Q61 191 80 225L65 216M80 225L82 209
        M390 133Q371 133 356 149L359 135M356 149L372 148M461 134Q475 155 458 181L456 166M458 181L473 175M523 141Q561 162 555 213L546 199M555 213L565 199"
      />
    </svg>
  );
}

export default function Story() {
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const kitLayer = useRef<HTMLDivElement>(null);
  const flight = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);
  const chapter = Math.max(0, frame - words.length + 1);
  const { name, title, text, detail, print } = chapters[chapter];
  const player = players.find((p) => p.frame === frame);
  const dark = frame >= 5 && frame < last;

  const controls = useRef(new Map<number, Demo>());
  const activeDemo = useRef<(frame: number) => void>(() => {});
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [explode, setExplode] = useState(100);
  const [step, setStep] = useState(14);
  const [roof, setRoof] = useState(0);
  const [no3D, setNo3D] = useState(false);
  const [display, setDisplay] = useState('Lineup');
  const [raised, setRaised] = useState(false);
  const inspecting = display !== 'Lineup' && !no3D;
  const rotatable = [6, 8, 9, 13, 14, 15, clubFrame, last].includes(frame) && !no3D && (frame !== 15 || inspecting);
  function updateDemo(changes: Partial<Omit<Demo, 'frame'>>) {
    const previous = controls.current.get(frame) ?? {
      frame,
      yaw: 0,
      pitch: 0,
      explode: 1,
      step: 14,
      roof: 0,
    };
    controls.current.set(frame, { ...previous, ...changes });
    activeDemo.current(frame);
  }
  function rotate(dx: number, dy: number) {
    const previous = controls.current.get(frame);
    updateDemo({
      yaw: ((previous?.yaw || 0) + dx * 0.012) % (Math.PI * 2),
      pitch: Math.max(-1.35, Math.min(1.35, (previous?.pitch || 0) + dy * 0.009)),
    });
  }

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
    const kits = new Map<string, HTMLImageElement>();
    const layer = kitLayer.current!;
    function fetchImage(src: string) {
      const image = new Image();
      image.onerror = image.onload = () => {
        if (active) schedule();
      };
      image.src = src;
      return image;
    }
    function load(cache: Map<number, HTMLImageElement>, index: number) {
      if (!cache.has(index)) cache.set(index, fetchImage(storyImage(index, cache === sheets)));
    }
    // Stage only the nearby kits. Loading the full builder is deferred to the link.
    function prepareKit(position: number) {
      if (position < players[0].frame - 1.2 || position > clubFrame + 0.2) {
        kits.clear();
        if (layer.hidden) layer.style.backgroundImage = '';
        return true;
      }
      for (const p of players) {
        if (Math.abs(position - p.frame) > 1.2) continue;
        for (const sheet of motion.matches ? [false] : [false, true]) {
          const url = kitArt(p.id, sheet);
          if (!kits.has(url)) kits.set(url, fetchImage(url));
        }
      }
      const kit = gridironFrame(position);
      return !kit || kits.get(kitArt(kit.player.id, kit.tile < 15))?.complete;
    }
    function showKit(position: number) {
      const kit = gridironFrame(position);
      layer.hidden = !kit;
      if (!kit) return;
      const { id } = kit.player;
      const atlas = kits.get(kitArt(id, true));
      if (kit.tile < 15 && !atlas?.complete) {
        layer.hidden = true;
        return;
      }
      const sheet = kit.tile < 15 && atlas?.naturalWidth;
      layer.style.backgroundImage = 'url(' + kitArt(id, !!sheet) + ')';
      layer.style.backgroundSize = sheet ? '500% 300%' : '100% 100%';
      layer.style.backgroundPosition = sheet ? sheetPosition(kit.tile) : 'center';
    }
    function lightweight() {
      lowPower = true;
      setReady(false);
      schedule();
    }
    // Preload before advancing. Don't put the completed chapter over an
    // unfinished build while its transition sheet is still downloading.
    function prepareFrame(progress: number) {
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
      const frame = column >= 0 && column < 15 ? atlas : posters.get(Math.round(progress));
      return !!frame?.complete;
    }
    function flightFrame(progress: number) {
      const row = Math.floor(progress);
      const column = Math.round((progress - row) * 16) - 1;
      const atlas = sheets.get(row);
      if (column >= 0 && column < 15 && atlas?.naturalWidth) {
        strip.style.backgroundImage = 'url(' + atlas.src + ')';
        strip.style.backgroundPosition = sheetPosition(column);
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
      const aligned = atLineup(progress);
      root.toggleAttribute('data-lineup', aligned);
      // Returning to the stand should build the lineup even after a close-up.
      if (!aligned && controls.current.delete(15)) {
        setDisplay('Lineup');
        setRaised(false);
      }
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
    // A static story on reduced-motion or software rendering still supports
    // hands-on inspection. Load the cheaper scene only after direct input.
    let loading = false;
    activeDemo.current = (chapterFrame) => {
      if (!active) return;
      if (Math.abs(target - chapterFrame) > 0.001 || Math.abs(progress - chapterFrame) > 0.001) {
        root.scrollTo({
          top: (chapterFrame * (root.scrollHeight - root.clientHeight)) / last,
          behavior: 'instant',
        });
        target = progress = chapterFrame;
      }
      schedule();
      if (scene || loading) return;
      loading = true;
      void import('./scene')
        .then(({ createScene }) => {
          if (!active || scene) return;
          scene = createScene(surface, true);
          scene.resize();
          schedule();
        })
        .catch(() => {
          if (active) setNo3D(true);
        })
        .finally(() => {
          loading = false;
        });
    };
    let tilt = 0;
    const render = (time: number) => {
      // Keep the same damping on both fast phones and lower frame-rate displays.
      const amount = 1 - Math.exp(-Math.min(90, time - lastTime) / 44);
      lastTime = time;
      raf = 0;
      const approach = (a: number, b: number) =>
        motion.matches || Math.abs(b - a) < 0.002 ? b : a + (b - a) * amount;
      const next = motion.matches ? target : nextPose(progress, target, amount);
      const kitReady = prepareKit(motion.matches ? Math.round(next) : next);
      const sceneReady = motion.matches || (!lowPower && scene) || prepareFrame(next);
      const waiting = !motion.matches && (!sceneReady || !kitReady);
      if (!waiting) progress = next;
      x = approach(x, mx);
      y = approach(y, my);
      stage(motion.matches ? Math.round(progress) : progress);
      const still = motion.matches || lowPower;
      const position = motion.matches ? Math.round(progress) : progress;
      showKit(position);
      const demo = controls.current.get(Math.round(position));
      const desired = demo?.hinge ?? 0;
      tilt = demo?.frame === 15 ? approach(tilt, desired) : 0;
      const interactive =
        demo && (demo.frame === 15 ? atLineup(position) : Math.abs(position - demo.frame) <= 0.22);
      if (scene && (!still || interactive)) {
        try {
          scene.draw(position, x, y, demo?.frame === 15 ? { ...demo, hinge: tilt } : demo);
          strip.hidden = true;
          setReady(true);
        } catch (error) {
          // A failed draw must never leave a previous kit under the new heading.
          console.error('Could not draw StudForge story', error);
          scene.dispose();
          scene = undefined;
          controls.current.clear();
          setNo3D(true);
          lightweight();
        }
      } else {
        setReady(false);
        if (!motion.matches) flightFrame(position);
      }
      if ((!waiting && progress !== target) || x !== mx || y !== my || tilt !== desired) schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(render);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let touched = false;
    let jumpRequested = true;
    const scroll = (settled = false) => {
      const raw = Math.min(
        last,
        Math.max(0, (root.scrollTop * last) / Math.max(1, root.scrollHeight - root.clientHeight)),
      );
      target = storyProgress(raw, settled);
      if (!settled) {
        clearTimeout(timer);
        if (!('onscrollend' in root))
          timer = setTimeout(() => {
            if (!touched) scroll(true);
          }, 160);
      }
      if (jumpRequested) {
        progress = chapterStart(target, motion.matches);
        jumpRequested = false;
      }
      schedule();
    };
    const onScroll = () => scroll(false);
    const settle = () => {
      if (!touched) scroll(true);
    };
    const hold = () => {
      touched = true;
      clearTimeout(timer);
    };
    const release = () => {
      touched = false;
      clearTimeout(timer);
      if (!('onscrollend' in root)) timer = setTimeout(settle, 160);
    };
    const resize = () => {
      scene?.resize();
      scroll();
    };
    const pointer = (event: PointerEvent) => {
      if (!scene || lowPower || drag.current || event.pointerType !== 'mouse' || motion.matches) return;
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
        strip.hidden = true;
        setReady(true);
        schedule();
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
    root.addEventListener('scroll', onScroll, { passive: true });
    root.addEventListener('scrollend', settle);
    root.addEventListener('touchstart', hold, { passive: true });
    root.addEventListener('touchend', release);
    root.addEventListener('touchcancel', release);
    root.addEventListener('pointermove', pointer);
    motion.addEventListener('change', start);
    const openChapter = () => {
      const anchor = destinations.get(window.location.hash);
      if (anchor !== undefined) {
        jumpRequested = true;
        root.scrollTop = (anchor * (root.scrollHeight - root.clientHeight)) / last;
        scroll();
      }
    };
    const navigate = () => {
      jumpRequested = true;
    };
    root.addEventListener('chapterjump', navigate);
    window.addEventListener('hashchange', openChapter);
    openChapter();
    scroll();
    void start();
    return () => {
      active = false;
      root.removeEventListener('chapterjump', navigate);
      window.removeEventListener('hashchange', openChapter);
      cancelAnimationFrame(raf);
      sheets.clear();
      posters.clear();
      kits.clear();
      observer.disconnect();
      document.removeEventListener('keydown', keyboard);
      clearTimeout(timer);
      activeDemo.current = () => {};
      root.removeEventListener('scroll', onScroll);
      root.removeEventListener('scrollend', settle);
      root.removeEventListener('touchstart', hold);
      root.removeEventListener('touchend', release);
      root.removeEventListener('touchcancel', release);
      root.removeEventListener('pointermove', pointer);
      motion.removeEventListener('change', start);
      surface.removeEventListener('webglcontextlost', lost);
      surface.removeEventListener('webglcontextrestored', restored);
      scene?.dispose();
    };
  }, []);

  function jump(to: number) {
    const root = container.current!;
    if (Math.abs(frame - to) > 1) root.dispatchEvent(new Event('chapterjump'));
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
        <div className={styles.stage} data-dark={dark} data-scene={frame} data-kit={player?.id}>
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
            <a className={styles.partsLab} href="/studforge/parts-lab">
              Parts Lab
            </a>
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
                style={{ backgroundImage: 'url(' + storyImage(frame) + ')' }}
              />
            )}
            <div hidden aria-hidden="true" className={styles.flight} ref={flight} />
            {frame === 7 && <div className={styles.scanner} />}
            <MarketExample frame={frame} />
            {rotatable && (
              <div
                className={styles.grab}
                role="group"
                aria-label="Rotate model with the arrow keys or drag"
                tabIndex={0}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !event.isPrimary) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
                }}
                onPointerMove={(event) => {
                  const last = drag.current;
                  if (!last || last.id !== event.pointerId || !event.currentTarget.hasPointerCapture(last.id))
                    return;
                  const dx = event.clientX - last.x,
                    dy = event.clientY - last.y;
                  if (event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return;
                  if (!dx && !dy) return;
                  rotate(dx, event.pointerType === 'touch' ? 0 : dy);
                  last.x = event.clientX;
                  last.y = event.clientY;
                }}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                onKeyDown={(event) => {
                  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                  event.preventDefault();
                  rotate(
                    event.key === 'ArrowLeft' ? -24 : event.key === 'ArrowRight' ? 24 : 0,
                    event.key === 'ArrowUp' ? -24 : event.key === 'ArrowDown' ? 24 : 0,
                  );
                }}
              >
                {frame !== 15 && <span>↔ Drag to rotate</span>}
              </div>
            )}
            {frame === 15 && inspecting && (
              <div className={styles.inspectTools}>
                <span>↔ Drag to rotate</span>
                <button
                  className={styles.tilt}
                  onClick={() => {
                    updateDemo({ hinge: raised ? 0 : 22.5 });
                    setRaised(!raised);
                  }}
                >
                  {raised ? 'Lower helmet' : 'Tilt helmet'} <span>{raised ? '↘ 0°' : '↗ 22.5°'}</span>
                </button>
              </div>
            )}
            {frame === 15 && !inspecting && <DisplayStudy />}
            <div hidden aria-hidden="true" ref={kitLayer} className={styles.kitArt} />
            {player && (
              <a
                className={styles.openKit}
                href={player.href}
                aria-label={`Open ${player.first} ${player.name} in the 3D builder`}
              />
            )}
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
                  {pad(chapter + 1)} &nbsp; / &nbsp;{' '}
                  {player ? `KC Gridiron / #${player.number} · ${player.pose}` : name}
                </div>
                <h2>{title}</h2>
              </>
            )}
            <p>
              {frame === 15 && inspecting && display === '3D stand'
                ? 'Rotate the stand to see how the towers share a base. Each black 2 × 4 cap snaps onto eight studs.'
                : frame === 15 && inspecting
                  ? 'Tilt the helmet one click or drag to see how its 2 × 2 mount attaches to the tower.'
                  : no3D && frame === 8
                    ? 'Unlock AI design with a designer password to turn your own idea or photo into a build.'
                    : no3D && (frame === 6 || frame === 9)
                      ? 'Explore the parts of a kit and follow its illustrated building guide.'
                      : text}
            </p>
            {detail && (
              <div className={styles.detail}>
                <small>Example</small>
                {detail}
              </div>
            )}
            {frame === 7 && (
              <a className={styles.action} href="/studforge/app?inventory=scan">
                Scan loose pieces <Arrow />
              </a>
            )}
            {player && (
              <>
                <div className={styles.switcher} role="group" aria-label="Choose a player">
                  {players.map((p) => (
                    <button key={p.id} aria-pressed={p.id === player.id} onClick={() => jump(p.frame)}>
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className={styles.finish}>
                  <a className={styles.open} href={player.href}>
                    Open 3D build <Arrow />
                  </a>
                  <span className={styles.stats}>{player.count} pieces · 12 joints</span>
                </div>
              </>
            )}
            {frame === clubFrame && (
              <div className={styles.finish}>
                <a className={styles.open} href="/studforge/clubs">
                  Open Brick Club <Arrow />
                </a>
              </div>
            )}
            {frame === 8 && !no3D && (
              <div className={styles.switcher} role="group" aria-label="Castle roof color">
                {roofs.map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={i === roof}
                    onClick={() => {
                      setRoof(i);
                      updateDemo({ roof: i });
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            {(frame === 6 || frame === 9) && !no3D && (
              <div className={styles.demo}>
                <label htmlFor="story-range">
                  {frame === 6 ? 'Explode' : 'Build step'}
                  <output>{frame === 6 ? explode + '%' : step + ' / 14'}</output>
                </label>
                <input
                  id="story-range"
                  type="range"
                  min={frame === 6 ? 0 : 1}
                  max={frame === 6 ? 100 : 14}
                  value={frame === 6 ? explode : step}
                  aria-valuetext={frame === 6 ? explode + '% exploded' : 'Step ' + step + ' of 14'}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber;
                    if (frame === 6) {
                      setExplode(value);
                      updateDemo({ explode: value / 100 });
                    } else {
                      setStep(value);
                      updateDemo({ step: value });
                    }
                  }}
                />
                <div>
                  <button
                    onClick={() => {
                      if (frame === 6) {
                        setExplode(0);
                        updateDemo({ explode: 0 });
                      } else {
                        setStep(1);
                        updateDemo({ step: 1 });
                      }
                    }}
                  >
                    {frame === 6 ? 'Assemble' : 'Start'}
                  </button>
                  <button
                    onClick={() => {
                      if (frame === 6) {
                        setExplode(100);
                        updateDemo({ explode: 1 });
                      } else {
                        setStep(14);
                        updateDemo({ step: 14 });
                      }
                    }}
                  >
                    {frame === 6 ? 'Pull apart' : 'Finish'}
                  </button>
                </div>
              </div>
            )}
            {frame === 15 && !no3D && (
              <div className={styles.switcher} role="group" aria-label="Display views">
                {['Lineup', '3D stand', '3D helmet'].map((mode) => (
                  <button
                    key={mode}
                    aria-pressed={display === mode}
                    onClick={() => {
                      if (mode === display) return;
                      setDisplay(mode);
                      if (mode === 'Lineup') {
                        setRaised(false);
                        controls.current.delete(15);
                        activeDemo.current(15);
                      } else updateDemo({ hinge: raised ? 22.5 : 0, fullStand: mode === '3D stand' });
                    }}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            )}
            {print && (
              <a className={styles.action} href={printInquiry(print)}>
                Design a part <Arrow />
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
              <div className={styles.audiences}>
                <a href="/studforge/clubs">Brick Club ↗</a>
                <a href="mailto:tony@tonytoubia.com?subject=StudForge%20project%20estimate">
                  For businesses ↗
                </a>
              </div>
            ) : (
              <button className={styles.next} onClick={() => jump(frame + 1)}>
                <span>
                  <Arrow down />
                </span>{' '}
                {chapter === 0
                  ? 'Scroll to build'
                  : frame === 15
                    ? 'Meet the players'
                    : player && frame + 1 < clubFrame
                      ? 'Next player'
                      : frame + 1 === clubFrame
                        ? 'Brick Club'
                        : 'Next chapter'}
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
              <a href="/studforge/clubs">
                Brick Club <Arrow />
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
