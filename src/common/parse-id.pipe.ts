import { ArgumentMetadata, Injectable, ParseUUIDPipe } from '@nestjs/common';

/** A UUID path parameter, in the letter case PostgreSQL and tokens use. */
@Injectable()
export class ParseIdPipe extends ParseUUIDPipe {
  override async transform(
    value: string,
    metadata: ArgumentMetadata,
  ): Promise<string> {
    // Throws unless the value is a UUID.
    await super.transform(value, metadata);
    return value.toLowerCase();
  }
}
