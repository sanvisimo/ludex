import './env';

import { serve } from '@hono/node-server';
import { onError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { auth, CURRENT_PASSWORD_HEADER } from '@repo/auth';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

import { startEventRelay } from './lib/events';
import { router } from './rpc/router';

const webUrl = process.env.WEB_URL ?? 'http://localhost:8085';
const port = Number(process.env.API_PORT ?? 3005);

const app = new Hono();

// L'API risponde JSON e reindirizzamenti, mai pagine: la CSP non lascia
// caricare niente. HSTS lo mette Cloudflare, e `crossOriginResourcePolicy`
// resta spento perché in sviluppo il web sta su un'altra origine.
app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
    crossOriginResourcePolicy: false,
    strictTransportSecurity: false,
  }),
);

const rpc = new RPCHandler(router, {
  interceptors: [onError((error) => console.error(error))],
});

// Le richieste di Better Auth portano il cookie di sessione, quindi servono
// origine esplicita e credentials: con "*" il browser le rifiuta.
app.use(
  '/api/auth/*',
  cors({
    origin: webUrl,
    credentials: true,
    // `x-captcha-response` porta il token di Turnstile (rilascio): senza, il
    // preflight lo rifiuta e accesso e registrazione non partono.
    // L'altra porta la password di chi aggiunge una passkey.
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'x-captcha-response',
      CURRENT_PASSWORD_HEADER,
    ],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
  }),
);

// Il core di Better Auth è un handler fetch standard: su Hono si monta diretto.
app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

// Stesso trattamento CORS dell'auth: le chiamate oRPC portano il cookie di
// sessione, quindi origine esplicita e credentials.
app.use(
  '/rpc/*',
  cors({
    origin: webUrl,
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
  }),
);

app.use('/rpc/*', async (c, next) => {
  // Gli header grezzi sono tutto il contesto iniziale: la sessione la risolvono
  // i middleware oRPC in rpc/context.ts.
  const { matched, response } = await rpc.handle(c.req.raw, {
    prefix: '/rpc',
    context: { headers: c.req.raw.headers },
  });

  if (matched) return c.newResponse(response.body, response);
  await next();
});

app.get('/health', (c) => c.json({ status: 'ok' }));

// Gli eventi del worker, smistati alle pagine aperte: vedi lib/events.ts.
startEventRelay();

serve({ fetch: app.fetch, port }, ({ port }) => {
  console.log(`api in ascolto su http://localhost:${port}`);
});
