import { CustomDecorator, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Exempts a route or controller from the global access token check. */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);
