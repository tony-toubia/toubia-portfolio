// StudForge: the password gate in front of OpenAI.
//
// Calls to /api/studforge/idea spend real API credit, so the server keeps them locked until this
// browser has unlocked with the shared password (a 30-day HttpOnly cookie; see /api/studforge/auth).
// This module wraps fetch: when the idea route answers 401 { reason: 'locked' } it asks for the
// password in a small dialog, and on success repeats the original request. The OpenAI client
// (idea-ai.js) also checks the gate before uploading. Cancel keeps the current kit.
(() => {
    const ROUTE = /\/api\/studforge\/idea(\?|$)/, AUTH = '/api/studforge/auth';
    const origFetch = window.fetch.bind(window);
    let pending = null;   // one dialog at a time; concurrent requests share its answer

    const css = `
.sfg-overlay { position: fixed; inset: 0; z-index: 10050; display: flex; align-items: center; justify-content: center; background: rgba(8, 11, 18, 0.72); backdrop-filter: blur(3px); padding: 16px; width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; border: 0; box-sizing: border-box; }
.sfg-overlay:not([open]) { display: none; }
.sfg-card { width: min(380px, 100%); background: var(--bg-card, #151a26); border: 1px solid var(--lego-yellow, #ffd500); border-radius: 12px; padding: 18px 18px 16px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6); font-family: var(--font-body, sans-serif); color: var(--text-secondary, #cfd6e4); }
.sfg-card h3 { margin: 0 0 6px; font-family: var(--font-heading, sans-serif); font-size: 21px; letter-spacing: -0.4px; color: var(--lego-yellow, #ffd500); }
.sfg-card p { margin: 0 0 12px; font-size: 13px; line-height: 1.45; }
.sfg-row { display: flex; gap: 8px; }
.sfg-row input { flex: 1; min-width: 0; padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border-main, #2a3244); background: rgba(0, 0, 0, 0.35); color: #fff; font-size: 16px; min-height: 44px; }
.sfg-row input:focus { outline: none; border-color: var(--lego-yellow, #ffd500); }
.sfg-btn { padding: 9px 14px; border-radius: 8px; border: 1px solid var(--lego-yellow, #ffd500); background: var(--lego-yellow, #ffd500); color: #111; font-family: var(--font-heading, sans-serif); font-size: 14px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.sfg-btn[disabled] { opacity: 0.6; cursor: wait; }
.sfg-cancel { margin-top: 10px; background: none; border: none; color: var(--text-muted, #7c879c); font-family: var(--font-heading, sans-serif); font-size: 14px; min-height: 44px; cursor: pointer; padding: 4px 0; }
.sfg-msg { min-height: 16px; margin-top: 8px; font-size: 12px; color: #ff6b6b; }
.sfg-msg.ok { color: #7ee787; }
.sfg-note { margin-top: 6px; font-size: 12px; color: var(--text-muted, #7c879c); }
.sfg-trap { position: absolute; left: -9999px; }
.sfg-card details { margin-top: 10px; } .sfg-card summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; }
.sfg-free { padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid #ffffff24; } .sfg-free .sfg-btn { min-height: 48px; width: 100%; font-size: 16px; }
.sfg-card p { font-size: 15px; }
.sfg-shake { animation: sfg-shake 0.35s; }
@media (prefers-reduced-motion: reduce) { .sfg-shake { animation: none; } }
@keyframes sfg-shake { 25% { transform: translateX(-6px); } 50% { transform: translateX(6px); } 75% { transform: translateX(-3px); } }
`;

    /** Ask for the password; resolves true once the server has set the cookie, false on cancel. */
    function unlock() {
        if (pending) return pending;
        pending = new Promise((resolve) => {
            if (!document.getElementById('sfg-style')) { const s = document.createElement('style'); s.id = 'sfg-style'; s.textContent = css; document.head.appendChild(s); }
            // Stay visible above an already-open idea preview dialog. A body div
            // is inert underneath the browser's modal top layer regardless of z-index.
            const overlay = document.createElement('dialog'); overlay.className = 'sfg-overlay'; overlay.id = 'sfg-gate';
            overlay.setAttribute('aria-labelledby','sfg-title');
            overlay.innerHTML = `<form class="sfg-card" autocomplete="off">
                <h3 id="sfg-title">The AI designer is in early access</h3>
                <div class="sfg-free" hidden><p>Your first design is free. No account needed.</p>
                    <button type="button" class="sfg-btn">Use my free design</button></div>
                <div class="sfg-join"><p>Leave your email and we’ll write when there’s a spot. We won’t use it for anything else.</p>
                    <div class="sfg-row"><input type="email" name="contact" placeholder="you@example.com" autocomplete="email" maxlength="254" aria-label="Email"><button type="button" class="sfg-btn">Get early access</button></div>
                    <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="sfg-trap"></div>
                <div class="sfg-msg" role="status"></div>
                <details><summary>I have an access code</summary>
                    <div class="sfg-row"><input type="password" name="password" placeholder="Access code" autocomplete="current-password" aria-label="Access code"><button type="submit" class="sfg-btn">Unlock</button></div>
                    <div class="sfg-note">Remembered on this browser for 30 days.</div></details>
                <button type="button" class="sfg-cancel">Not now</button>
            </form>`;
            const form = overlay.querySelector('form'), input = overlay.querySelector('[name=password]'), btn = overlay.querySelector('details .sfg-btn'), msg = overlay.querySelector('.sfg-msg');
            const contact = overlay.querySelector('[name=contact]'), join = overlay.querySelector('.sfg-join .sfg-btn'), free = overlay.querySelector('.sfg-free');
            const post = (url, body) => origFetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
            status().then((s) => { free.hidden = !s.free; });
            free.querySelector('button').addEventListener('click', async () => {
                msg.className = 'sfg-msg'; msg.textContent = '';
                try {
                    const res = await post(AUTH, { free: true });
                    if (res.ok) { done(true); return; }
                    const { reason } = await res.json().catch(() => ({}));
                    free.hidden = true;
                    msg.textContent = reason === 'used' ? 'You’ve used your free design.' : reason === 'today' ? 'Today’s free designs are gone. Try again tomorrow.' : 'Free designs aren’t available right now.';
                } catch { msg.textContent = 'Could not reach the server. Try again.'; }
            });
            const ask = async () => {
                if (!contact.value.trim() || !contact.checkValidity()) { contact.focus(); msg.className = 'sfg-msg'; msg.textContent = 'Enter a valid email address.'; return; }
                join.disabled = true;
                try {
                    const res = await post('/api/studforge/leads', { kind: 'ai', contact: contact.value, website: overlay.querySelector('[name=website]').value });
                    const data = await res.json().catch(() => ({}));
                    msg.className = res.ok ? 'sfg-msg ok' : 'sfg-msg';
                    msg.textContent = res.ok ? 'You’re on the list.' : data.offline || res.status === 404 ? 'The list is offline right now. Please try again later.' : data.error || 'Please try again.';
                    if (res.ok) overlay.querySelector('.sfg-join').hidden = true;
                } catch { msg.className = 'sfg-msg'; msg.textContent = 'Could not reach the server. Try again.'; }
                finally { join.disabled = false; }
            };
            join.addEventListener('click', ask);
            contact.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ask(); } });
            const done = (ok) => { overlay.remove(); pending = null; resolve(ok); };
            overlay.querySelector('.sfg-cancel').addEventListener('click', () => done(false));
            overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
            overlay.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const password = input.value;
                if (!password) { input.focus(); return; }
                btn.disabled = true; msg.className = 'sfg-msg'; msg.textContent = 'Checking…';
                try {
                    const res = await origFetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
                    if (res.ok) { msg.className = 'sfg-msg ok'; msg.textContent = 'Unlocked.'; setTimeout(() => done(true), 350); return; }
                    msg.textContent = res.status === 429 ? 'Too many tries. Wait 15 minutes and try again.' : res.status === 503 ? 'OpenAI is not set up on this server yet.' : 'That code didn’t work.';
                    form.classList.remove('sfg-shake'); void form.offsetWidth; form.classList.add('sfg-shake');
                    input.select();
                } catch { msg.textContent = 'Could not reach the server. Try again.'; }
                finally { btn.disabled = false; }
            });
            document.body.appendChild(overlay);
            overlay.showModal();
            setTimeout(() => contact.focus(), 50);
        });
        return pending;
    }

    window.fetch = async function (input, init) {
        const res = await origFetch(input, init);
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (!ROUTE.test(url) || res.status !== 401) return res;
        const data = await res.clone().json().catch(() => null);
        if (!data || data.reason !== 'locked') return res;
        const ok = await unlock();
        return ok ? origFetch(input, init) : res;
    };

    const status = async () => { try { const r=await origFetch(AUTH); return await r.json(); } catch { return {}; } };
    window.studForgeGate = { unlock, status, isUnlocked: async () => !!(await status()).unlocked };
})();
