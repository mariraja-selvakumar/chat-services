import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

import { Public } from '../../common/public.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

class Routes {
  @Public()
  open(this: void): void {}

  closed(this: void): void {}
}

function contextFor(handler: () => void): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Routes,
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(new Reflector());
  const passport = Object.getPrototypeOf(
    JwtAuthGuard.prototype,
  ) as InstanceType<ReturnType<typeof AuthGuard>>;

  afterEach(() => jest.restoreAllMocks());

  it('lets a public route through without checking a token', () => {
    const check = jest.spyOn(passport, 'canActivate');

    expect(guard.canActivate(contextFor(Routes.prototype.open))).toBe(true);
    expect(check).not.toHaveBeenCalled();
  });

  it('checks the token everywhere else', () => {
    const check = jest.spyOn(passport, 'canActivate').mockReturnValue(false);

    expect(guard.canActivate(contextFor(Routes.prototype.closed))).toBe(false);
    expect(check).toHaveBeenCalled();
  });
});
