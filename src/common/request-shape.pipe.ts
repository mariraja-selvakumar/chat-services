import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

// No route accepts more than an object holding an array of strings.
const MAX_DEPTH = 5;

/**
 * Runs before ValidationPipe, which cannot cope with two things: very deep
 * nesting overflows its recursion (a 500), and names such as "toString" get
 * past its unknown-property check.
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
  for (const [key, child] of Object.entries(value)) {
    if (key === 'prototype' || key in Object.prototype) {
      throw new BadRequestException([`property ${key} should not exist`]);
    }
    check(child, depth + 1);
  }
}
