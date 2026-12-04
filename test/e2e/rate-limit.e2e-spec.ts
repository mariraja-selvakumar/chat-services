import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { createApp } from '../setup/create-app';
import { prepareTestDatabase } from '../setup/test-database';

describe('Rate limits (e2e)', () => {
  let app: INestApplication<App>;

  // A new app each time, so that every test starts with empty counters.
  beforeEach(async () => {
    app = await createApp();
    await prepareTestDatabase(app.get<DataSource>(getDataSourceToken()));
  });

  afterEach(async () => {
    await app.close();
  });

  // Invalid bodies still count: the limit applies before validation.
  async function statuses(path: string, times: number): Promise<number[]> {
    const result: number[] = [];
    for (let i = 0; i < times; i += 1) {
      const response = await request(app.getHttpServer())
        .post(`/auth/${path}`)
        .send({});
      result.push(response.status);
    }
    return result;
  }

  it.each([
    ['register', 5],
    ['login', 5],
    ['refresh', 20],
  ])('limits %s to %i requests a minute', async (path, limit) => {
    await expect(statuses(path, limit + 1)).resolves.toEqual([
      ...Array<number>(limit).fill(400),
      429,
    ]);
  });

  it('counts each endpoint separately', async () => {
    await statuses('login', 6);

    await expect(statuses('register', 1)).resolves.toEqual([400]);
  });

  it('does not limit logout', async () => {
    await expect(statuses('logout', 30)).resolves.toEqual(
      Array<number>(30).fill(400),
    );
  });

  it('explains the refusal without internal details', async () => {
    await statuses('login', 5);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({})
      .expect(429, { statusCode: 429, message: 'Too many requests' });
  });
});
