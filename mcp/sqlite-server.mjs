#!/usr/bin/env node
// In-repo MCP server exposing the project's SQLite database over stdio.
// Uses better-sqlite3 (already a project dependency) so it shares the exact
// same driver as the Nuxt server and needs no extra native modules.
//
// Configured for OpenCode in ./opencode.json as the `sqlite` server.
// DB path: env SQLITE_PATH (default data/app.db), resolved from cwd.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'

const configured = process.env.SQLITE_PATH || 'data/app.db'
const file = isAbsolute(configured) ? configured : resolve(process.cwd(), configured)
mkdirSync(dirname(file), { recursive: true })

const db = new Database(file)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

const text = (value) => ({ content: [{ type: 'text', text: value }] })

function firstKeyword(sql) {
  return sql
    .replace(/^\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/)*/g, '')
    .trimStart()
    .split(/\s+/)[0]
    .toUpperCase()
}

function assertAllowed(sql, allowed) {
  const keyword = firstKeyword(sql)
  if (!allowed.includes(keyword)) {
    throw new Error(`Refusing to run ${keyword || 'empty'} here; allowed: ${allowed.join(', ')}`)
  }
}

const tools = [
  {
    name: 'list_tables',
    description: 'List all user tables in the SQLite database.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'describe_table',
    description: 'Show columns, indexes and foreign keys for a table.',
    inputSchema: {
      type: 'object',
      properties: { table: { type: 'string', description: 'Table name' } },
      required: ['table'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_query',
    description: 'Run a read-only query (SELECT / WITH / PRAGMA / EXPLAIN).',
    inputSchema: {
      type: 'object',
      properties: { sql: { type: 'string', description: 'A single read-only SQL statement' } },
      required: ['sql'],
      additionalProperties: false,
    },
  },
  {
    name: 'write_query',
    description: 'Run a single INSERT / UPDATE / DELETE / REPLACE statement. Returns changes count.',
    inputSchema: {
      type: 'object',
      properties: { sql: { type: 'string', description: 'A single write SQL statement' } },
      required: ['sql'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_table',
    description: 'Run a CREATE statement (TABLE / INDEX / VIEW / TRIGGER). Idempotent when using IF NOT EXISTS.',
    inputSchema: {
      type: 'object',
      properties: { sql: { type: 'string', description: 'A single CREATE SQL statement' } },
      required: ['sql'],
      additionalProperties: false,
    },
  },
  {
    name: 'execute_sql',
    description:
      'Run arbitrary DDL/script (e.g. ALTER TABLE, DROP, migrations with several statements). Use with care.',
    inputSchema: {
      type: 'object',
      properties: { sql: { type: 'string', description: 'One or more SQL statements' } },
      required: ['sql'],
      additionalProperties: false,
    },
  },
]

const server = new Server(
  { name: 'personal-management-sqlite', version: '1.0.0' },
  { capabilities: { tools: {} } },
)

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params
  try {
    switch (name) {
      case 'list_tables': {
        const rows = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
          )
          .all()
        return text(JSON.stringify(rows.map((r) => r.name)))
      }
      case 'describe_table': {
        const table = String(args.table)
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) throw new Error(`Invalid table name: ${table}`)
        return text(
          JSON.stringify(
            {
              table,
              columns: db.pragma(`table_info(${table})`),
              indexes: db.pragma(`index_list(${table})`),
              foreignKeys: db.pragma(`foreign_key_list(${table})`),
            },
            null,
            2,
          ),
        )
      }
      case 'read_query': {
        const sql = String(args.sql)
        assertAllowed(sql, ['SELECT', 'WITH', 'PRAGMA', 'EXPLAIN'])
        const rows = db.prepare(sql).all()
        return text(JSON.stringify(rows, null, 2))
      }
      case 'write_query': {
        const sql = String(args.sql)
        assertAllowed(sql, ['INSERT', 'UPDATE', 'DELETE', 'REPLACE'])
        const info = db.prepare(sql).run()
        return text(JSON.stringify({ changes: info.changes, lastInsertRowid: info.lastInsertRowid }))
      }
      case 'create_table': {
        const sql = String(args.sql)
        assertAllowed(sql, ['CREATE'])
        db.exec(sql)
        return text('OK')
      }
      case 'execute_sql': {
        db.exec(String(args.sql))
        return text('OK')
      }
      default:
        throw new Error(`Unknown tool: ${name}`)
    }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: String(error?.message ?? error) }] }
  }
})

const transport = new StdioServerTransport()
await server.connect(transport)
console.error(`[sqlite-mcp] connected to ${file}`)
