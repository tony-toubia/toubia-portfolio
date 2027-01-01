// The app's home: search, appearance and the designer's starting limits.
const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const limits = ['From my bricks','From a photo','Under 100 pieces','Under $20'];

function init() {
    const sf = window.studForge;
    const commands = $('commands'), query = $('query-any');
    const jump = id => {
        if (!sf.isHome) sf.openHome();
        $(id).scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
    };
    $('explore-kits').onclick = () => jump('kit-title');
    $('create-idea').onclick = () => { jump('design-studio'); $('home-prompt').focus({preventScroll:true}); };
    $('my-picks').onclick = () => sf.collection.open(null,'builds');
    $('my-gaps').onclick = () => sf.collection.open(null,'shortages');
    for (const text of limits) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.textContent = text;
        chip.onclick = () => {
            if (text==='From my bricks') return $('use-vault').click();
            if (text==='From a photo') return $('home-photo').click();
            const box = $('home-prompt'), limit = text.toLowerCase();
            if (!box.value.toLowerCase().includes(limit)) box.value = (box.value.trim()+(box.value.trim()?', ':'')+limit).slice(0,200);
            box.focus();
        };
        $('idea-chips').append(chip);
    }
    const theme = $('switch-theme');
    function appearance(dark) {
        document.body.classList.toggle('dark-library',dark);
        theme.textContent = dark?'Light library':'Dark library';
    }
    try { appearance(localStorage.getItem('studforge.library.theme')==='dark'); } catch { appearance(false); }
    theme.onclick = () => {
        appearance(!document.body.classList.contains('dark-library'));
        try { localStorage.setItem('studforge.library.theme',document.body.classList.contains('dark-library')?'dark':'light'); } catch { /* session only */ }
    };
    function results() {
        const list = $('quick-results'), text = query.value.trim();
        list.replaceChildren();
        const choice = (label,action) => {
            const b = document.createElement('button');
            b.textContent=label;
            b.onclick=()=>{commands.close(); action();};
            list.append(b);
        };
        if (text) {
            const term = text.toLowerCase();
            const parts = () => choice('Find this part · '+text,()=>sf.collection.open(null,{search:text}));
            const entries=window.StudForgeLibrary.searchEntries(sf.library.entries(),text,[]);
            const direct = e => (e.name||e.prompt||'').toLowerCase().includes(term) || e.ref?.toString().startsWith(term);
            entries.sort((a,b)=>Number(direct(b))-Number(direct(a)));
            if (!entries.some(direct)) parts();
            for (const e of entries.slice(0,7)) choice((e.name||e.prompt)+(e.ref?' · #'+e.ref:''),()=>sf.gallery.open(e.savedEntry||e));
            if (entries.some(direct)) parts();
        }
        for (const [title,id] of [['Explore the library','explore-kits'],['Create with AI','create-idea'],['My Vault','btn-collection'],['What can I build?','my-picks'],['Marketplace & bounties','btn-market'],['For businesses','business-link']]) {
            if (title.toLowerCase().includes(text.toLowerCase())) choice(title,()=>$(id).click());
        }
    }
    $('find-any').onclick=()=>{query.value=''; results(); commands.showModal(); query.focus();};
    query.oninput=results;
    commands.querySelector('form').onsubmit=e=>{
        if (!e.submitter || document.activeElement===query) {e.preventDefault(); $('quick-results').querySelector('button')?.click();}
    };
    commands.onkeydown=e=>{
        if (e.key==='Escape') { e.preventDefault(); commands.close(); return; }
        if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const controls=[query,...$('quick-results').children];
        controls[(controls.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+controls.length)%controls.length].focus();
    };
    document.addEventListener('keydown',e=>{
        if ((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')) {
            e.preventDefault(); $('find-any').click();
        }
    });
    const address = new URLSearchParams(location.search);
    if (address.has('search')) setTimeout(()=>$('find-any').click());
    if (address.has('ai')) setTimeout(()=>$('create-idea').click());
}
document.addEventListener('studforge:ready',init,{once:true});
