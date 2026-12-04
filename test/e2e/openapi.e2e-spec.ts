import { INestApplication } from '@nestjs/common';
import { OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { App } from 'supertest/types';

import { openApiOptions } from '../../src/app.setup';
import { createApp } from '../setup/create-app';

// Keeps Swagger in step with docs/05-api-specification.md.
describe('OpenAPI document (e2e)', () => {
  let app: INestApplication<App>;
  let document: OpenAPIObject;

  beforeAll(async () => {
    app = await createApp();
    document = SwaggerModule.createDocument(app, openApiOptions());
  });

  afterAll(async () => {
    await app.close();
  });

  interface Operation {
    responses: Record<string, unknown>;
    security?: unknown[];
    requestBody?: { required?: boolean };
    parameters?: { name: string; schema?: Record<string, unknown> }[];
  }

  const operation = (route: string): Operation => {
    const [method, path] = route.split(' ');
    return (document.paths[path] as unknown as Record<string, Operation>)[
      method
    ];
  };

  const ascending = (a: number, b: number) => a - b;

  const expected: [string, number[]][] = [
    ['post /auth/register', [201, 400, 409, 413, 415, 429]],
    ['post /auth/login', [200, 400, 401, 413, 415, 429]],
    ['post /auth/refresh', [200, 400, 401, 413, 415, 429]],
    ['post /auth/logout', [204, 400, 413, 415]],
    ['post /chat/create', [200, 201, 400, 401, 404, 413, 415]],
    ['get /chat/{chatId}/members', [200, 400, 401, 404]],
    ['post /chat/{chatId}/members', [201, 400, 401, 403, 404, 409, 413, 415]],
    ['delete /chat/{chatId}/members/{userId}', [204, 400, 401, 403, 404]],
    ['post /chat/{chatId}/message/send', [201, 400, 401, 404, 413, 415]],
    ['get /chat/{chatId}/messages', [200, 400, 401, 404]],
    [
      'post /chat/{chatId}/message/{messageId}/read',
      [200, 400, 401, 404, 413, 415],
    ],
    ['post /chat/{chatId}/lastseen', [200, 400, 401, 404, 413, 415]],
    ['get /user/{userId}/chats', [200, 400, 401, 403]],
  ];

  it.each(expected)('%s lists its status codes', (route, statuses) => {
    // Every operation can also fail unexpectedly or lose a data store.
    expect(
      Object.keys(operation(route).responses).map(Number).sort(ascending),
    ).toEqual([...statuses, 500, 503].sort(ascending));
  });

  it('covers every operation', () => {
    const count = Object.values(document.paths).reduce(
      (total, methods) => total + Object.keys(methods).length,
      0,
    );

    expect(count).toBe(expected.length);
  });

  it.each(expected.map(([route]) => route))(
    '%s says whether it needs a token',
    (route) => {
      expect(Boolean(operation(route).security?.length)).toBe(
        !route.includes('/auth/'),
      );
    },
  );

  it('does not require a body where none is taken', () => {
    for (const route of [
      'post /chat/{chatId}/message/{messageId}/read',
      'post /chat/{chatId}/lastseen',
    ]) {
      expect(operation(route).requestBody?.required).toBe(false);
    }
  });

  it('describes the format of every path parameter', () => {
    for (const [route] of expected) {
      const inPath = [...route.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      for (const name of inPath) {
        const schema = operation(route).parameters?.find(
          (parameter) => parameter.name === name,
        )?.schema;
        expect({ route, name, schema }).toMatchObject({
          schema:
            name === 'messageId'
              ? { type: 'string', pattern: '^[A-Za-z0-9]{20}$' }
              : { type: 'string', format: 'uuid' },
        });
      }
    }
  });
});
