import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

import { MESSAGE_ID_PATTERN } from './message.limits';

/** Checked before the value can become part of a Firestore path. */
@Injectable()
export class ParseMessageIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!MESSAGE_ID_PATTERN.test(value)) {
      throw new BadRequestException('messageId must be a message ID');
    }
    return value;
  }
}
