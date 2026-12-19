import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  if (process.env.ERP_DB_PATH) return process.env.ERP_DB_PATH;
  const localPath = path.join(process.cwd(), "erp.db");
  if (process.env.VERCEL || process.env.NETLIFY) {
    return "/tmp/ycce_erp.db";
  }
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return localPath;
  } catch {
    return "/tmp/ycce_erp.db";
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  const schemaPath = path.join(process.cwd(), "database", "schema.sql");
  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, "utf-8");
    db.exec(schemaSql);
  }

  // Safe additive migration for existing SQLite DBs
  const allocCols = db.prepare("PRAGMA table_info(mentor_allocations)").all() as Array<{ name: string }>;
  const colNames = new Set(allocCols.map((c) => c.name));
  if (!colNames.has("match_score")) {
    db.exec("ALTER TABLE mentor_allocations ADD COLUMN match_score REAL NOT NULL DEFAULT 0;");
  }
  if (!colNames.has("match_reason")) {
    db.exec("ALTER TABLE mentor_allocations ADD COLUMN match_reason TEXT NOT NULL DEFAULT '';");
  }

  dbInstance = db;
  return db;
}

export function resetDbConnection(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

export function logAudit(
  db: DatabaseSync,
  params: {
    actorUserId: string | null;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    details?: Record<string, unknown>;
    status?: "SUCCESS" | "DENIED" | "FAILED";
  }
): void {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, resource_id, details_json, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorUserId,
    params.actorRole,
    params.action,
    params.resourceType,
    params.resourceId ?? null,
    JSON.stringify(params.details ?? {}),
    params.status ?? "SUCCESS"
  );
}
