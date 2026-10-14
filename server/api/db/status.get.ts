/**
 * Lightweight connectivity check for the SQLite database.
 * GET /api/db/status -> { ok, file, tables }
 */
export default defineEventHandler(() => {
  const db = useDatabase()
  const rows = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as { name: string }[]

  return {
    ok: true,
    file: useRuntimeConfig().sqlitePath,
    tables: rows.map((row) => row.name),
  }
})
