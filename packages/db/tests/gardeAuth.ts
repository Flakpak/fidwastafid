import assert from "node:assert/strict";
import { refuserUrlSupabase } from "../src/gardeAuth.js";

const refusees = [
  "postgres://postgres:x@db.exemple.supabase.co:5432/postgres",
  "postgresql://postgres.exemple:x@aws-0-eu-west-1.pooler.supabase.com:5432/postgres",
  "postgres://u:x@localhost:5432/base?host=db.exemple.supabase.co",
  "pas une adresse",
];
for (const url of refusees) assert.throws(() => refuserUrlSupabase(url), /refusées/, url.replace(/:x@/, "@"));
for (const url of ["postgres://u:x@postgres:5432/fidwastafid_recette", "postgres://u:x@localhost:5432/t"]) {
  assert.doesNotThrow(() => refuserUrlSupabase(url));
}
console.log("  ok  - garde des migrations auth : adresses Supabase refusées, bases locales acceptées");
