import 'dotenv/config';
import dns from 'node:dns';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSupabaseStore } from './supabaseStore.js';
import { createApp } from './app.js';

dns.setDefaultResultOrder('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const staticDir = path.join(rootDir, 'client', 'dist');
const port = Number(process.env.PORT || 4000);

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ''
).trim();

if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('your-project-id')) {
  console.error('\n[Supabase Setup Required]');
  console.error('1. Copy .env.example to .env in the project root.');
  console.error('2. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.');
  console.error('3. Run supabase/schema.sql in your Supabase Dashboard -> SQL Editor.');
  console.error('4. Re-run: npm start\n');
  process.exit(1);
}

if (supabaseKey.startsWith('sb_publishable_')) {
  console.error('\n[Wrong Supabase Key in .env]');
  console.error('You pasted a Publishable key (sb_publishable_...) in SUPABASE_SERVICE_ROLE_KEY.');
  console.error('This backend requires the Secret key (sb_secret_...) or legacy service_role key.');
  console.error('Go to Supabase Dashboard -> Project Settings -> API Keys -> Secret keys, copy it into .env, and re-run npm start.\n');
  process.exit(1);
}

const store = createSupabaseStore(supabaseUrl, supabaseKey);

try {
  await store.ensureSeeded();
} catch (err) {
  console.error('\n[Supabase Connection Error]');
  console.error(err.message);
  if (err.cause) console.error('Cause:', err.cause.code || err.cause.message || err.cause);
  process.exit(1);
}

const app = createApp(store, { staticDir });

const server = app.listen(port, () => {
  console.log('');
  console.log('==========================================================');
  console.log('  Retail Billing & POS Server is READY (Supabase)');
  console.log(`  Open in browser : http://localhost:${port}`);
  console.log(`  Supabase URL    : ${supabaseUrl}`);
  console.log('  Status          : Running (Press Ctrl+C to stop)');
  console.log('==========================================================');
  console.log('');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${port} is already in use.`);
    console.error(`Your POS app may already be running at http://localhost:${port}`);
    process.exit(1);
  }
  throw err;
});
