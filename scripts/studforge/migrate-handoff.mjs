// One-time deployment command. No request handler or runtime migration hook.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { d1Query } from '../../src/lib/studforge/market-d1.mjs';

const read = name => readFileSync(new URL('../../db/studforge/d1/' + name, import.meta.url), 'utf8');
const definition = text => text.match(/CREATE TRIGGER (?:IF NOT EXISTS )?sf_handoff\b[\s\S]*?\bEND;/)?.[0];
const normalize = text => (text || '').replace('IF NOT EXISTS ', '').trim().replace(/;$/, '').replace(/\s+/g, ' ');
const previous = definition(read('0004_fulfillment.sql'));
const migration = read('0015_handoff_arrays.sql').replaceAll('\r\n','\n').replace(/^--.*$/gm, '').trim();
const replacement = definition(migration);

export async function migrateHandoff(query) {
    if (!previous || !replacement || migration !== 'DROP TRIGGER IF EXISTS sf_handoff;\n' + replacement)
        throw Error('Unexpected StudForge migration format');
    const current = async () => normalize((await query(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='sf_handoff' AND tbl_name='sf_fulfillment'"
    ))[0]?.sql);
    const before = await current();
    if (before === normalize(replacement)) return 'already current';
    if (before !== normalize(previous)) throw Error('Unexpected or missing StudForge dispatch trigger. No change made.');
    // Submit the complete DDL together. No writes to user records.
    await query(migration);
    if (await current() !== normalize(replacement)) throw Error('StudForge dispatch trigger verification failed');
    return 'updated';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const env = process.env;
    if (env.VERCEL_ENV !== 'production' || env.STUDFORGE_D1_ORIGIN !== 'https://www.tonytoubia.com')
        throw Error('Expected the StudForge production binding');
    const query = d1Query(env.STUDFORGE_D1_ACCOUNT_ID, env.STUDFORGE_D1_DATABASE_ID, env.STUDFORGE_D1_TOKEN);
    console.log('StudForge 0015: verified sf_handoff (' + await migrateHandoff(query) + ')');
}
