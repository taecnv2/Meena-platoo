import { ConflictException } from '@nestjs/common';
import { businessYear } from './business-date.util';
import { isDuplicateKeyError } from './mongo-error.util';

const MAX_TRIES = 5;

/**
 * Creates a document numbered PREFIX-YEAR-0001 in order. Two people saving at once get the same
 * number; the unique index refuses the second, which counts again. Only put the insert in
 * `create`: notify and audit after this returns, so a retry never repeats them.
 */
export async function createWithCode<T>(options: {
  prefix: string;
  count: (pattern: RegExp) => Promise<number>;
  create: (code: string) => Promise<T>;
  conflictMessage: string;
}): Promise<T> {
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
    const series = `${options.prefix}-${businessYear()}-`;
    const used = await options.count(new RegExp(`^${series}`));
    try {
      return await options.create(
        `${series}${String(used + 1).padStart(4, '0')}`,
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }
  throw new ConflictException(options.conflictMessage);
}
