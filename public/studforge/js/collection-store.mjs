import { blank, checkCollection } from './collection-core.mjs?v=2';

export const conflict = () => new Error('The collection changed in another tab or device. Reopen My collection before editing.');

// Auth tokens stay in scoped HttpOnly cookies. Pin every operation to the
// signed-in owner so a second tab switching accounts can't redirect an edit.
export function accounts(request = fetch) {
    async function call(method, body, status = false, market = false) {
        const res = await request('/api/studforge/collection' + (market ? '?market=1' : status ? '?status=1' : ''), {
            method, credentials:'same-origin', cache:'no-store',
            headers:{'X-StudForge':'collection','Content-Type':'application/json'},
            body:body && JSON.stringify(body),
        });
        if (status && res.status === 404) return {configured:false};
        if (!market && res.status === 409) throw conflict();
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || (res.status === 401 ? 'Sign in again to save your collection.' : 'Could not access cloud storage.'));
        return result;
    }
    function storage(owner) {
        async function sync(method, data) {
            const value = await call(method, data);
            if (!owner || value.owner !== owner || !Number.isSafeInteger(value.revision) ||
                (data && value.revision !== data.revision + 1)) throw conflict();
            return value;
        }
        return { label:'Cloud collection', read:() => sync('GET'),
            write:(revision, stock) => sync('PUT',{owner,revision,stock}) };
    }
    async function passkey(purpose,invite,fields={},pending) {
        const pk = globalThis.PublicKeyCredential;
        if (!pk?.parseCreationOptionsFromJSON || !pk.parseRequestOptionsFromJSON || !pk.prototype.toJSON)
            throw new Error('Use a current browser with passkey support, or keep using this device.');
        const options = pending || (await call('POST',{action:'begin',purpose,invite,...fields})).options;
        let key;
        try {
            key = ['register','restore','bind'].includes(purpose)
                ? await navigator.credentials.create({publicKey:pk.parseCreationOptionsFromJSON(options)})
                : await navigator.credentials.get({publicKey:pk.parseRequestOptionsFromJSON(options)});
        } catch { throw new Error('Passkey prompt closed. Try again using your saved passkey.'); }
        if (!key) throw new Error('Passkey unavailable.');
        const {code:unused,...safe}=fields;
        return call('POST',{action:'finish',purpose,response:key.toJSON(),...safe});
    }
    return { status:() => call('GET',undefined,true), signIn:(email,code) => call('POST',{email,code}), passkey,
        security:owner=>call('POST',{action:'security',security:true,owner}),
        market:(owner,action,fields) => call('POST',{...fields,owner,action},false,true),
        signOut:() => call('DELETE'), storage };
}

export function deviceStorage() {
    let database;
    const connect = () => new Promise((resolve, reject) => {
        const request = indexedDB.open('studforge-inventory', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('collection');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
    async function access(expected, stock, market = false, stockRevision, owner) {
        database ||= connect().catch(err => { database = null; throw err; });
        const db = await database;
        return new Promise((resolve, reject) => {
            const tx = db.transaction('collection', stock ? 'readwrite' : 'readonly');
            const store = tx.objectStore('collection');
            // Separate device keys keep local drafts (and photos) out of
            // inventory restores, undo, account copies and cloud sync.
            const key = market ? (owner ? 'market-v1:'+owner : 'market-v1') : 'device';
            const inventory = market && stock && !owner ? store.get('device') : null;
            const request = store.get(key);
            let result;
            request.onsuccess = () => {
                result = request.result || { revision:0, stock:market ? [] : blank() };
                if (!stock) return;
                if (result.revision !== expected || (inventory && (inventory.result?.revision ?? 0) !== stockRevision)) {
                    reject(conflict());
                    tx.abort();
                    return;
                }
                result = { revision:expected + 1, stock };
                store.put(result, key);
            };
            tx.oncomplete = () => resolve(result);
            tx.onabort = () => reject(tx.error || new Error('Save failed. Check browser storage.'));
        });
    }
    return { label:'On this device', read:() => access(), write:access,
        readDrafts:owner => access(undefined,undefined,true,undefined,owner),
        writeDrafts:(revision,drafts,stockRevision,owner) => access(revision,drafts,true,stockRevision,owner) };
}

export async function openCollection(storage, catalog) {
    let { stock, revision, reserved=[] } = await storage.read();
    checkCollection(stock, catalog);
    let saving = false, previous;
    async function persist(change, undo) {
        if (saving) throw new Error('A save is in progress.');
        saving = true;
        try {
            const draft = undo ? previous : structuredClone(stock);
            if (!undo) change(draft);
            checkCollection(draft, catalog);
            const result = await storage.write(revision, draft);
            previous = undo ? undefined : stock;
            stock = draft;
            revision = result.revision;
        } finally { saving = false; }
    }
    return {
        get stock() { return stock; },
        get reserved() { return reserved; },
        set reserved(rows) { reserved=rows; },
        get revision() { return revision; },
        get label() { return storage.label; },
        get canUndo() { return !!previous; },
        edit: change => persist(change, false),
        async undo() {
            if (!previous) throw new Error('There is no edit to undo.');
            await persist(null, true);
        },
    };
}
