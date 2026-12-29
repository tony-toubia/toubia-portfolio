// Optional read-only delivery for the private bucket. No SDK or API keys
// are deployed. Never serve archive originals, bucket listings or metadata.
const asset=/^\/studforge\/v1\/(?:(?:kits|pieces|releases)\/[a-f0-9]{64}\.json\.gz|cards\/[a-f0-9]{64}\.png)$/;
const unavailable=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});

export default {
    async fetch(request,env) {
        const url=new URL(request.url);
        if(request.method!=='GET'||url.search||!asset.test(url.pathname))return unavailable();
        const object=await env.ASSETS.get(url.pathname.slice(1));
        if(!object)return unavailable();
        return new Response(object.body,{headers:{
            'Content-Type':url.pathname.endsWith('.png')?'image/png':'application/gzip',
            'Cache-Control':'public, max-age=31536000, immutable, no-transform',
            'Access-Control-Allow-Origin':'*',
            'X-Content-Type-Options':'nosniff'
        }});
    }
};
