import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from '@tanstack/react-start';

import { securityHeaders } from './security-headers';

const headersMiddleware = createMiddleware().server(async ({ next }) => {
  const nonce = btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  );
  const result = await next({ context: { nonce } });
  const headers = securityHeaders({
    nonce,
    apiUrl: process.env.PUBLIC_API_URL ?? 'http://localhost:3005',
    production: process.env.NODE_ENV === 'production',
  });
  for (const [name, value] of Object.entries(headers))
    result.response.headers.set(name, value);
  return result;
});

// Con un `start.ts` Start non aggiunge più da sé la protezione CSRF delle
// server function: va elencata qui.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
});

export const startInstance = createStart(() => ({
  requestMiddleware: [headersMiddleware, csrfMiddleware],
}));
