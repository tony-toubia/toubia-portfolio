'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { storyProgress, nextPose } from './scroll';
import { scenes, lastScene, storyPosition, nearbyArt, anchors, moved } from './stops';
import { burstTime, pieceInfo } from './hero';
import { track } from './track';
import Arrow from './Arrow';
import SiteNav from './SiteNav';
import styles from './story.module.css';

type Demo = {
  frame: number;
  yaw: number;
  pitch: number;
  explode: number;
  step: number;
  roof: number;
  missing?: number;
  found?: boolean;
  focus?: number;
};
type Hero = 'whole' | 'open' | 'short' | 'found';
type Brick = { name: string; color: string; price: number };
type Scene = ReturnType<typeof import('./scene').createScene>;

const copy = [
  null,
  {
    title: 'What’s in\nyour bin?',
    text: 'Name a set you own or point your camera at a tray of loose bricks. Your Vault keeps count.',
  },
  {
    title: 'See exactly\nwhat’s missing.',
    text: 'StudForge checks a kit against your Vault, brick by brick. What you own stays solid. What you need glows.',
  },
  {
    title: 'Your spare.\nTheir missing\npiece.',
    text: 'Get the last few bricks from another builder, or sell the spares that finish someone else’s kit.',
  },
  {
    title: 'One brick\nat a time.',
    text: 'Then build it. Scrub through the steps and turn the model to see where each brick goes.',
  },
];
const steps = 14;
const still = (frame: number) => '/studforge/story/' + frame + '.webp';
const sheet = (frame: number) => '/studforge/story/journey-' + frame + '.webp';
const sheetPosition = (tile: number) => (tile % 5) * 25 + '% ' + Math.floor(tile / 5) * 50 + '%';
const findBrick = '/studforge/marketplace?q=2+x+4+blue';

export default function Story({
  stats,
  children,
}: {
  stats: { pieces: number; layers: number; price: number };
  children: ReactNode;
}) {
  const container = useRef<HTMLElement>(null);
  const trackBox = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flight = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState(0);
  const [past, setPast] = useState(false);
  const [ready, setReady] = useState(false);
  const [no3D, setNo3D] = useState(false);
  const [step, setStep] = useState(steps);
  const [hero, setHero] = useState<Hero>('whole');
  const [brick, setBrick] = useState<Brick | null>(null);
  const frame = scenes[scene].frame;
  const dark = scene > 0 && !past;

  const controls = useRef(new Map<number, Demo>());
  const activeDemo = useRef<(frame: number, direct: boolean) => void>(() => {});
  const view = useRef<Scene | undefined>(undefined);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const motionFrame = useRef(0);
  const focused = useRef(-1);
  const heroTouched = useRef(false);

  const updateDemo = useCallback((at: number, changes: Partial<Omit<Demo, 'frame'>>, direct = true) => {
    const previous = controls.current.get(at) ?? {
      frame: at,
      yaw: 0,
      pitch: 0,
      explode: 0,
      step: steps,
      roof: 0,
    };
    controls.current.set(at, { ...previous, ...changes });
    activeDemo.current(at, direct);
  }, []);

  // Every move starts from wherever the last one stopped, so a second press reverses it.
  const animate = useCallback(
    (key: 'explode' | 'missing', to: number, duration = burstTime, done?: () => void) => {
      cancelAnimationFrame(motionFrame.current);
      const from = controls.current.get(0)?.[key] ?? 0;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        updateDemo(0, { [key]: to });
        done?.();
        return;
      }
      const start = performance.now();
      const time = Math.max(1, duration * Math.abs(to - from));
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / time));
        updateDemo(0, { [key]: from + (to - from) * t }, false);
        if (t < 1) motionFrame.current = requestAnimationFrame(tick);
        else done?.();
      };
      motionFrame.current = requestAnimationFrame(tick);
    },
    [updateDemo],
  );

  function toggleHero() {
    heroTouched.current = true;
    focused.current = -1;
    setBrick(null);
    if (hero === 'open') {
      updateDemo(0, { missing: 1, found: false, focus: -1 });
      setHero('short');
      animate('explode', 0);
    } else {
      updateDemo(0, { missing: 0, found: false, focus: -1 });
      setHero('open');
      animate('explode', 1);
      track('explode', { where: 'home' });
    }
  }
  function foundIt() {
    setHero('found');
    updateDemo(0, { found: true, explode: 0 });
    animate('missing', 0, 620);
  }
  function inspect(event: React.PointerEvent<HTMLElement>) {
    if (hero !== 'open' || !view.current) return;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const hit = view.current.pick(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    );
    if (!hit || hit.index === focused.current) return;
    focused.current = hit.index!;
    setBrick(pieceInfo(hit.part));
    updateDemo(0, { focus: hit.index });
  }
  function rotate(dx: number, dy: number) {
    const previous = controls.current.get(frame);
    if (frame === 0) heroTouched.current = true;
    updateDemo(frame, {
      yaw: ((previous?.yaw || 0) + dx * 0.012) % (Math.PI * 2),
      pitch: Math.max(-1.35, Math.min(1.35, (previous?.pitch || 0) + dy * 0.009)),
    });
  }

  useEffect(() => {
    const root = container.current!,
      surface = canvas.current!,
      strip = flight.current!,
      length = trackBox.current!;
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
    // The story is the track at the top of the page. Sections after it scroll normally.
    const range = () => Math.max(1, length.offsetHeight - root.clientHeight);
    const images = new Map<string, HTMLImageElement>();
    function load(src: string) {
      let image = images.get(src);
      if (!image) {
        image = new Image();
        image.onerror = image.onload = () => {
          if (active) schedule();
        };
        image.src = src;
        images.set(src, image);
      }
      return image;
    }
    function lightweight() {
      lowPower = true;
      setReady(false);
      schedule();
    }
    const tileAt = (position: number) => Math.round((position - Math.floor(position)) * 16) - 1;
    // Preload before advancing. Don't put the completed scene over an
    // unfinished build while its transition sheet is still downloading.
    function prepareFrame(at: number) {
      const { sheets, stills } = nearbyArt(at);
      const wanted = new Set([...stills].map(still));
      if (!motion.matches) for (const n of sheets) wanted.add(sheet(n));
      for (const src of images.keys()) if (!wanted.has(src)) images.delete(src);
      for (const src of wanted) load(src);
      const position = storyPosition(at),
        tile = tileAt(position);
      const image =
        tile >= 0 && tile < 15 ? sheet(Math.floor(position)) : still(scenes[Math.round(at)].frame);
      return !!images.get(image)?.complete;
    }
    function flightFrame(position: number) {
      const tile = tileAt(position);
      const atlas = images.get(sheet(Math.floor(position)));
      if (tile >= 0 && tile < 15 && atlas?.naturalWidth) {
        strip.style.backgroundImage = 'url(' + atlas.src + ')';
        strip.style.backgroundPosition = sheetPosition(tile);
        strip.hidden = false;
      } else strip.hidden = true;
    }
    const smooth = (p: number) => {
      const t = Math.max(0, Math.min(1, p));
      return t * t * (3 - 2 * t);
    };
    let painted = -1;
    function stage(at: number) {
      if (painted === at) return;
      painted = at;
      const current = Math.round(at);
      setScene(current);
      const distance = Math.abs(current - at);
      const change = smooth((distance - 0.26) / 0.24);
      root.style.setProperty('--dusk', String(smooth((at - 0.3) / 0.4)));
      root.style.setProperty('--read', String(1 - change * 0.16));
      root.style.setProperty('--lift', (current < at ? -1 : 1) * change * 5 + 'px');
      root.style.setProperty('--reveal', String(1 - smooth((distance - 0.16) / 0.27)));
    }
    // A static story on reduced-motion or software rendering still supports
    // hands-on inspection. Load the cheaper scene only after direct input.
    let loading = false;
    // Only direct input returns the page to its scene. An animation still
    // finishing after someone scrolls on must not pull them back.
    activeDemo.current = (at, direct) => {
      if (!active) return;
      const stop = scenes.findIndex((s) => s.frame === at);
      if (direct && (Math.abs(target - stop) > 0.001 || Math.abs(progress - stop) > 0.001)) {
        root.scrollTo({ top: (stop * range()) / lastScene, behavior: 'instant' });
        target = progress = stop;
      }
      schedule();
      if (view.current || loading) return;
      loading = true;
      void import('./scene')
        .then(({ createScene }) => {
          if (!active || view.current) return;
          view.current = createScene(surface, true);
          view.current.resize();
          schedule();
        })
        .catch(() => {
          if (active) setNo3D(true);
        })
        .finally(() => {
          loading = false;
        });
    };
    const render = (time: number) => {
      // Keep the same damping on both fast phones and lower frame-rate displays.
      const amount = 1 - Math.exp(-Math.min(90, time - lastTime) / 44);
      lastTime = time;
      raf = 0;
      const approach = (a: number, b: number) =>
        motion.matches || Math.abs(b - a) < 0.002 ? b : a + (b - a) * amount;
      const next = motion.matches ? target : nextPose(progress, target, amount);
      const waiting = !motion.matches && (lowPower || !view.current) && !prepareFrame(next);
      if (!waiting) progress = next;
      x = approach(x, mx);
      y = approach(y, my);
      const at = motion.matches ? Math.round(progress) : progress;
      stage(at);
      const position = storyPosition(at);
      const demo = controls.current.get(scenes[Math.round(at)].frame);
      // The hero holds its own pose. Leaving the scene hands the car back to the story.
      const interactive = demo && Math.abs(at - Math.round(at)) <= (demo.frame === 0 ? 0.12 : 0.22);
      if (view.current && ((!motion.matches && !lowPower) || interactive)) {
        try {
          view.current.draw(position, x, y, demo);
          strip.hidden = true;
          setReady(true);
        } catch (error) {
          // A failed draw must never leave a previous kit under the new heading.
          console.error('Could not draw StudForge story', error);
          view.current.dispose();
          view.current = undefined;
          controls.current.clear();
          setNo3D(true);
          lightweight();
        }
      } else {
        setReady(false);
        if (!motion.matches) flightFrame(position);
      }
      if ((!waiting && progress !== target) || x !== mx || y !== my) schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(render);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let touched = false;
    let jumpRequested = true;
    const scroll = (settled = false) => {
      const travel = range();
      setPast(root.scrollTop > travel + root.clientHeight - 60);
      const raw = Math.min(lastScene, Math.max(0, (root.scrollTop * lastScene) / travel));
      target = storyProgress(raw, settled);
      if (!settled) {
        clearTimeout(timer);
        if (!('onscrollend' in root))
          timer = setTimeout(() => {
            if (!touched) scroll(true);
          }, 160);
      }
      if (jumpRequested) {
        progress = target;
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
      view.current?.resize();
      scroll();
    };
    const pointer = (event: PointerEvent) => {
      if (!view.current || lowPower || drag.current || event.pointerType !== 'mouse' || motion.matches) return;
      mx = (event.clientX / innerWidth) * 2 - 1;
      my = (event.clientY / innerHeight) * 2 - 1;
      schedule();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      lightweight();
    };
    const restored = () => {
      if (!view.current) return;
      lowPower = false;
      strip.hidden = true;
      resize();
      setReady(!motion.matches);
    };
    const start = async () => {
      schedule();
      if (motion.matches) {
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
        view.current ??= createScene(surface);
        view.current.resize();
        view.current.draw(storyPosition(progress));
        strip.hidden = true;
        setReady(true);
        schedule();
        // One small wiggle says the car comes apart. Any input wins over it.
        if (progress === 0 && !heroTouched.current) {
          animate('explode', 0.12, 2600, () => {
            if (!heroTouched.current) animate('explode', 0, 1500);
          });
        }
      } catch {
        // Static renders share the same camera and poses when WebGL is unavailable.
        view.current?.dispose();
        view.current = undefined;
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
      const unit = range() / lastScene;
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
    const openAnchor = () => {
      const { hash } = window.location;
      if (Object.hasOwn(moved, hash)) {
        window.location.replace(moved[hash as keyof typeof moved]);
        return;
      }
      if (!Object.hasOwn(anchors, hash)) return;
      jumpRequested = true;
      root.scrollTop = (anchors[hash as keyof typeof anchors] * range()) / lastScene;
      scroll();
    };
    const navigate = () => {
      jumpRequested = true;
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
    root.addEventListener('scenejump', navigate);
    window.addEventListener('hashchange', openAnchor);
    openAnchor();
    scroll();
    void start();
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(motionFrame.current);
      clearTimeout(timer);
      images.clear();
      observer.disconnect();
      activeDemo.current = () => {};
      document.removeEventListener('keydown', keyboard);
      window.removeEventListener('hashchange', openAnchor);
      root.removeEventListener('scenejump', navigate);
      root.removeEventListener('scroll', onScroll);
      root.removeEventListener('scrollend', settle);
      root.removeEventListener('touchstart', hold);
      root.removeEventListener('touchend', release);
      root.removeEventListener('touchcancel', release);
      root.removeEventListener('pointermove', pointer);
      motion.removeEventListener('change', start);
      surface.removeEventListener('webglcontextlost', lost);
      surface.removeEventListener('webglcontextrestored', restored);
      view.current?.dispose();
      view.current = undefined;
    };
  }, [animate]);

  function jump(to: number) {
    const root = container.current!;
    const far = Math.abs(scene - to) > 1;
    if (far) root.dispatchEvent(new Event('scenejump'));
    root.scrollTo({
      top: ((trackBox.current!.offsetHeight - root.clientHeight) * to) / lastScene,
      behavior: far || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  const text = copy[scene];
  const rotatable = !no3D && (scene === 0 || scene === 3 || scene === 4);
  // Without WebGL the two stills still show the car whole and in pieces.
  const poster = no3D && scene === 0 && hero === 'open' ? 6 : frame;
  return (
    <main ref={container} className={styles.story} tabIndex={0} aria-label="Discover StudForge">
      <noscript>
        <style>{'.' + styles.track + '{height:100%!important}'}</style>
      </noscript>
      <SiteNav dark={dark} />
      <div ref={trackBox} className={styles.track} style={{ height: 100 + lastScene * 78 + '%' }}>
        <div className={styles.stage} data-dark={scene > 0} data-scene={scenes[scene].id}>
          <div className={styles.art}>
            <canvas
              aria-hidden="true"
              ref={canvas}
              className={styles.canvas}
              style={{ opacity: ready ? 1 : 0 }}
            />
            {!ready && (
              <div className={styles.poster} style={{ backgroundImage: 'url(' + still(poster) + ')' }} />
            )}
            <div hidden aria-hidden="true" className={styles.flight} ref={flight} />
            {scene === 1 && <div className={styles.scanner} />}
            {scene === 2 && (
              <div className={styles.receipt}>
                <span className={styles.ring}>94%</span>
                <div>
                  <small>Example</small>
                  <strong>18 pieces to go</strong>
                  <span>287 of 305 in your Vault</span>
                </div>
              </div>
            )}
            {scene === 3 && (
              <div className={styles.labels}>
                <span>Needs one brick</span>
                <span>Has a spare</span>
              </div>
            )}
            {rotatable && (
              <div
                className={styles.grab}
                role="group"
                aria-label="Turn the model with the arrow keys or drag"
                tabIndex={0}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !event.isPrimary) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
                }}
                onPointerMove={(event) => {
                  const last = drag.current;
                  if (!last) {
                    if (event.pointerType === 'mouse') inspect(event);
                    return;
                  }
                  if (last.id !== event.pointerId || !event.currentTarget.hasPointerCapture(last.id)) return;
                  const dx = event.clientX - last.x,
                    dy = event.clientY - last.y;
                  // On a phone only a sideways drag turns the model. Everything else scrolls.
                  if (event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return;
                  if (!last.moved && Math.hypot(dx, dy) < 4) return;
                  last.moved = true;
                  rotate(dx, event.pointerType === 'touch' ? 0 : dy);
                  last.x = event.clientX;
                  last.y = event.clientY;
                }}
                onPointerUp={(event) => {
                  if (drag.current && !drag.current.moved) inspect(event);
                }}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                onKeyDown={(event) => {
                  const turn = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[
                    event.key
                  ];
                  if (!turn) return;
                  event.preventDefault();
                  rotate(turn[0], turn[1]);
                }}
              />
            )}
            {scene === 0 && (
              <p className={styles.chip} role="status">
                {brick ? (
                  <>
                    <strong>
                      {brick.color} {brick.name}
                    </strong>{' '}
                    about {brick.price < 1 ? Math.round(brick.price * 100) + '¢' : '$' + brick.price.toFixed(2)}
                  </>
                ) : hero === 'open' && !no3D ? (
                  'Point at a brick to see what it is'
                ) : (
                  `${stats.pieces} pieces · ${stats.layers} layers · about $${stats.price} in parts`
                )}
              </p>
            )}
          </div>
          <section className={styles.copy} aria-live="polite" aria-atomic="true">
            {text ? (
              <>
                <h2>{text.title}</h2>
                <p>{text.text}</p>
                {scene === 1 && (
                  <div className={styles.actions}>
                    <a className={styles.primary} href="/studforge/vault?start=set">
                      Name a set I own
                    </a>
                    <a className={styles.secondary} href="/studforge/vault?start=scan">
                      Scan loose bricks
                    </a>
                  </div>
                )}
                {scene === 2 && (
                  <div className={styles.actions}>
                    <a className={styles.primary} href="/studforge/vault?start=builds">
                      What can I build?
                    </a>
                  </div>
                )}
                {scene === 3 && (
                  <div className={styles.actions}>
                    <a className={styles.primary} href="/studforge/marketplace">
                      Find a piece
                    </a>
                    <a className={styles.secondary} href="/studforge/marketplace#bounties">
                      See what builders need
                    </a>
                  </div>
                )}
                {scene === 4 && (
                  <>
                    {!no3D && (
                      <div className={styles.demo}>
                        <label htmlFor="story-range">
                          Build step
                          <output>
                            {step} / {steps}
                          </output>
                        </label>
                        <input
                          id="story-range"
                          type="range"
                          min={1}
                          max={steps}
                          value={step}
                          aria-valuetext={'Step ' + step + ' of ' + steps}
                          onChange={(event) => {
                            setStep(event.currentTarget.valueAsNumber);
                            updateDemo(9, { step: event.currentTarget.valueAsNumber });
                          }}
                        />
                      </div>
                    )}
                    <div className={styles.actions}>
                      <a className={styles.primary} href="#kits">
                        Pick a kit
                      </a>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <small className={styles.eyebrow}>Free in 3D · No sign-in</small>
                <h1>
                  There’s a <em>race car</em> <span>in your brick bin.</span>
                </h1>
                <p>Pull any kit apart, see which bricks you already own, and get the ones you don’t.</p>
                {hero === 'short' ? (
                  <div className={styles.short}>
                    <strong>One piece short. Got a blue 2 × 4?</strong>
                    <div className={styles.actions}>
                      <button className={styles.primary} onClick={foundIt}>
                        It’s in my bin
                      </button>
                      <a
                        className={styles.secondary}
                        href={findBrick}
                        onClick={() => track('get_pieces_clicked', { where: 'home' })}
                      >
                        Find one
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className={styles.actions}>
                    <button
                      className={styles.primary}
                      onClick={toggleHero}
                      onPointerMove={(event) => {
                        // A small pull toward the cursor, here only, and never on touch.
                        if (event.pointerType !== 'mouse') return;
                        const box = event.currentTarget.getBoundingClientRect();
                        const pull = (v: number) => Math.max(-6, Math.min(6, v)) + 'px';
                        event.currentTarget.style.translate =
                          pull((event.clientX - box.left - box.width / 2) * 0.1) +
                          ' ' +
                          pull((event.clientY - box.top - box.height / 2) * 0.18);
                      }}
                      onPointerLeave={(event) => {
                        event.currentTarget.style.translate = '';
                      }}
                    >
                      {hero === 'open' ? 'Snap it back' : 'Blow it apart'}
                    </button>
                    <a className={styles.secondary} href="/studforge/vault?start=scan">
                      Scan my bricks
                    </a>
                  </div>
                )}
                {hero === 'found' ? (
                  <p className={styles.textLink} role="status">
                    That’s the last one. <a href="/studforge/vault">See what else is in your bin</a>
                  </p>
                ) : (
                  <a className={styles.textLink} href="/studforge/marketplace">
                    Missing a piece? Find it <Arrow />
                  </a>
                )}
              </>
            )}
          </section>
          <div className={styles.bottom}>
            <a className={styles.skip} href="#kits">
              Skip to kits <Arrow down />
            </a>
            <div className={styles.dots} role="group" aria-label="Scenes">
              {scenes.map(({ id, name }, i) => (
                <button
                  key={id}
                  aria-label={name}
                  title={name}
                  aria-current={i === scene ? 'step' : undefined}
                  onClick={() => jump(i)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      {children}
    </main>
  );
}
