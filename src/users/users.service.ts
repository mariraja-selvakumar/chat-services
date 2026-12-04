import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { isUniqueViolation } from '../database/unique-violation';
import { User } from './entities/user.entity';

/** What other users may see. */
export type PublicUser = Pick<User, 'id' | 'displayName'>;

export interface NewUser {
  email: string;
  passwordHash: string;
  displayName: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async create(newUser: NewUser): Promise<User> {
    try {
      return await this.users.save({ ...newUser });
    } catch (error) {
      if (isUniqueViolation(error, 'uq_users_email')) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  /** Pass `manager` inside a transaction to stay on its connection. */
  findPublic(id: string, manager?: EntityManager): Promise<PublicUser | null> {
    const users = manager?.getRepository(User) ?? this.users;
    return users.findOne({
      where: { id },
      select: { id: true, displayName: true },
    });
  }

  async allExist(ids: string[]): Promise<boolean> {
    return (await this.users.countBy({ id: In(ids) })) === ids.length;
  }

  /** The only query that loads a password hash. */
  findCredentialsByEmail(
    email: string,
  ): Promise<Pick<User, 'id' | 'passwordHash'> | null> {
    return this.users.findOne({
      where: { email },
      select: { id: true, passwordHash: true },
    });
  }
}
