/** Creates the blog tables. Safe to re-run — everything is `if not exists`. */
import { config } from "dotenv";
config({ path: ".env.local" });

import fs from "fs/promises";
import path from "path";

async function main() {
  const { pool } = await import("../src/lib/db");
  const sql = await fs.readFile(path.join(process.cwd(), "docs/blog-schema.sql"), "utf8");
  await pool.query(sql);
  const { rows } = await pool.query<{ table_name: string }>(
    `select table_name from information_schema.tables
     where table_name like 'blog\\_%' order by table_name`
  );
  console.log("blog tables:", rows.map((r) => r.table_name).join(", "));
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
