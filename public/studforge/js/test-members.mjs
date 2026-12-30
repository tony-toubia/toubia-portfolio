const events={issued:'Recovery code issued',revoked:'Recovery code disabled',restored:'Access restored',
    removed:'Passkey removed',added:'Passkey added'};
const time=value=>new Date(value*1000).toLocaleString();

export function membership({api,button,escape:esc,view}) {
    let info,code,options,restored;
    function reset() {info=code=options=restored=null;}
    const actions=html=>'<div class="stock-actions">'+html+'</div>';
    function render(owner) {
        if (code) return `<section class="mk-desk"><h3>${restored?'Passkey replaced':'Recovery code ready'}</h3>
            <p>${restored?'Old passkeys and sessions have been removed. ':''}Save this one-use code offline, away from your device. It can replace every passkey. Never share it, even with support.</p>
            <label>Shown once<textarea rows="3" readonly autocomplete="off" spellcheck="false">${esc(code)}</textarea></label>
            <p>Leaving this screen hides the code. Any previous code has expired.</p>
            ${button('memberDone',restored?'Saved · Continue to sign in':'I saved my code','','stock-primary')}</section>`;
        if (!owner) return `<details class="mk-desk"><summary>Lost your passkey?</summary>
            <p>Try a synced passkey or a backup key first. If you saved a recovery code, use it here to replace every passkey and sign out all devices.</p>
            <label>One-use recovery code<input type="password" id="stock-recovery" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="43"></label>
            ${button('memberRestore','Create replacement passkey')}
            <p>Without a passkey or a code we cannot restore this test account. A saved inventory export can be imported into a new account.</p></details>`;
        if (options) return `<section class="mk-desk"><h3>Save a backup passkey</h3>
            <p>Choose a different device, password manager or security key. Use it to sign in once before removing another key.</p>
            ${actions(button('memberBind','Save backup passkey','','stock-primary')+button('memberShow','Cancel'))}</section>`;
        if (!info) return actions(button('memberShow','Passkeys & recovery','','stock-primary'));
        return `<section class="mk-desk"><h3>Passkeys &amp; recovery</h3>
            <p>Keep a backup in a separate place. You’ll confirm changes with an existing key.</p>
            ${info.keys.map(k=>`<div class="mk-update"><b>Passkey · ${esc(k.id.slice(-6))}</b><small>Added ${time(k.created)} · ${k.last_used?'Last used '+time(k.last_used):'No recent sign-in'}</small>
                ${info.keys.length>1?button('memberRemove','Remove key',k.id):''}</div>`).join('')}
            ${actions((info.keys.length<5?button('memberAdd','Add backup passkey','','stock-primary'):'')+
                (info.sessions>1?button('memberSignout','Sign out other sessions') : ''))}
            <p>${info.sessions} active session${info.sessions===1?'':'s'}. Removing a key signs out all sessions and disables the recovery code.</p>
            ${info.ordinary?`<h4>Offline recovery</h4><p>${info.issued?'Code created '+time(info.issued):'No code saved yet. Create one before you lose access.'}</p>
                ${actions(button('memberRotate',info.issued?'Replace code':'Create recovery code')+(info.issued?button('memberRevoke','Disable code'):''))}`:
                '<p>Staff accounts require a backup passkey. Code recovery is disabled.</p>'}
            <details><summary>Recent security activity</summary>
                ${info.events.map(e=>`<p>${events[e.event]} · ${time(e.recorded)}</p>`).join('')||'<p>No recent changes.</p>'}</details></section>`;
    }
    async function act(action,target,owner) {
        if (action==='memberDone') {reset();if (owner) info=await api.security(owner);return;}
        if (action==='memberRestore' && !owner) {
            const input=view.querySelector('#stock-recovery');
            const value=input.value.trim();
            if (!value || !confirm('Replace all passkeys and sign out all devices for this test collection?')) return;
            input.value='';
            const result=await api.passkey('restore',undefined,{code:value});
            code=result.code;restored=true;
            return;
        }
        if (!owner) return;
        const fields={security:true,owner};
        if (action==='memberBind' && options) await api.passkey('bind',undefined,fields,options);
        else if (action!=='memberShow') {
            const purpose=action.slice(6).toLowerCase();
            if (purpose==='remove') {
                if (!confirm('Use a different key to confirm removal. All devices will sign out and the saved code will expire.')) return;
                fields.target=target;
            }
            if (purpose==='rotate' && info?.issued && !confirm('Replace your previous recovery code?')) return;
            if (purpose==='revoke' && !confirm('Disable the current recovery code?')) return;
            const result=await api.passkey(purpose,undefined,fields);
            if (result.signedOut) { reset();return 'logout'; }
            if (result.options) {options=result.options;return;}
            if (result.code) {code=result.code;return;}
        }
        options=null;
        info=await api.security(owner);
    }
    return {render,reset,act};
}
