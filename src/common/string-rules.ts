import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateBy, ValidationOptions } from 'class-validator';

function transformString(change: (value: string) => string): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? change(value) : value,
  );
}

export function Trimmed(): PropertyDecorator {
  return transformString((value) => value.trim());
}

export function NormalizedEmail(): PropertyDecorator {
  return transformString((value) => value.trim().toLowerCase());
}

// NUL, which PostgreSQL cannot store, and unpaired surrogates, which are not
// valid text and make Firestore fail.
// Matching the control character is the point.
// oxlint-disable-next-line eslint/no-control-regex
const UNSTORABLE = /[\u0000\p{Surrogate}]/u;

/**
 * For text that is stored. It counts characters the way varchar does
 * (@MaxLength skips some) and rejects what the databases cannot hold.
 */
export function StorableText(
  maxLength: number,
  options?: ValidationOptions,
): PropertyDecorator {
  return applyDecorators(
    ValidateBy({
      name: 'storableCharacters',
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !UNSTORABLE.test(value),
        defaultMessage: () => '$property contains characters that are not text',
      },
    }),
    ValidateBy(
      {
        name: 'maxCharacters',
        validator: {
          validate: (value: unknown) =>
            // Code points are what PostgreSQL counts, so splitting them is meant.
            // oxlint-disable-next-line typescript/no-misused-spread
            typeof value === 'string' && [...value].length <= maxLength,
          defaultMessage: () =>
            `$property must be at most ${maxLength} characters`,
        },
      },
      options,
    ),
  );
}

/** UUIDs compare as text here, so use one letter case. Handles arrays too. */
export function LowercasedIds(): PropertyDecorator {
  const lower = (value: unknown): unknown =>
    typeof value === 'string' ? value.toLowerCase() : value;

  return Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map(lower) : lower(value),
  );
}
