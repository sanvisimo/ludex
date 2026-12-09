import { ORPCError } from '@orpc/client';

export function hasErrorCode(error: unknown, code: string) {
  return error instanceof ORPCError && error.code === code;
}

/** La `reason` che il server mette in `data` per dire cosa non va. */
export function errorReason(error: unknown) {
  if (!(error instanceof ORPCError)) return undefined;
  const data = error.data as { reason?: unknown } | undefined;
  return typeof data?.reason === 'string' ? data.reason : undefined;
}
