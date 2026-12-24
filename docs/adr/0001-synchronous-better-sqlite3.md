# Synchronous SQLite access through better-sqlite3

The API serves one small shop, so a single local SQLite file is enough and we access it with Drizzle over `better-sqlite3`. We chose it over the asynchronous `@libsql/client`, which can also reach a remote Turso database, because we do not need remote access and synchronous code is simpler. Switching later is expensive: every query and transaction would have to become asynchronous.
