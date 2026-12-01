import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { pool } from './db.js';

const config = loadConfig();
const server = createApp({ config }).listen(config.port, config.host, () => {
  console.log(`Sweety API listening on http://${config.host}:${config.port}`);
});

function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
