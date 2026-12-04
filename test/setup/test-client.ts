import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';

export interface TestUser {
  id: string;
  token: string;
}

/** A user obtained through the real register and login endpoints. */
export async function signUp(
  app: INestApplication<App>,
  name: string,
): Promise<TestUser> {
  const server = () => request(app.getHttpServer());
  const credentials = {
    email: `${name}@example.test`,
    password: 'a long password',
  };
  await server()
    .post('/auth/register')
    .send({ ...credentials, displayName: name })
    .expect(201);
  const login = await server()
    .post('/auth/login')
    .send(credentials)
    .expect(200);
  const body = login.body as { userId: string; accessToken: string };
  return { id: body.userId, token: body.accessToken };
}
