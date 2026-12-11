import { createServerFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';

/**
 * L'origine con cui il sito è stato chiesto, per gli indirizzi assoluti delle
 * anteprime. Dietro il proxy l'host e il protocollo veri sono negli header
 * `x-forwarded-*`.
 */
export const getOrigin = createServerFn({ method: 'GET' }).handler(
  () => getRequestUrl({ xForwardedHost: true, xForwardedProto: true }).origin,
);
