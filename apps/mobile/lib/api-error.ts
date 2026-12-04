import { ORPCError } from '@orpc/client';

export function hasErrorCode(error: unknown, code: string) {
  return error instanceof ORPCError && error.code === code;
}
