import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

// No route accepts more than an object holding an array of strings, the largest
// being the 99 other members of a new group.
const MAX_DEPTH = 5;
const MAX_PROPERTIES = 20;
const MAX_ITEMS = 100;

/**
 * Runs before ValidationPipe, which cannot cope with some input: very deep
 * nesting overflows its recursion (a 500), names such as "toString" get past
 * its unknown-property check, and thousands of properties or items keep the
 * event loop busy building one error each.
 */
@Injectable()
export class RequestShapePipe implements PipeTransform {
  transform(value: unknown, { type }: ArgumentMetadata): unknown {
    if (type === 'body' || type === 'query') check(value, 0);
    return value;
  }
}

function check(value: unknown, depth: number): void {
  if (typeof value !== 'object' || value === null) return;
  if (depth === MAX_DEPTH) {
    throw new BadRequestException(['request is nested too deeply']);
  }
  const entries = Object.entries(value);
  if (Array.isArray(value)) {
    if (entries.length > MAX_ITEMS) {
      throw new BadRequestException(['request has too many items']);
    }
  } else if (entries.length > MAX_PROPERTIES) {
    throw new BadRequestException(['request has too many properties']);
  }
  for (const [key, child] of entries) {
    if (key === 'prototype' || key in Object.prototype) {
      throw new BadRequestException([`property ${key} should not exist`]);
    }
    check(child, depth + 1);
  }
}
