import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';

import { User } from './entities/user.entity';
import { UsersService } from './users.service';

const newUser = {
  email: 'a@example.test',
  passwordHash: 'hash',
  displayName: 'A',
};

function driverError(code: string, constraint: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('failed'), { code, constraint }),
  );
}

describe('UsersService', () => {
  const repository = { save: jest.fn(), findOne: jest.fn() };
  let service: UsersService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repository },
      ],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  it('turns a duplicate email into a conflict', async () => {
    repository.save.mockRejectedValue(driverError('23505', 'uq_users_email'));

    await expect(service.create(newUser)).rejects.toThrow(ConflictException);
  });

  it.each([
    ['another unique constraint', driverError('23505', 'pk_users')],
    ['another database error', driverError('23514', 'uq_users_email')],
    ['an unrelated error', new Error('down')],
  ])('passes on %s', async (_case, error) => {
    repository.save.mockRejectedValue(error);

    await expect(service.create(newUser)).rejects.toBe(error);
  });

  it('selects only the id and hash for a login', async () => {
    await service.findCredentialsByEmail('a@example.test');

    expect(repository.findOne).toHaveBeenCalledWith({
      where: { email: 'a@example.test' },
      select: { id: true, passwordHash: true },
    });
  });
});
