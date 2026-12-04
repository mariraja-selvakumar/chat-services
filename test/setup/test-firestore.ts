/** Removes every document from the emulator. Never reaches a real project. */
export async function emptyFirestore(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set');

  const response = await fetch(
    `http://${host}/emulator/v1/projects/demo-chat-services/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  if (!response.ok) {
    throw new Error(`Could not empty the emulator: ${response.status}`);
  }
}
