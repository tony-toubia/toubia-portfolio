'use client';

import { useEffect, useRef, useState } from 'react';
import { storyProgress } from './scroll';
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
    name: 'Schools & nonprofit clubs',
    title: 'One bin.\nA whole club.',
    text: 'Run a free Brick Club. Scan a donated bin, discover unusual pieces and plan team builds. No student accounts needed.',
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
    text: 'Meet Mahomes, Kelce and Walker in a Chiefs fan display. See how the bases fit or turn the helmet to inspect its mount.',
    print: 'stadium display',
  },
  {
    name: 'Start building',
    title: 'What will\nyou build?',
    text: 'Explore the kit library and play in 3D for free. No account needed.',
  },
];

const market = '/studforge/app?market=browse';
const roofs = ['Blue', 'Red', 'Green'] as const;
const destinations = new Map([['#explore',6], ['#vault',7], ['#clubs',8], ['#design',9], ['#guide',10], ['#camera',15], ['#helmet',16]]);
// Hold the bin still for a second chapter. Keep all existing poster,
// transition and interactive scene IDs stable on both render paths.
const sceneAt = (page:number) => page <= 7 ? page : Math.max(7,page-1);
const pageAt = (frame:number) => frame <= 7 ? frame : frame+1;
type Demo = {frame:number; yaw:number; pitch:number; explode:number; step:number; roof:number};
const last = chapters.length + words.length - 2;
const positionOf = (chapter: number) => (chapter === 0 ? 0 : chapter + words.length - 1);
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

function ClubSample(){
  const [guess,choose]=useState(0);
  return <div className={styles.clubQuiz}>
    <span>BRICK CLUB · QUICK CHALLENGE</span>
    <strong>12 bricks. 3 teams. How many each?</strong>
    <div>{[3,4,6].map(n=><button key={n} aria-pressed={guess===n} onClick={()=>choose(n)}>{n}</button>)}</div>
    <small role="status">{guess===4?'Yes! 3 teams × 4 bricks = 12.':guess===3?'That uses 9. Share the last 3.':guess===6?'That takes 18. Try fewer.':'Pick a number to try it.'}</small>
  </div>;
}


// Keep the fan illustration separate from the rotatable print and story frames.
function DisplayStudy({cutaway}:{cutaway:boolean}){
  return cutaway ? (
    <svg className={styles.portrait} viewBox="0 0 600 600" role="img" aria-label="Cross-section of the proposed display. The black base has two rows of four recesses. The top studs of a two by four brick nest inside, leaving the base flush.">
      <defs>
        <pattern id="section-lines" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(36)">
          <path d="M0 0V11" stroke="#9ab9db" strokeWidth="3" opacity=".35"/>
        </pattern>
      </defs>
      <g textAnchor="middle" fill="#fff">
        <text x="300" y="76" className={styles.sectionLabel}>PORTRAIT BASE  /  CUTAWAY</text>
        <text x="300" y="140">Resin portrait</text>
        <path d="M144 228L137 200Q139 174 182 174H418Q461 174 463 200L456 228Z" fill="#cb1d27" stroke="#fb7468" strokeWidth="2"/>
        <path d="M158 180L162 219M171 178L175 219M442 180L438 219M429 178L425 219" stroke="#ffce44" strokeWidth="6"/>
        <path d="M100 228H500V313H100Z" fill="#0c1222" stroke="white" strokeWidth="2"/>
        <path d="M100 228H500V313H482V289H418V313H382V289H318V313H282V289H218V313H182V289H118V313H100Z" fill="url(#section-lines)" stroke="#fff" strokeWidth="2"/>
        <path d="M100 313H120V293H180V313H220V293H280V313H320V293H380V313H420V293H480V313H500V433H100Z" fill="#ffe6bb" stroke="#fff" strokeWidth="2"/>
        <text x="300" y="269" fontSize="23">Hollow base</text>
        <text x="300" y="385" fill="#342318">2 × 4 brick</text>
        <path className={styles.sketch} d="M185 448V474M415 448V474M185 461H416M196 454L185 461L196 468M405 454L415 461L405 468"/>
        <text x="300" y="515">Two rows of four sockets</text>
        <text x="300" y="554" fontSize="23" fill="#c1d6e9">The studs disappear inside the base.</text>
      </g>
    </svg>
  ) : (
    <svg className={styles.portrait} viewBox="0 0 600 600" role="img" aria-label="Chiefs fan concept. A 3D-printed helmet hangs from a side bracket. Resin portraits of Patrick Mahomes, Travis Kelce and Kenneth Walker sit on stepped brick towers.">
      <image href="/studforge/story/arrowhead-display.webp" x="0" y="102" width="600" height="400"/>
      <g fill="#fff">
        <text x="20" y="97" transform="rotate(-5 20 97)">3D-printed helmet</text>
        <text x="386" y="140" transform="rotate(4 386 140)">Resin portraits</text>
        <text x="18" y="458" transform="rotate(-4 18 458)">Side bracket</text>
      </g>
      <path className={styles.sketch} d="M23 110Q115 97 218 95M65 119Q42 138 59 178L45 167M59 178L61 161
        M420 156Q358 134 338 157L342 142M338 157L354 159M479 158Q450 168 441 194L436 179M441 194L454 186M537 164Q569 196 547 248L544 229M547 248L560 235
        M127 425Q144 395 199 389L184 402M199 389L181 384"/>
    </svg>
  );
}

export default function Story() {
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flight = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0);
  const club = page===8;
  const frame = sceneAt(page);
  const [ready, setReady] = useState(false);
  const chapter = Math.max(0, page - words.length + 1);
  const { name, title, text, detail, print } = chapters[chapter];
  const dark = frame >= 5 && page < last;

  const controls = useRef(new Map<number, Demo>());
  const activeDemo = useRef<(frame:number)=>void>(()=>{});
  const drag = useRef<{id:number;x:number;y:number}|null>(null);
  const [explode,setExplode]=useState(100);
  const [step,setStep]=useState(14);
  const [roof,setRoof]=useState(0);
  const [no3D,setNo3D]=useState(false);
  const [display,setDisplay]=useState('Lineup');
  const rotatable=[6,8,9,13,14,15,16].includes(frame) && !no3D && !(frame===15&&display!=='3D helmet');
  function updateDemo(changes:Partial<Omit<Demo,'frame'>>){
    const previous=controls.current.get(frame)??{frame,yaw:0,pitch:0,explode:1,step:14,roof:0};
    controls.current.set(frame,{...previous,...changes});
    activeDemo.current(frame);
  }
  function rotate(dx:number,dy:number){
    const previous=controls.current.get(frame);
    updateDemo({yaw:((previous?.yaw||0)+dx*.012)%(Math.PI*2),
      pitch:Math.max(-1.35,Math.min(1.35,(previous?.pitch||0)+dy*.009))});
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
    function flightFrame(progress:number) {
      const row = Math.floor(progress);
      const column = Math.round((progress - row) * 16) - 1;
      for (const cache of [sheets, posters]) {
        for (const i of cache.keys()) if (i < row - 1 || i > row + 1) cache.delete(i);
      }
      load(posters, row);
      if (row < sceneAt(last)) load(posters, row + 1);
      if (row > 0) load(posters, row - 1);
      if (!motion.matches) {
        if (row < sceneAt(last)) load(sheets, row);
        if (row > 0) load(sheets, row - 1);
        if (row + 1 < sceneAt(last) && progress - row > 0.3) load(sheets, row + 1);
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
      setPage(current);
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
    let loading=false;
    activeDemo.current = (id) => {
      const chapterFrame=pageAt(id);
      if(!active)return;
      if(Math.abs(target-chapterFrame)>.001){
        root.scrollTo({top:chapterFrame*(root.scrollHeight-root.clientHeight)/last,behavior:'instant'});
        target=progress=chapterFrame;
      }
      schedule();
      if(scene||loading)return;
      loading=true;
      void import('./scene').then(({createScene})=>{
        if(!active||scene)return;
        scene=createScene(surface,true);
        scene.resize();
        schedule();
      }).catch(()=>{if(active)setNo3D(true);}).finally(()=>{loading=false;});
    };
    const render = (time: number) => {
      // Keep the same damping on both fast phones and lower frame-rate displays.
      const amount = 1 - Math.exp(-Math.min(90, time - lastTime) / 44);
      lastTime = time;
      raf = 0;
      const approach = (a: number, b: number) =>
        motion.matches || Math.abs(b - a) < 0.002 ? b : a + (b - a) * amount;
      progress = approach(progress, target);
      x = approach(x, mx);
      y = approach(y, my);
      stage(motion.matches ? Math.round(progress) : progress);
      const still=motion.matches || lowPower;
      const position=sceneAt(motion.matches?Math.round(progress):progress);
      const demo=controls.current.get(Math.round(position));
      if(still && (!scene || !demo || Math.abs(position-demo.frame)>.22)){
        setReady(false);
        if(lowPower&&!motion.matches)flightFrame(position);
      }else if(scene){
        strip.hidden=true;
        scene.draw(position,x,y,demo);
        setReady(true);
      }
      if (progress !== target || x !== mx || y !== my) schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(render);
    };
    let timer:ReturnType<typeof setTimeout> | undefined;
    let touched=false;
    const scroll = (settled=false) => {
      const raw = Math.min(
        last,
        Math.max(0, (root.scrollTop * last) / Math.max(1, root.scrollHeight - root.clientHeight)),
      );
      target=storyProgress(raw,settled);
      if(!settled){
        clearTimeout(timer);
        if(!('onscrollend' in root))timer=setTimeout(()=>{if(!touched)scroll(true);},160);
      }
      if ((!scene && !lowPower) || Math.abs(target - progress) > 2) progress = target;
      schedule();
    };
    const onScroll=()=>scroll(false);
    const settle=()=>{if(!touched)scroll(true);};
    const hold=()=>{touched=true;clearTimeout(timer);};
    const release=()=>{
      touched=false;
      clearTimeout(timer);
      if(!('onscrollend' in root))timer=setTimeout(settle,160);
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
        scene.draw(sceneAt(progress));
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
    root.addEventListener('scroll',onScroll,{passive:true});
    root.addEventListener('scrollend',settle);
    root.addEventListener('touchstart',hold,{passive:true});
    root.addEventListener('touchend',release);
    root.addEventListener('touchcancel',release);
    root.addEventListener('pointermove', pointer);
    motion.addEventListener('change', start);
    const openChapter = () => {
      const anchor = destinations.get(window.location.hash);
      if(anchor !== undefined)root.scrollTop=anchor*(root.scrollHeight-root.clientHeight)/last;
    };
    window.addEventListener('hashchange',openChapter);
    openChapter();
    scroll();
    void start();
    return () => {
      active = false;
      window.removeEventListener('hashchange',openChapter);
      cancelAnimationFrame(raf);
      sheets.clear();
      posters.clear();
      observer.disconnect();
      document.removeEventListener('keydown', keyboard);
      clearTimeout(timer);
      activeDemo.current=()=>{};
      root.removeEventListener('scroll',onScroll);
      root.removeEventListener('scrollend',settle);
      root.removeEventListener('touchstart',hold);
      root.removeEventListener('touchend',release);
      root.removeEventListener('touchcancel',release);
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
        Math.abs(page - to) > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches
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
        <div className={styles.stage} data-dark={dark} data-scene={frame} data-chapter={page}>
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
            <a className={styles.partsLab} href="/studforge/parts-lab">Parts Lab</a>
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
            {frame === 7 && !club && <div className={styles.scanner} />}
            {club && <ClubSample />}
            <MarketExample frame={frame} />
            {rotatable && (
              <div className={styles.grab} role="group" aria-label="Rotate model with the arrow keys or drag" tabIndex={0}
                onPointerDown={event=>{
                  if(event.button!==0||!event.isPrimary)return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current={id:event.pointerId,x:event.clientX,y:event.clientY};
                }}
                onPointerMove={event=>{
                  const last=drag.current;
                  if(!last||last.id!==event.pointerId||!event.currentTarget.hasPointerCapture(last.id))return;
                  const dx=event.clientX-last.x,dy=event.clientY-last.y;
                  if(event.pointerType==='touch'&&Math.abs(dy)>Math.abs(dx))return;
                  if(!dx&&!dy)return;
                  rotate(dx,event.pointerType==='touch'?0:dy);
                  last.x=event.clientX;last.y=event.clientY;
                }}
                onLostPointerCapture={()=>{drag.current=null;}}
                onKeyDown={event=>{
                  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
                  event.preventDefault();
                  rotate(event.key==='ArrowLeft'?-24:event.key==='ArrowRight'?24:0,
                         event.key==='ArrowUp'?-24:event.key==='ArrowDown'?24:0);
                }}>
                <span>↔ Drag to rotate</span>
              </div>
            )}
            {frame===15 && display!=='3D helmet' && <DisplayStudy cutaway={display==='How it fits'}/>}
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
            <p>{no3D && frame===8?'Unlock AI design with a designer password to turn your own idea or photo into a build.':
              no3D && (frame===6 || frame===9)?'Explore the parts of a kit and follow its illustrated building guide.':text}</p>
            {detail && (
              <div className={styles.detail}>
                <small>Example</small>
                {detail}
              </div>
            )}
            {frame===7 && !club && <a className={styles.action} href="/studforge/app?inventory=scan">Scan loose pieces <Arrow /></a>}
            {club && <div className={styles.finish}>
              <a className={styles.open} href="/studforge/clubs">Open Brick Club <Arrow /></a>
              <a className={styles.action} href="/studforge/clubs#guide">Leader guide</a>
            </div>}
            {frame===8 && !no3D && <div className={styles.switcher} role="group" aria-label="Castle roof color">
              {roofs.map((name,i)=><button key={name} aria-pressed={i===roof}
                onClick={()=>{setRoof(i);updateDemo({roof:i});}}>{name}</button>)}
            </div>}
            {(frame===6||frame===9)&&!no3D&&(
              <div className={styles.demo}>
                <label htmlFor="story-range">
                  {frame===6?'Explode':'Build step'}
                  <output>{frame===6?explode+'%':step+' / 14'}</output>
                </label>
                <input id="story-range" type="range" min={frame===6?0:1} max={frame===6?100:14}
                  value={frame===6?explode:step}
                  aria-valuetext={frame===6?explode+'% exploded':'Step '+step+' of 14'}
                  onChange={event=>{
                    const value=event.currentTarget.valueAsNumber;
                    if(frame===6){setExplode(value);updateDemo({explode:value/100});}
                    else{setStep(value);updateDemo({step:value});}
                  }}/>
                <div>
                  <button onClick={()=>{if(frame===6){setExplode(0);updateDemo({explode:0});}
                    else{setStep(1);updateDemo({step:1});}}}>{frame===6?'Assemble':'Start'}</button>
                  <button onClick={()=>{if(frame===6){setExplode(100);updateDemo({explode:1});}
                    else{setStep(14);updateDemo({step:14});}}}>{frame===6?'Pull apart':'Finish'}</button>
                </div>
              </div>
            )}
            {frame===15&&<div className={styles.switcher} role="group" aria-label="Display views">
              {['Lineup','How it fits','3D helmet'].map(mode=>(
                <button key={mode} aria-pressed={display===mode} onClick={()=>setDisplay(mode)}>{mode}</button>
              ))}
            </div>}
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
            {page === last && (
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
            {page === last ? (
              <a href="mailto:tony@tonytoubia.com?subject=StudForge%20project%20estimate">For businesses ↗</a>
            ) : (
              <button className={styles.next} onClick={() => jump(page + 1)}>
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
