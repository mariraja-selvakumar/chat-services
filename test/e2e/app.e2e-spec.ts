import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { IsInt, Min } from 'class-validator';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { AppModule } from '../../src/app.module';
import { Public } from '../../src/common/public.decorator';
import { configureApp } from '../../src/app.setup';

class ProbeDto {
  @IsInt()
  @Min(1)
  count!: number;
}

// Exists only in this test, to exercise the global pipe and exception filter.
@Public()
@Controller('probe')
class ProbeController {
  @Post()
  echo(@Body() body: ProbeDto): { isDto: boolean; count: number } {
    return { isDto: body instanceof ProbeDto, count: body.count };
  }

  @Get('crash')
  crash(): never {
    throw new Error('internal detail that must not leak');
  }
}

async function createApp(options: {
  swaggerEnabled: boolean;
}): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>({
    logger: false,
  });
  // Make the result independent of the developer's shell. Applied after
  // compile(), because the database settings are read from ConfigService too.
  jest
    .spyOn(moduleRef.get(ConfigService), 'get')
    .mockReturnValue(options.swaggerEnabled);
  configureApp(app);
  await app.init();
  return app;
}

describe('Application (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp({ swaggerEnabled: false });
  });

  afterAll(async () => {
    await app.close();
  });

  it('sends security headers', async () => {
    const response = await request(app.getHttpServer()).get('/probe');

    expect(response.headers).toMatchObject({
      'content-security-policy': expect.any(String) as string,
      'strict-transport-security': expect.any(String) as string,
      'x-content-type-options': 'nosniff',
    });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('connects to the database', async () => {
    const dataSource = app.get<DataSource>(getDataSourceToken());

    await expect(dataSource.query('SELECT 1 AS one')).resolves.toEqual([
      { one: 1 },
    ]);
  });

  it('answers unknown routes with 404', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(404);

    expect(response.body).toMatchObject({ statusCode: 404 });
  });

  it('accepts a valid body and transforms it into the DTO', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .send({ count: 2 })
      .expect(201, { isDto: true, count: 2 });
  });

  it('rejects an invalid body with 400', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .send({ count: 0 })
      .expect(400);
  });

  it('rejects unknown properties with 400', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .send({ count: 1, extra: true })
      .expect(400);
  });

  it('rejects malformed JSON with 400', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .set('Content-Type', 'application/json')
      .send('{"count":')
      .expect(400);
  });

  it('rejects an oversized body with 413', async () => {
    await request(app.getHttpServer())
      .post('/probe')
      .send({ count: 1, padding: 'x'.repeat(200_000) })
      .expect(413);
  });

  it('hides details of unexpected errors', async () => {
    await request(app.getHttpServer()).get('/probe/crash').expect(500, {
      statusCode: 500,
      message: 'Internal server error',
      error: 'Internal Server Error',
    });
  });

  it('does not serve Swagger unless enabled', async () => {
    await request(app.getHttpServer()).get('/docs-json').expect(404);
  });
});

describe('Swagger (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp({ swaggerEnabled: true });
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the OpenAPI document when enabled', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);

    expect(response.body).toMatchObject({ info: { title: 'chat-services' } });
  });
});
