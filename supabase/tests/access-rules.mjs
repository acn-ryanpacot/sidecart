import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Runs supabase/migrations against in-memory Postgres (PGlite) with a stand-in for
// Supabase's auth schema and default grants, then checks the access rules.
// Usage: npm run test:server

const db = new PGlite();
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';
const D = '44444444-4444-4444-4444-444444444444';
const E = '55555555-5555-5555-5555-555555555555';
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  create publication supabase_realtime;
  insert into auth.users values ('${A}', 'a@example.com'), ('${B}', 'b@example.com'),
    ('${C}', 'c@example.com'), ('${D}', 'd@example.com'), ('${E}', 'e@example.com');
`);
const dir = join(import.meta.dirname, '..', 'migrations');
for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(dir, f), 'utf8'));
}
// Supabase's default privileges: RLS does the restricting.
await db.exec(`grant usage on schema public to authenticated, anon;
  grant all on all tables in schema public to authenticated, anon;`);

const as = async (uid, sql, params) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
};
const fails = async (uid, sql, params) => {
  try { await as(uid, sql, params); return false; } catch (e) { return e.message; }
};
let ok = 0, bad = 0;
const check = (name, cond, extra='') => { cond ? ok++ : bad++; console.log(cond ? 'PASS' : 'FAIL', name, extra); };

const [{ ensure_household: hA }] = await as(A, 'select public.ensure_household()');
const [{ ensure_household: hA2 }] = await as(A, 'select public.ensure_household()');
check('ensure_household is stable', hA === hA2);
const [{ ensure_household: hB }] = await as(B, 'select public.ensure_household()');
check('each person gets their own household', hA !== hB);

const push = (uid, rows) => as(uid, 'select public.push_rows($1::jsonb) as n', [JSON.stringify(rows)]);
const pull = (uid, rev = 0, table = '', id = '') => as(uid, `select * from public.pull_rows($1, $2, $3, 100)`, [rev, table, id]);

await push(A, [
  { scope: 'household', scope_id: hA, table_name: 'stores', id: 's1', data: { id: 's1', name: 'SM', extra: 'keep' }, deleted: false },
  { scope: 'user', scope_id: A, table_name: 'savings_goals', id: 'g1', data: { id: 'g1', name: 'Rice cooker' }, deleted: false },
]);
const rowsA = await pull(A);
check('owner pulls own household and user rows', rowsA.length === 2, JSON.stringify(rowsA.map(r => r.table_name)));
check('other person sees nothing of A', (await pull(B)).length === 0);
check('direct select is filtered too', (await as(B, 'select * from public.sync_rows')).length === 0);
check('cannot push into another household', !!(await fails(B, 'select public.push_rows($1::jsonb)', [JSON.stringify([{ scope: 'household', scope_id: hA, table_name: 'stores', id: 'evil', data: {}, deleted: false }])])));
check('cannot push into another user scope', !!(await fails(B, 'select public.push_rows($1::jsonb)', [JSON.stringify([{ scope: 'user', scope_id: A, table_name: 'x', id: 'evil', data: {}, deleted: false }])])));
check('cannot overwrite A row by reusing its key', !!(await fails(B, 'select public.push_rows($1::jsonb)', [JSON.stringify([{ scope: 'household', scope_id: hA, table_name: 'stores', id: 's1', data: { name: 'pwned' }, deleted: false }])])));
check('cannot add self to a household', !!(await fails(B, `insert into public.household_members values ('${hA}', '${B}', 'member')`)));
check('cannot create households directly', !!(await fails(B, `insert into public.households (owner_id) values ('${B}')`)));
const delCount = await as(A, `with d as (delete from public.sync_rows returning 1) select count(*)::int as n from d`);
check('no hard deletes through the API', delCount[0].n === 0);
check('anon sees nothing', (await (async () => { await db.exec(`set role anon`); try { return (await db.query('select * from public.sync_rows')).rows; } finally { await db.exec('reset role'); } })()).length === 0);
check('anon cannot call push_rows', !!(await (async () => { await db.exec(`select set_config('request.jwt.claim.sub', '', false); set role anon`); try { await db.query(`select public.push_rows('[]'::jsonb)`); return false; } catch (e) { return e.message; } finally { await db.exec('reset role'); } })()));

const before = rowsA.find(r => r.id === 's1').rev;
await push(A, [{ scope: 'household', scope_id: hA, table_name: 'stores', id: 's1', data: { id: 's1', name: 'SM Megamall' }, deleted: false }]);
const after = (await pull(A)).find(r => r.id === 's1');
check('update moves rev forward', Number(after.rev) > Number(before));
check('push keeps keys it does not mention', after.data.extra === 'keep' && after.data.name === 'SM Megamall');
check('pull after cursor returns only newer rows', (await pull(A, Number(after.rev), 'stores', 's1')).length === 0 && (await pull(A, Number(before))).some(r => r.id === 's1'));
check('updated_by is the pusher', (await as(A, `select updated_by from public.sync_rows where id='s1'`))[0].updated_by === A);
check('batch limit enforced', !!(await fails(A, 'select public.push_rows($1::jsonb)', [JSON.stringify(Array.from({ length: 501 }, (_, i) => ({ scope: 'user', scope_id: A, table_name: 't', id: String(i), data: {}, deleted: false })))])));

await push(B, [{ scope: 'user', scope_id: B, table_name: 'savings_goals', id: 'gb', data: { id: 'gb' }, deleted: false }]);
await as(A, 'select public.delete_my_account()');
const left = (await db.query('select table_name, scope_id from public.sync_rows')).rows;
check('account deletion removes A rows and household, keeps B', left.length === 1 && left[0].scope_id === B, JSON.stringify(left));
check('A user removed', (await db.query(`select 1 from auth.users where id='${A}'`)).rows.length === 0);
check('A household removed', (await db.query(`select 1 from public.households where id='${hA}'`)).rows.length === 0);

// --- Households (Phase 4b-2) ---
const one = async (uid, q, params) => (await as(uid, q, params))[0];
const [{ ensure_household: hC }] = await as(C, 'select public.ensure_household()');
const [{ ensure_household: hD }] = await as(D, 'select public.ensure_household()');
await push(C, [{ scope: 'household', scope_id: hC, table_name: 'stores', id: 'c-store', data: { id: 'c-store', name: 'SM' }, deleted: false }]);
await push(D, [{ scope: 'household', scope_id: hD, table_name: 'stores', id: 'd-store', data: { id: 'd-store', name: 'Puregold' }, deleted: false }]);
await push(D, [{ scope: 'user', scope_id: D, table_name: 'savings_goals', id: 'd-goal', data: { id: 'd-goal' }, deleted: false }]);

const code = (await one(C, 'select public.create_invite() as code')).code;
check('owner gets an 8-character invite code', /^[A-HJ-NP-Z2-9]{8}$/.test(code), code);
check('invites are not readable directly', (await as(D, 'select * from public.household_invites')).length === 0);
check('a wrong code is refused', !!(await fails(D, `select public.accept_invite('ZZZZZZZZ')`)));
const joined = (await one(D, 'select public.accept_invite($1) as h', [code.toLowerCase()])).h;
check('joining returns the owner household', joined === hC);
check('the joiner old household is gone', (await db.query('select 1 from public.households where id = $1', [hD])).rows.length === 0);
const cSees = (await pull(C)).map((r) => r.id).sort();
check('owner now sees the joiner shared rows but not their personal ones', JSON.stringify(cSees) === JSON.stringify(['c-store', 'd-store']), JSON.stringify(cSees));
const dSees = (await pull(D)).map((r) => r.id).sort();
check('joiner sees household rows and their own personal rows', JSON.stringify(dSees) === JSON.stringify(['c-store', 'd-goal', 'd-store']), JSON.stringify(dSees));
check('a used code is refused', !!(await fails(E, 'select public.accept_invite($1)', [code])));
const info = await as(D, 'select email, role from public.household_info()');
check('members are listed with emails', info.length === 2 && info[0].email === 'c@example.com' && info[0].role === 'owner', JSON.stringify(info));
check('members cannot invite', !!(await fails(D, 'select public.create_invite()')));
check('members cannot remove anyone', !!(await fails(D, `select public.remove_member('${C}')`)));
check('the owner cannot leave', !!(await fails(C, 'select public.leave_household()')));
await push(D, [{ scope: 'household', scope_id: hC, table_name: 'cart_items', id: 'd-item', data: { id: 'd-item' }, deleted: false }]);
check('members write to the household', (await pull(C)).some((r) => r.id === 'd-item'));

// E owns a household with C's invite pending; E can't join while it has other members.
const [{ ensure_household: hE }] = await as(E, 'select public.ensure_household()');
const code2 = (await one(C, 'select public.create_invite() as code')).code;
const expired = (await one(C, 'select public.create_invite() as code')).code;
await db.query(`update public.household_invites set expires_at = now() - interval '1 minute' where code = $1`, [expired]);
check('an expired code is refused', !!(await fails(E, 'select public.accept_invite($1)', [expired])));
check('cannot join the household you are in', !!(await fails(D, 'select public.accept_invite($1)', [code2])));

await as(C, `select public.remove_member('${D}')`);
check('a removed member loses access to household rows', (await pull(D)).every((r) => r.id === 'd-goal'));
const [{ ensure_household: hD2 }] = await as(D, 'select public.ensure_household()');
check('a removed member gets a new household of their own', hD2 !== hC && hD2 !== hD);
check('the household keeps what the member added', (await pull(C)).some((r) => r.id === 'd-item'));

const code3 = (await one(C, 'select public.create_invite() as code')).code;
await as(E, 'select public.accept_invite($1)', [code3]);
await as(E, 'select public.leave_household()');
check('a member can leave', (await as(E, 'select * from public.my_membership()')).length === 0);
check('no household left behind for E', (await db.query('select 1 from public.households where id = $1', [hE])).rows.length === 0);
const pub = await db.query(`select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'sync_rows'`);
check('sync_rows is published for live updates', pub.rows.length === 1);
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
