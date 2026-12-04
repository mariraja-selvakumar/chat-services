import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export const NODE_ENVIRONMENTS = ['development', 'test', 'production'] as const;
export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];

/** Only the exact strings "true" and "false" become booleans. */
function BooleanString(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  });
}

/** What the application and the migration CLI both need. */
export class DatabaseEnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  DB_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT: number = 5432;

  @IsString()
  @IsNotEmpty()
  DB_USERNAME!: string;

  @IsString()
  @IsNotEmpty()
  DB_PASSWORD!: string;

  @IsString()
  @IsNotEmpty()
  DB_NAME!: string;

  @BooleanString()
  @IsBoolean()
  DB_SSL: boolean = false;
}

export class EnvironmentVariables extends DatabaseEnvironmentVariables {
  @IsIn(NODE_ENVIRONMENTS)
  NODE_ENV: NodeEnvironment = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @BooleanString()
  @IsBoolean()
  SWAGGER_ENABLED: boolean = false;

  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  /** Seconds. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  JWT_EXPIRES_IN: number = 900;

  /** Seconds. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  REFRESH_TOKEN_EXPIRES_IN: number = 604_800;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER: string = 'chat-services';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE: string = 'chat-services-api';

  @IsString()
  @IsNotEmpty()
  FIREBASE_PROJECT_ID!: string;

  @IsString()
  @IsNotEmpty()
  FIRESTORE_DATABASE_ID: string = '(default)';
}

function validate<T extends object>(
  type: new () => T,
  config: Record<string, unknown>,
): T {
  const environment = plainToInstance(type, config);
  const errors = validateSync(environment);

  if (errors.length > 0) {
    // Constraint messages name the variable but never echo its value.
    const details = errors
      .flatMap((error) => Object.values(error.constraints ?? {}))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return environment;
}

export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  return validate(EnvironmentVariables, config);
}

export function validateDatabaseEnvironment(
  config: Record<string, unknown>,
): DatabaseEnvironmentVariables {
  return validate(DatabaseEnvironmentVariables, config);
}
