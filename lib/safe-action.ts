import { createSafeActionClient } from 'next-safe-action';
import { z } from 'zod';
import { logger } from '@/lib/logger';

export type ActionErrorCode =
  | 'rate_limited'
  | 'validation'
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'action_error'
  | 'internal';

export interface ActionErrorPayload {
  code: ActionErrorCode;
  message: string;
  /** Present only when code === 'rate_limited'. */
  retryAfterMs?: number;
}

export class ActionError extends Error {
  readonly code: ActionErrorCode;
  constructor(code: ActionErrorCode, message: string) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
  }
}

export class RateLimitError extends ActionError {
  readonly retryAfterMs: number;
  constructor(retryAfterMs: number, message = 'Too many requests, please slow down.') {
    super('rate_limited', message);
    this.name = 'RateLimitError';
    this.retryAfterMs = retryAfterMs;
  }
}

export class UnauthorizedError extends ActionError {
  constructor(message = 'You need to sign in to do that.') {
    super('unauthorized', message);
    this.name = 'UnauthorizedError';
  }
}

export class NotFoundError extends ActionError {
  constructor(message = 'Not found.') {
    super('not_found', message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends ActionError {
  constructor(message = 'Conflict.') {
    super('conflict', message);
    this.name = 'ConflictError';
  }
}

export const actionClient = createSafeActionClient({
  defaultValidationErrorsShape: 'flattened',
  handleServerError(e): ActionErrorPayload {
    if (e instanceof RateLimitError) {
      return { code: 'rate_limited', message: e.message, retryAfterMs: e.retryAfterMs };
    }
    if (e instanceof ActionError) {
      return { code: e.code, message: e.message };
    }
    logger.error({ err: e }, 'safe-action: unhandled server error');
    return { code: 'internal', message: 'Something went wrong. Please try again.' };
  },
  defineMetadataSchema() {
    return z.object({ actionName: z.string() });
  },
});
