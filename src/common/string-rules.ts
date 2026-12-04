import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { NotContains, ValidateBy, ValidationOptions } from 'class-validator';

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

/**
 * For text stored in PostgreSQL. It counts characters the way varchar does
 * (@MaxLength skips some) and rejects NUL, which PostgreSQL cannot store.
 */
export function StorableText(
  maxLength: number,
  options?: ValidationOptions,
): PropertyDecorator {
  return applyDecorators(
    NotContains('\u0000', {
      message: '$property must not contain NUL characters',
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
