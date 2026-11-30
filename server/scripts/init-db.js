import fs from 'node:fs';
import { pool } from '../src/db.js';

await pool.query(fs.readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
console.log('Database tables are ready.');
await pool.end();
