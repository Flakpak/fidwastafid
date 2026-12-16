import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTransaction, getPool, closePool } from "./client.js";
import { refuserUrlSupabase, SQL_MARQUEURS_SUPABASE } from "./gardeAuth.js";

/** Migrations d'authentification, séparées des migrations Supabase (`migrate.ts` ne lit jamais ce dossier). */
export const DOSSIER_AUTH = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations-auth");

export async function appliquerMigrationsAuth(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant.");
  refuserUrlSupabase(url);
  const { rows } = await getPool().query<{ supabase: boolean }>(SQL_MARQUEURS_SUPABASE);
  if (rows[0]?.supabase !== false) throw new Error("Migrations auth refusées : la base porte les marqueurs de Supabase.");

  const fichiers = (await readdir(DOSSIER_AUTH)).filter((f) => f.endsWith(".sql")).sort();
  for (const fichier of fichiers) {
    const sql = await readFile(path.join(DOSSIER_AUTH, fichier), "utf8");
    await withTransaction(async (client) => {
      await client.query("create table if not exists public.schema_migrations_auth (id text primary key, applied_at timestamptz not null default now())");
      await client.query("alter table public.schema_migrations_auth enable row level security");
      const deja = await client.query("select 1 from public.schema_migrations_auth where id = $1", [fichier]);
      if (deja.rowCount) return;
      await client.query(sql);
      await client.query("insert into public.schema_migrations_auth (id) values ($1)", [fichier]);
      console.log(`  ok    - ${fichier}`);
    });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  appliquerMigrationsAuth()
    .then(closePool)
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
