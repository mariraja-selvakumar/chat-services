import { ArgumentMetadata, BadRequestException } from '@nestjs/common';

import { RequestShapePipe } from './request-shape.pipe';

describe('RequestShapePipe', () => {
  const pipe = new RequestShapePipe();
  const body: ArgumentMetadata = { type: 'body' };
  const query: ArgumentMetadata = { type: 'query' };
  const nested = (depth: number): unknown =>
    JSON.parse('['.repeat(depth) + ']'.repeat(depth));

  it('passes ordinary requests unchanged', () => {
    const value = { type: 'group', participantIds: ['a', 'b'] };

    expect(pipe.transform(value, body)).toBe(value);
    expect(pipe.transform(undefined, body)).toBeUndefined();
    expect(pipe.transform('text', body)).toBe('text');
  });

  it('allows five levels and refuses six', () => {
    expect(() => pipe.transform(nested(5), body)).not.toThrow();
    expect(() => pipe.transform(nested(6), body)).toThrow(BadRequestException);
  });

  it('refuses extreme nesting without overflowing', () => {
    expect(() => pipe.transform(nested(50_000), body)).toThrow(
      BadRequestException,
    );
  });

  it.each([
    '__proto__',
    'constructor',
    'prototype',
    'toString',
    'valueOf',
    'hasOwnProperty',
  ])('refuses the property "%s" in bodies and queries', (key) => {
    const value: unknown = JSON.parse(`{"content":"a","${key}":1}`);

    expect(() => pipe.transform(value, body)).toThrow(BadRequestException);
    expect(() => pipe.transform(value, query)).toThrow(BadRequestException);
    expect(() => pipe.transform({ nested: value }, body)).toThrow(
      BadRequestException,
    );
  });

  const object = (size: number) =>
    Object.fromEntries(Array.from({ length: size }, (_, i) => [`k${i}`, i]));
  const list = (size: number) => Array.from({ length: size }, () => 'x');

  it('allows 20 properties and refuses 21, at any level', () => {
    expect(() => pipe.transform(object(20), body)).not.toThrow();
    expect(() => pipe.transform(object(21), body)).toThrow(BadRequestException);
    expect(() => pipe.transform(object(21), query)).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform({ a: object(21) }, body)).toThrow(
      BadRequestException,
    );
  });

  it('allows 100 items and refuses 101, at any level', () => {
    expect(() => pipe.transform(list(100), body)).not.toThrow();
    expect(() => pipe.transform(list(101), body)).toThrow(BadRequestException);
    expect(() => pipe.transform({ ids: list(101) }, body)).toThrow(
      BadRequestException,
    );
  });

  it('leaves path parameters and custom values alone', () => {
    const value = nested(10);

    expect(pipe.transform(value, { type: 'param' })).toBe(value);
    expect(pipe.transform(value, { type: 'custom' })).toBe(value);
  });
});
