import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { openDatabase } from "./db.ts";

const config = loadConfig(process.env);

// Open the database first so that a bad path stops the server at startup.
openDatabase(config.databasePath);

createApp().listen(config.port, (error) => {
  if (error) {
    throw error;
  }

  console.log(`Server is listening on port ${config.port}`);
});
