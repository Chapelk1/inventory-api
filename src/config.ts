export interface Config {
  port: number;
  databasePath: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // An empty value counts as unset: SQLite treats an empty path as a
  // temporary database that is deleted on close.
  return {
    port: parsePort(env.PORT || "3000"),
    databasePath: env.DATABASE_PATH || "data/inventory.db",
  };
}

function parsePort(value: string): number {
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be an integer from 1 to 65535, received "${value}"`,
    );
  }

  return port;
}
