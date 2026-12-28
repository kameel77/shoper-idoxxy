const DNS_HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

const FORBIDDEN_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home.arpa"] as const;

/**
 * Validates and normalizes a Shoper `shop_url` query parameter into a bare
 * lowercase public DNS hostname. Returns `null` for anything that could be
 * used for SSRF (IP literals, single-label internal hostnames, local suffixes,
 * custom ports, embedded credentials) or open redirects / path injection.
 */
export const normalizeShoperShopHost = (rawShopUrl: string): string | null => {
  if (!rawShopUrl || rawShopUrl.trim() !== rawShopUrl) {
    return null;
  }

  // Reject control characters and whitespace anywhere inside the value.
  for (let i = 0; i < rawShopUrl.length; i += 1) {
    const code = rawShopUrl.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return null;
    }
  }

  const withScheme = /^https?:\/\//i.test(rawShopUrl) ? rawShopUrl : `https://${rawShopUrl}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  if (parsed.port !== "" && parsed.port !== "443") {
    return null;
  }

  if (parsed.search || parsed.hash) {
    return null;
  }

  if (parsed.pathname !== "" && parsed.pathname !== "/") {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length > 253) {
    return null;
  }

  if (IPV4_REGEX.test(hostname) || hostname.includes(":")) {
    return null;
  }

  if (!DNS_HOSTNAME_REGEX.test(hostname)) {
    return null;
  }

  if (FORBIDDEN_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return null;
  }

  return hostname;
};
