export function isNetworkUnavailable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const value = error as Record<string, unknown>;
  if (value.status === 0) return true;

  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return message.includes('failed to fetch')
    || message.includes('network request failed')
    || message.includes('network error')
    || message.includes('falha de transporte')
    || message.includes('response status 0');
}
