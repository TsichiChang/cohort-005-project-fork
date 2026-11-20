import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

// The connection is opened lazily, on first use. Opening it at module scope
// made this module side-effectful, which meant Rollup could not drop it from
// the client bundle when a route imported a service purely for its loader —
// dragging better-sqlite3 into the browser. Keep this file side-effect free.
let connection: Database.Database | undefined;

export function getSqlite() {
  if (!connection) {
    connection = openDatabase("data.db");
    connection.pragma("journal_mode = WAL");
    connection.pragma("foreign_keys = ON");
  }
  return connection;
}

// better-sqlite3 loads its native binding the first time a database opens.
// If npm skipped its install script (ignore-scripts=true in your npm config),
// the binding was never built and the raw error does not say why.
function openDatabase(filename: string) {
  try {
    return new Database(filename);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("Could not locate the bindings file")
    ) {
      throw new Error(
        "better-sqlite3's native binding is missing. npm probably skipped its " +
          "install script (check for ignore-scripts=true in your npm config). " +
          "Rebuild it with: npm rebuild better-sqlite3 --ignore-scripts=false",
        { cause: error }
      );
    }
    throw error;
  }
}

type AppDb = ReturnType<typeof drizzle<typeof schema>>;

let instance: AppDb | undefined;

function getDb() {
  if (!instance) {
    instance = drizzle(getSqlite(), { schema });
  }
  return instance;
}

function closeCurrentDatabase() {
  const sqlite = connection;
  connection = undefined;
  instance = undefined;

  if (sqlite?.open) {
    sqlite.close();
  }
}

async function getDefaultMigrationsFolder() {
  const [{ fileURLToPath }, path] = await Promise.all([
    import("url"),
    import("path"),
  ]);
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../drizzle"
  );
}

export type TestDatabaseBinding = {
  db: AppDb;
  sqlite: Database.Database;
  close: () => void;
};

/**
 * Test-only seam: bind the shared `db` proxy to a fresh in-memory SQLite
 * database migrated with the same Drizzle migrations as the app database.
 */
export async function bindDbToInMemoryForTests(
  migrationsFolder?: string
): Promise<TestDatabaseBinding> {
  closeCurrentDatabase();

  const sqlite = openDatabase(":memory:");
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const nextInstance = drizzle(sqlite, { schema });
  connection = sqlite;
  instance = nextInstance;

  try {
    const [{ migrate }, resolvedMigrationsFolder] = await Promise.all([
      import("drizzle-orm/better-sqlite3/migrator"),
      migrationsFolder
        ? Promise.resolve(migrationsFolder)
        : getDefaultMigrationsFolder(),
    ]);
    migrate(nextInstance, { migrationsFolder: resolvedMigrationsFolder });
  } catch (error) {
    closeCurrentDatabase();
    throw error;
  }

  return { db, sqlite, close: resetDbForTests };
}

export function resetDbForTests() {
  closeCurrentDatabase();
}

export const db = /* @__PURE__ */ new Proxy({} as ReturnType<typeof getDb>, {
  get(_target, prop) {
    const target = getDb();
    const value = Reflect.get(target, prop);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
