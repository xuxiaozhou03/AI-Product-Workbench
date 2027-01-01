import Database from "@tauri-apps/plugin-sql";

const DATABASE_URL = "sqlite:workbench.db";

let databasePromise: Promise<Database> | undefined;

/**
 * Load the app-local SQLite database. Schema migrations are registered by
 * the Rust SQL plugin builder and run by the plugin before this resolves.
 */
export function getDatabase(): Promise<Database> {
  databasePromise ??= Database.load(DATABASE_URL).catch((error: unknown) => {
    databasePromise = undefined;
    throw new Error("无法打开本地工作区数据库", { cause: error });
  });
  return databasePromise;
}

