import { minutes } from '@nestjs/throttler';

// Counted per client IP address and per endpoint (D-031).
export const RATE_LIMIT_WINDOW = minutes(1);
export const CREDENTIAL_LIMIT = 5;
export const REFRESH_LIMIT = 20;
