import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()

try {
  // Emulate the auth roles and identity Supabase sets for PostgREST requests.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
  `)
  for (const file of [
    '../supabase/migrations/20261220090000_hobbybud.sql',
    '../supabase/migrations/20261231101330_chat.sql',
    './test-db.sql',
  ]) {
    await db.exec(await readFile(new URL(file, import.meta.url), 'utf8'))
  }
  console.log('Database checks passed (PostgreSQL via PGlite).')
} finally {
  await db.close()
}
