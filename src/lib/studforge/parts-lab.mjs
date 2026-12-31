import { createHash, createHmac, randomBytes } from 'node:crypto';
import { checkBrief } from '../../../public/studforge/parts-lab/design.mjs';

const digest = s => createHash('sha256').update(s).digest('hex');
const access = 'SELECT a.id FROM sf_accounts a JOIN sf_sessions s ON s.owner=a.id JOIN sf_print_reviewers r ON r.owner=a.id WHERE a.origin=? AND s.token_hash=? AND s.expires>unixepoch()';
const fail = (status,error)=>({status,body:{error}});
const ok = body=>({status:200,body});
const conflict = ()=>fail(409,'This request changed. Refresh to see the current version.');
const validTicket = s=>typeof s==='string' && /^[A-Za-z0-9_-]{43}$/.test(s);
const authError = ()=>fail(403,'Sign in with an authorized StudForge passkey.');
const missing = ()=>fail(404,'This private link is invalid or has expired.');
const fields = 'reference,brief,state,revision,created,updated,history';
function present(row, admin=false) {
  const {reference,state,revision,created,updated}=row;
  const history=JSON.parse(row.history);
  return {reference,state,revision,created,updated,brief:JSON.parse(row.brief),
    latest:history.at(-1),...(admin?{contact:row.contact,history}:{})};
}

export function networkTag(ip, key) {
  return createHmac('sha256',key).update('studforge/print-limit/'+ip).digest('hex');
}

// All statements bind the deployment origin. The public receipt and a manually
// shared quote link are independent capabilities. Never store either in plaintext.
export async function partsRequest(q,{origin,session,network,body}) {
  const {action,ticket,revision}=body;
  if(action==='request') {
    if(!validTicket(ticket)) return fail(400,'Start a new request.');
    if(typeof body.email!=='string'||body.email.length>254||
      !/^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(body.email.trim()))
      return fail(422,'Enter a valid email address.');
    const contact=body.email.trim().toLowerCase();
    let brief;
    try {brief=checkBrief(body);} catch(e) {return fail(422,e.message);}
    const reference='SF-'+randomBytes(6).toString('hex').toUpperCase();
    const hash=digest(ticket);
    const [created]=await q(`INSERT OR IGNORE INTO sf_print_requests
      (reference,origin,receipt_hash,fingerprint,contact,brief)
      SELECT ?,?,?,?,?,? WHERE
      (SELECT count(*) FROM sf_print_requests WHERE fingerprint=? AND created>unixepoch()-3600)<8 AND
      (SELECT count(*) FROM sf_print_requests WHERE contact=? AND created>unixepoch()-86400)<10 AND
      (SELECT count(*) FROM sf_print_requests WHERE origin=? AND created>unixepoch()-86400)<500
      RETURNING reference`,reference,origin,hash,network,contact,JSON.stringify(brief),network,contact,origin);
    if(created) return ok({reference:created.reference});
    // A retried submission must never create two jobs or change the original brief.
    const [existing]=await q('SELECT reference,brief,contact FROM sf_print_requests WHERE origin=? AND receipt_hash=?',origin,hash);
    if(existing) return existing.contact===contact && existing.brief===JSON.stringify(brief)
      ?ok({reference:existing.reference}):conflict();
    return fail(429,'Too many requests. Please try again later.');
  }
  if(action==='status'||action==='accept'||action==='withdraw') {
    if(!validTicket(ticket))return missing();
    const hash=digest(ticket);
    const scope='origin=? AND (receipt_hash=? OR reply_hash=?)';
    const args=[origin,hash,hash];
    if(action==='status'){
      const [row]=await q('SELECT '+fields+' FROM sf_print_requests WHERE '+scope,...args);
      return row?ok(present(row)):missing();
    }
    if(!Number.isSafeInteger(revision))return conflict();
    const accept=action==='accept';
    const state=accept?'accepted':'withdrawn';
    const [row]=await q(`UPDATE sf_print_requests SET state=?,updated=unixepoch(),revision=revision+1
      WHERE ${scope} AND revision=? AND state IN (${accept?"'quoted'":"'quoted','requested','accepted'"})
      RETURNING ${fields}`,state,...args,revision);
    return row?ok(present(row)):conflict();
  }
  if(!session||!['queue','quote','decline','share'].includes(action))return authError();
  const auth=[origin,digest(session)];
  if(!(await q(access,...auth)).length)return authError();
  if(action==='queue') {
    const page=Number.isSafeInteger(body.page)&&body.page>=0&&body.page<10000?body.page:0;
    const search=typeof body.search==='string'?body.search.trim().slice(0,254):'';
    const filter=typeof body.filter==='string'?body.filter:'';
    const rows=await q(`SELECT ${fields},contact FROM sf_print_requests WHERE origin=?
      AND (?='' OR state=?) AND (?='' OR instr(lower(reference||' '||contact||' '||json_extract(brief,'$.part.shape')),lower(?))>0)
      ORDER BY created DESC, reference DESC LIMIT 31 OFFSET ?`,origin,filter,filter,search,search,page*30);
    return ok({items:rows.slice(0,30).map(row=>present(row,true)),more:rows.length>30});
  }
  if(typeof body.reference!=='string'||!/^SF-[A-F0-9]{12}$/.test(body.reference)||!Number.isSafeInteger(revision))return conflict();
  const where=`origin=? AND reference=? AND revision=? AND EXISTS (${access})`;
  const params=[origin,body.reference,revision,...auth];
  const link=randomBytes(32).toString('base64url');
  if(action==='share'){
    const [row]=await q(`UPDATE sf_print_requests SET reply_hash=?,revision=revision+1 WHERE ${where}
      AND state IN ('quoted','declined','accepted') RETURNING ${fields},contact`,digest(link),...params);
    return row?ok({item:present(row,true),link}):conflict();
  }
  const {method,cents,days,message}=body;
  if(typeof message!=='string'||!message.trim()||message.length>2000)return fail(422,'Include a note for the customer.');
  const quote=action==='quote';
  if(quote&&(!['Filament','Resin'].includes(method)||!Number.isSafeInteger(cents)||cents<1||cents>99999999||
     !Number.isSafeInteger(days)||days<1||days>365))return fail(422,'Check the method, price and lead time.');
  const state=quote?'quoted':'declined';
  const entry={state,message:message.trim(),at:Math.floor(Date.now()/1000),...(quote?{method,cents,days}:{})};
  const [row]=await q(`UPDATE sf_print_requests SET state=?,reply_hash=?,updated=unixepoch(),revision=revision+1,
    history=json_insert(history,'$[#]',json(?)) WHERE ${where}
    AND state IN ('requested','quoted') AND json_array_length(history)<12
    RETURNING ${fields},contact`,state,digest(link),JSON.stringify(entry),...params);
  return row?ok({item:present(row,true),link}):conflict();
}
