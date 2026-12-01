import 'dotenv/config';
import pg from 'pg';

// Return DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifts).
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Without a listener, an error on an idle connection (e.g. the database restarting) would crash the process.
pool.on('error', (err) => console.error('Unexpected database connection error:', err.message));
