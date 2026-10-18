export function getCorsHeaders(origin, allowedOrigin) {
  const normalizedAllowed = allowedOrigin || '*';
  const isAllowed = !normalizedAllowed || normalizedAllowed === '*' || origin === normalizedAllowed || origin?.startsWith('http://localhost:');

  if (!isAllowed) {
    return {};
  }

  return {
    'Access-Control-Allow-Origin': normalizedAllowed === '*' ? '*' : origin || normalizedAllowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}
