import { Timestamp } from 'firebase-admin/firestore';

// Documents are checked field by field rather than cast.

export function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Unexpected document shape');
  return value;
}

export function time(value: unknown): Date {
  if (!(value instanceof Timestamp)) {
    throw new Error('Unexpected document shape');
  }
  return value.toDate();
}
