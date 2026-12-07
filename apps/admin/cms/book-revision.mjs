// PostgreSQL JSONB and the offline seed can return the same document in different key orders.
export function canonicalJson(document) {
  return JSON.stringify(document, (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
}

export async function contentDigest(document) {
  const bytes = new TextEncoder().encode(canonicalJson(document));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
