/** Tests never read a developer's .env file. */
export function envFilePath(): string {
  return process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
}
