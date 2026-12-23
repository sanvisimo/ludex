type Options = {
  nonce: string;
  /** Dove rispondono auth e oRPC: in sviluppo è un'altra origine. */
  apiUrl: string;
  /** In sviluppo Vite inserisce script suoi, senza nonce. */
  production: boolean;
};

/**
 * Le intestazioni di sicurezza delle pagine. HSTS non è qui: lo mette
 * Cloudflare, che copre anche i file statici e i domini che reindirizzano.
 */
export function securityHeaders({ nonce, apiUrl, production }: Options) {
  const csp = [
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    // Turnstile e i trailer.
    'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com',
    ...(production
      ? [
          "default-src 'self'",
          `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
          // Tamagui e React scrivono stili negli attributi.
          "style-src 'self' 'unsafe-inline'",
          // Le copertine arrivano dai negozi, ognuno con più domini.
          "img-src 'self' data: blob: https:",
          "font-src 'self' data:",
          `connect-src 'self' ${new URL(apiUrl).origin}`,
        ]
      : []),
  ];

  return {
    'content-security-policy': csp.join('; '),
    'x-content-type-options': 'nosniff',
    // Non `no-referrer`: senza dominio di provenienza YouTube rifiuta i video.
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  };
}
