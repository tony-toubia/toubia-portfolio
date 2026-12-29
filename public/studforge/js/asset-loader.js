// No credentials or provider API in the app. The checked-in pointer stays
// null until the importer's delivery probe has verified an entire release.
(() => {
    const release=window.StudForgeRelease;
    if(!release) return;
    const base=release.origin+'/studforge/v1/';
    const images=new Map();
    let index;
    const cache=new Map();
    const pending=new Map();
    function url(type,sha) {
        if(!/^[a-f0-9]{64}$/.test(sha)) throw Error('Bad asset ID');
        return base+type+'/'+sha+(type==='cards'?'.png':'.json.gz');
    }
    async function load(type,sha) {
        const res=await fetch(url(type,sha),{credentials:'omit',referrerPolicy:'no-referrer',
            redirect:'error',signal:AbortSignal.timeout(15000)});
        if(!res.ok) throw Error('Asset unavailable');
        const bytes=await res.arrayBuffer();
        const digest=await crypto.subtle.digest('SHA-256',bytes);
        const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
        if(hex!==sha) throw Error('Asset checksum mismatch');
        const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Response(stream).json();
    }
    function manifest() {
        return index ||= load('releases',release.sha).then(data=>{
            if(data.version!==1) throw Error('Unknown asset version');
            return data;
        }).catch(error=>{
            index=undefined; // A transient error must not poison every future request.
            throw error;
        });
    }
    async function meshes(sha) {
        if(cache.has(sha))return cache.get(sha);
        if(!pending.has(sha)) {
            pending.set(sha,load('kits',sha).then(data=>{
                // Keep serialized documents, never a second copy of Three.js meshes.
                cache.set(sha,data);
                if(cache.size>2)cache.delete(cache.keys().next().value);
                return data;
            }).finally(()=>pending.delete(sha)));
        }
        return pending.get(sha);
    }
    function thumbnail(path) {
        const id=/^thumbnails\/([\w.-]+)\.png(?:\?.*)?$/.exec(path)?.[1];
        const sha=id && release.cards[id];
        if(!sha)return path;
        const remote=url('cards',sha);
        images.set(remote,path);
        return remote;
    }
    // Capture failures before the existing catalog photo and icon fallbacks.
    document.addEventListener('error',event=>{
        const img=event.target;
        const local=images.get(img.src);
        if(local && img.tagName==='IMG') {
            event.stopImmediatePropagation();
            img.src=local;
        }
    },true);
    window.StudForgeAssets={
        thumbnail,
        remoteOnly:release.remoteOnly===true,
        async kit(id) {
            try { return await meshes((await manifest()).kits[id]); }
            catch { return null; }
        },
        async part(id,local,signal) {
            try {
                const docs=await meshes((await manifest()).parts[id]);
                if(signal?.aborted)return null;
                return JSON.parse(docs[id]);
            } catch { return signal?.aborted?null:local(); }
        },
        async piece(id,local) {
            try { return await load('pieces',(await manifest()).pieces[id]); }
            catch { return local(); }
        }
    };
})();
