/**
 * Gateway de desenvolvimento que imita as APIs do Supabase (Auth, PostgREST e Storage)
 * sobre um Postgres local. Serve SÓ para testes locais sem Docker. Em produção use o Supabase.
 *
 *   DATABASE_URL=postgresql://postgres@localhost:54322/postgres node dev/supabase-gateway.mjs
 */
import { createHmac, randomBytes } from 'node:crypto';
import http from 'node:http';
import pg from 'pg';

const PORT = Number(process.env.PORT ?? 54321);
const SECRET = process.env.JWT_SECRET ?? 'dev-secret-nao-use-em-producao';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://postgres@localhost:54322/postgres' });

// ---------- JWT ----------
const b64u = (b) => Buffer.from(b).toString('base64url');
export function sign(payload) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
function verify(token) {
  const [h, p, s] = (token ?? '').split('.');
  if (!s || createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (claims.exp && claims.exp < Date.now() / 1000) return null;
  return claims;
}
export const ANON_KEY = sign({ role: 'anon', iss: 'dev-gateway' });

// ---------- helpers ----------
const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((ok, fail) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
const q = (id) => `"${String(id).replace(/"/g, '""')}"`;
const pgError = (res, e) => {
  const status = e.code === '42501' ? 403 : e.code === '23505' ? 409 : e.code?.startsWith('P0') ? 400 : 400;
  json(res, status, { code: e.code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null });
};

const refreshTokens = new Map();
function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const rt = randomBytes(24).toString('hex');
  refreshTokens.set(rt, user.id);
  const u = userJson(user);
  return {
    access_token: sign({ sub: user.id, role: 'authenticated', aud: 'authenticated', email: user.email, exp }),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    refresh_token: rt,
    user: u,
  };
}
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  user_metadata: u.raw_user_meta_data ?? {},
  app_metadata: { provider: 'email', providers: ['email'] },
  created_at: u.created_at,
  identities: [],
});

async function withRole(claims, fn) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${claims.role === 'authenticated' ? 'authenticated' : claims.role === 'service_role' ? 'service_role' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const colCache = new Map();
async function columns(table) {
  if (colCache.has(table)) return colCache.get(table);
  const { rows } = await pool.query(
    `select attname, format_type(atttypid, atttypmod) as type from pg_attribute
     where attrelid = $1::regclass and attnum > 0 and not attisdropped`,
    [`public.${q(table)}`],
  );
  const m = new Map(rows.map((r) => [r.attname, r.type]));
  colCache.set(table, m);
  return m;
}

const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

async function buildWhere(table, params, values) {
  const cols = await columns(table);
  const parts = [];
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    if (!cols.has(key)) throw Object.assign(new Error(`column ${key} does not exist`), { code: '42703' });
    const type = cols.get(key);
    let neg = false;
    let v = raw;
    if (v.startsWith('not.')) {
      neg = true;
      v = v.slice(4);
    }
    const dot = v.indexOf('.');
    const op = v.slice(0, dot);
    const val = v.slice(dot + 1);
    let sql;
    if (op === 'is') sql = `${q(key)} is ${val === 'null' ? 'null' : val === 'true' ? 'true' : 'false'}`;
    else if (op === 'in') {
      const list = val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''));
      values.push(list);
      sql = `${q(key)} = any($${values.length}::${type}[])`;
    } else if (OPS[op]) {
      values.push(val);
      sql = `${q(key)} ${OPS[op]} $${values.length}::${op.includes('like') ? 'text' : type}`;
    } else throw new Error(`operator ${op} not supported by dev gateway`);
    parts.push(neg ? `not (${sql})` : sql);
  }
  return parts.length ? `where ${parts.join(' and ')}` : '';
}

function selectList(sel) {
  if (!sel || sel === '*') return '*';
  return sel
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (s.includes('(') ? (() => { throw new Error('embedded resources not supported by dev gateway'); })() : q(s)))
    .join(', ');
}

function orderBy(order) {
  if (!order) return '';
  return (
    'order by ' +
    order
      .split(',')
      .map((o) => {
        const [col, ...mods] = o.split('.');
        return `${q(col)} ${mods.includes('desc') ? 'desc' : 'asc'}${mods.includes('nullsfirst') ? ' nulls first' : mods.includes('nullslast') ? ' nulls last' : ''}`;
      })
      .join(', ')
  );
}

function respondRows(req, res, rows, status = 200) {
  const wantsObject = (req.headers.accept ?? '').includes('vnd.pgrst.object');
  if (wantsObject) {
    if (rows.length !== 1)
      return json(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null });
    return json(res, status, rows[0]);
  }
  return json(res, status, rows);
}

async function handleRest(req, res, url, claims) {
  const path = url.pathname.replace('/rest/v1/', '');
  const params = [...url.searchParams.entries()];
  const body = ['POST', 'PATCH'].includes(req.method) ? (await readBody(req)).toString() : '';
  const prefer = req.headers.prefer ?? '';
  const returning = prefer.includes('return=representation');

  if (path.startsWith('rpc/')) {
    const fn = path.slice(4);
    const args = body ? JSON.parse(body) : Object.fromEntries(params);
    const { rows: meta } = await pool.query(
      `select p.proretset, t.typtype from pg_proc p join pg_type t on t.oid = p.prorettype
       join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`,
      [fn],
    );
    if (!meta.length) return json(res, 404, { code: 'PGRST202', message: `function ${fn} not found` });
    const names = Object.keys(args);
    const call = `public.${q(fn)}(${names.map((n, i) => `${q(n)} => $${i + 1}`).join(', ')})`;
    const values = names.map((n) => (typeof args[n] === 'object' && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
    const setLike = meta[0].proretset || meta[0].typtype === 'c';
    const rows = await withRole(claims, (c) => c.query(setLike ? `select * from ${call}` : `select ${call} as v`, values)).then((r) => r.rows);
    if (setLike) return respondRows(req, res, rows);
    return json(res, 200, rows[0]?.v ?? null);
  }

  const table = path;
  const cols = await columns(table);
  if (!cols.size) return json(res, 404, { code: '42P01', message: `relation ${table} does not exist` });
  const sel = url.searchParams.get('select');
  const values = [];

  if (req.method === 'GET' || req.method === 'HEAD') {
    const where = await buildWhere(table, params, values);
    if (prefer.includes('count=exact')) {
      const n = await withRole(claims, (c) => c.query(`select count(*)::int as n from public.${q(table)} ${where}`, values)).then((r) => r.rows[0].n);
      res.setHeader('Content-Range', n ? `0-${n - 1}/${n}` : `*/0`);
      if (req.method === 'HEAD') {
        res.writeHead(200);
        return res.end();
      }
    }
    const limit = url.searchParams.get('limit');
    const offset = url.searchParams.get('offset');
    const sql = `select ${selectList(sel)} from public.${q(table)} ${where} ${orderBy(url.searchParams.get('order'))} ${limit ? `limit ${Number(limit)}` : ''} ${offset ? `offset ${Number(offset)}` : ''}`;
    const rows = await withRole(claims, (c) => c.query(sql, values)).then((r) => r.rows);
    return respondRows(req, res, rows);
  }

  if (req.method === 'POST') {
    const parsed = JSON.parse(body);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const keys = [...new Set(arr.flatMap((o) => Object.keys(o)))].filter((k) => cols.has(k));
    values.push(JSON.stringify(arr));
    const colSql = keys.map(q).join(', ');
    let sql = `insert into public.${q(table)} (${colSql}) select ${colSql} from json_populate_recordset(null::public.${q(table)}, $1::json)`;
    const conflict = url.searchParams.get('on_conflict');
    if (prefer.includes('resolution=merge-duplicates') && conflict) {
      const target = conflict.split(',').map(q).join(', ');
      const upd = keys.filter((k) => !conflict.split(',').includes(k)).map((k) => `${q(k)} = excluded.${q(k)}`);
      sql += ` on conflict (${target}) do ${upd.length ? `update set ${upd.join(', ')}` : 'nothing'}`;
    } else if (prefer.includes('resolution=ignore-duplicates')) sql += ' on conflict do nothing';
    if (returning) sql += ` returning ${selectList(sel)}`;
    const rows = await withRole(claims, (c) => c.query(sql, values)).then((r) => r.rows);
    return returning ? respondRows(req, res, rows, 201) : json(res, 201, undefined);
  }

  if (req.method === 'PATCH') {
    const obj = JSON.parse(body);
    const keys = Object.keys(obj).filter((k) => cols.has(k));
    values.push(JSON.stringify(obj));
    const where = await buildWhere(table, params, values);
    const sets = keys.map((k) => `${q(k)} = r.${q(k)}`).join(', ');
    let sql = `update public.${q(table)} t set ${sets} from json_populate_record(null::public.${q(table)}, $1::json) r ${where.replace(/"(\w+)"/g, (m) => `t.${m}`)}`;
    if (returning) sql += ` returning ${selectList(sel) === '*' ? 't.*' : selectList(sel).split(', ').map((c) => `t.${c}`).join(', ')}`;
    const rows = await withRole(claims, (c) => c.query(sql, values)).then((r) => r.rows);
    return returning ? respondRows(req, res, rows) : json(res, 204, undefined);
  }

  if (req.method === 'DELETE') {
    const where = await buildWhere(table, params, values);
    let sql = `delete from public.${q(table)} ${where}`;
    if (returning) sql += ` returning ${selectList(sel)}`;
    const result = await withRole(claims, (c) => c.query(sql, values));
    const rows = result.rows;
    if (prefer.includes('count=exact')) res.setHeader('Content-Range', result.rowCount ? `0-${result.rowCount - 1}/${result.rowCount}` : '*/0');
    return returning ? respondRows(req, res, rows) : json(res, 204, undefined);
  }
  json(res, 405, { message: 'method not allowed' });
}

async function handleAuth(req, res, url, bearer) {
  const p = url.pathname.replace('/auth/v1/', '');
  if (p === 'signup' && req.method === 'POST') {
    const { email, password, data } = JSON.parse((await readBody(req)).toString());
    if (!email || !password || password.length < 6) return json(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
    try {
      const { rows } = await pool.query(
        `insert into auth.users (email, encrypted_password, raw_user_meta_data)
         values (lower($1), extensions.crypt($2, extensions.gen_salt('bf')), $3) returning *`,
        [email, password, data ?? {}],
      );
      return json(res, 200, session(rows[0]));
    } catch (e) {
      if (e.code === '23505') return json(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
      throw e;
    }
  }
  if (p === 'token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type');
    const b = JSON.parse((await readBody(req)).toString());
    if (grant === 'password') {
      const { rows } = await pool.query(
        `select * from auth.users where email = lower($1) and encrypted_password = extensions.crypt($2, encrypted_password)`,
        [b.email, b.password],
      );
      if (!rows.length) return json(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials', error: 'invalid_grant', error_description: 'Invalid login credentials' });
      return json(res, 200, session(rows[0]));
    }
    if (grant === 'refresh_token') {
      const uid = refreshTokens.get(b.refresh_token);
      if (!uid) return json(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      refreshTokens.delete(b.refresh_token);
      const { rows } = await pool.query('select * from auth.users where id = $1', [uid]);
      return json(res, 200, session(rows[0]));
    }
  }
  if (p === 'user' && req.method === 'GET') {
    const claims = verify(bearer);
    if (!claims?.sub) return json(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
    const { rows } = await pool.query('select * from auth.users where id = $1', [claims.sub]);
    if (!rows.length) return json(res, 404, { code: 404, msg: 'User not found' });
    return json(res, 200, userJson(rows[0]));
  }
  if (p === 'user' && req.method === 'PUT') {
    const claims = verify(bearer);
    if (!claims?.sub) return json(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
    const b = JSON.parse((await readBody(req)).toString());
    if (b.password) await pool.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where id = $1`, [claims.sub, b.password]);
    const { rows } = await pool.query('select * from auth.users where id = $1', [claims.sub]);
    return json(res, 200, userJson(rows[0]));
  }
  if (p === 'logout') return json(res, 204, undefined);
  json(res, 404, { msg: `auth route ${p} not implemented in dev gateway` });
}

async function handleStorage(req, res, url, claims) {
  const p = decodeURIComponent(url.pathname.replace('/storage/v1/object/', ''));
  if (req.method === 'GET' && p.startsWith('public/')) {
    const [bucket, ...rest] = p.slice(7).split('/');
    const { rows } = await pool.query(
      `select o.data, o.content_type from storage.objects o join storage.buckets b on b.id = o.bucket_id
       where b.public and o.bucket_id = $1 and o.name = $2`,
      [bucket, rest.join('/')],
    );
    if (!rows.length) return json(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    res.writeHead(200, { 'Content-Type': rows[0].content_type ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=60' });
    return res.end(rows[0].data);
  }
  if (req.method === 'POST' || req.method === 'PUT') {
    const [bucket, ...rest] = p.split('/');
    const name = rest.join('/');
    const raw = await readBody(req);
    let bytes = raw;
    let type = req.headers['content-type'] ?? 'application/octet-stream';
    if (type.startsWith('multipart/form-data')) {
      const form = await new Request('http://x', { method: 'POST', headers: { 'content-type': type }, body: raw }).formData();
      const file = [...form.values()].find((v) => typeof v === 'object');
      bytes = Buffer.from(await file.arrayBuffer());
      type = file.type || 'application/octet-stream';
    }
    const upsert = req.headers['x-upsert'] === 'true';
    const sql = `insert into storage.objects (bucket_id, name, owner, content_type, data) values ($1, $2, $3, $4, $5)
       ${upsert ? 'on conflict (bucket_id, name) do update set data = excluded.data, content_type = excluded.content_type' : ''} returning id`;
    const { rows } = await withRole(claims, (c) => c.query(sql, [bucket, name, claims.sub ?? null, type, bytes]));
    return json(res, 200, { Key: `${bucket}/${name}`, Id: rows[0].id });
  }
  json(res, 404, { message: 'storage route not implemented in dev gateway' });
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const bearer = (req.headers.authorization ?? '').replace(/^Bearer /i, '');
    const claims = verify(bearer) ?? { role: 'anon' };
    try {
      if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url, bearer);
      if (url.pathname.startsWith('/rest/v1/')) return await handleRest(req, res, url, claims);
      if (url.pathname.startsWith('/storage/v1/object/')) return await handleStorage(req, res, url, claims);
      json(res, 404, { message: 'not found' });
    } catch (e) {
      if (process.env.DEBUG) console.error(req.method, req.url, e.message);
      pgError(res, e);
    }
  })
  .listen(PORT, () => {
    console.log(`Supabase dev gateway em http://localhost:${PORT}`);
    console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`);
  });
