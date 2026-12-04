export function isNetworkUnavailable(error: unknown): boolean {
  const pending: unknown[] = [error];
  const visited = new Set<object>();
  const messages: string[] = [];

  while (pending.length > 0) {
    const current = pending.pop();
    if (typeof current === 'string') {
      messages.push(current.toLowerCase());
      continue;
    }
    if (!current || typeof current !== 'object') continue;
    if (visited.has(current)) continue;
    visited.add(current);

    const value = current as Record<string, unknown>;
    if (value.status === 0) return true;
    if (typeof value.message === 'string') messages.push(value.message.toLowerCase());
    if (typeof value.name === 'string') messages.push(value.name.toLowerCase());
    if (typeof value.code === 'string') messages.push(value.code.toLowerCase());
    if (value.cause && value.cause !== current) pending.push(value.cause);
  }

  const message = messages.join(' ');
  return message.includes('failed to fetch')
    || message.includes('network request failed')
    || message.includes('network error')
    || message.includes('falha de transporte')
    || message.includes('response status 0')
    || message.includes('unknownhostexception')
    || message.includes('unable to resolve host')
    || message.includes('no address associated with hostname')
    || message.includes('network is unreachable')
    || message.includes('enetunreach')
    || message.includes('econnreset')
    || message.includes('etimedout')
    || message.includes('econnrefused');
}
