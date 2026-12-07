import dns from 'node:dns';
import serverless from 'serverless-http';
import { createSupabaseStore } from '../../server/supabaseStore.js';
import { createApp } from '../../server/app.js';

dns.setDefaultResultOrder('ipv4first');

let storeInstance = null;
let slsHandler = null;
let seededPromise = null;

function initServerless() {
  if (slsHandler && storeInstance) {
    return { store: storeInstance, sls: slsHandler };
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('your-project-id')) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Netlify Site Environment Variables.'
    );
  }

  if (supabaseKey.startsWith('sb_publishable_')) {
    throw new Error(
      'Invalid Supabase key: SUPABASE_SERVICE_ROLE_KEY is set to a publishable key (sb_publishable_...). Use your Secret key (sb_secret_... or service_role).'
    );
  }

  storeInstance = createSupabaseStore(supabaseUrl, supabaseKey);
  const app = createApp(storeInstance);
  slsHandler = serverless(app);

  return { store: storeInstance, sls: slsHandler };
}

function normalizeApiPath(rawPath) {
  if (!rawPath) return '/api/health';
  if (rawPath.startsWith('/.netlify/functions/api')) {
    const rest = rawPath.replace(/^\/\.netlify\/functions\/api/, '') || '/';
    return rest.startsWith('/api') ? rest : `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
  }
  return rawPath.startsWith('/api') ? rawPath : `/api${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}`;
}

export const handler = async (event, context) => {
  try {
    const { store, sls } = initServerless();

    if (!seededPromise) {
      seededPromise = store.ensureSeeded().catch((err) => {
        seededPromise = null;
        throw err;
      });
    }
    await seededPromise;

    const normalizedPath = normalizeApiPath(event.requestPath || event.path || event.rawPath);
    const normalizedEvent = {
      ...event,
      path: normalizedPath,
      ...(event.requestPath ? { requestPath: normalizedPath } : {}),
      ...(event.rawPath ? { rawPath: normalizedPath } : {}),
    };

    return await sls(normalizedEvent, context);
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Server initialization failed' }),
    };
  }
};
