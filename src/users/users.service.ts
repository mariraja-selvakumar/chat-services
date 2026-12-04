import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { isUniqueViolation } from '../database/unique-violation';
import { User } from './entities/user.entity';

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
