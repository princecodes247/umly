import fs from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

function loadDotEnvIfNeeded() {
  if (process.env.DATABASE_URL) return
  const envPath = path.resolve(process.cwd(), '.env')
  if (!fs.existsSync(envPath)) return

  const raw = fs.readFileSync(envPath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex <= 0) continue
    const key = trimmed.slice(0, eqIndex).trim()
    let value = trimmed.slice(eqIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) {
      process.env[key] = value
    }
  }
}

async function main() {
  loadDotEnvIfNeeded()

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    console.error('Error: DATABASE_URL is not set in environment or .env')
    process.exit(1)
  }

  const parsed = new URL(databaseUrl)
  const dbName = parsed.pathname.replace(/^\/+/, '')
  if (!dbName) {
    console.error('Error: DATABASE_URL must include a database name')
    process.exit(1)
  }

  // Connect to the default 'postgres' maintenance database to create the target DB if missing
  const adminUrl = new URL(databaseUrl)
  adminUrl.pathname = '/postgres'

  const adminClient = new Client({ connectionString: adminUrl.toString() })
  await adminClient.connect()
  try {
    const existsRes = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    )
    if (existsRes.rowCount === 0) {
      const quotedName = `"${dbName.replace(/"/g, '""')}"`
      await adminClient.query(`CREATE DATABASE ${quotedName}`)
      console.log(`Created database "${dbName}".`)
    } else {
      console.log(`Database "${dbName}" already exists.`)
    }
  } finally {
    await adminClient.end()
  }

  // Connect to the target database and ensure schema exists
  const targetClient = new Client({ connectionString: databaseUrl })
  await targetClient.connect()
  try {
    await targetClient.query(`
      CREATE TABLE IF NOT EXISTS shared_diagrams (
        id TEXT PRIMARY KEY,
        content_hash TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        diagram_type TEXT NOT NULL,
        nodes JSONB NOT NULL,
        edges JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `)
    console.log('Ensured table "shared_diagrams" exists.')
  } finally {
    await targetClient.end()
  }
}

main().catch((err) => {
  console.error('Failed to initialize database:', err)
  process.exit(1)
})

