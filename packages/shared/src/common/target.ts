import { z } from 'zod';

const DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/**
 * Accepts things users typically paste ("https://Example.com/path", "example.com.")
 * and normalises them to a bare lowercase hostname.
 */
export function normalizeHost(value: string): string {
  let v = value.trim().toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(v)) {
    try {
      v = new URL(v).hostname;
    } catch {
      /* fall through to the regex check */
    }
  }
  v = v.split('/')[0]!.replace(/\.$/, '');
  // Strip brackets of IPv6 literals: [::1] -> ::1
  if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1);
  return v;
}

export const domainSchema = z
  .string()
  .min(1, 'Target is required')
  .transform(normalizeHost)
  .pipe(
    z.string().regex(DOMAIN_RE, 'Expected a domain name, e.g. example.com'),
  );

export const ipSchema = z.union([z.ipv4(), z.ipv6()]);

/** Domain name or IP literal. */
export const hostSchema = z
  .string()
  .min(1, 'Target is required')
  .transform(normalizeHost)
  .pipe(
    z.union([z.ipv4(), z.ipv6(), z.string().regex(DOMAIN_RE)], {
      error: 'Expected a hostname or IP address',
    }),
  );

/** http(s) URL; a missing scheme defaults to https. */
export const httpUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL is required')
  .transform((v) => (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`))
  .pipe(
    z.url({
      protocol: /^https?$/,
      error: 'Expected an http(s) URL, e.g. https://example.com',
    }),
  );

export const MAX_PORT = 65535;

export const portSchema = z.coerce.number().int().min(1).max(MAX_PORT);

/**
 * A list of TCP ports. Any number of ports up to the whole port space (1-65535) is allowed;
 * the length cap only stops a request from carrying more entries than there are ports.
 */
export const portListSchema = z.array(portSchema).min(1).max(MAX_PORT);

/** Longest accepted port spec string (plenty for hand-written lists, keeps bodies small). */
export const MAX_PORT_SPEC_LENGTH = 4096;

/**
 * Expands a port spec like "22, 80 8000-8010" or "1-65535" into sorted, unique ports.
 * Returns an error message for the first invalid part instead of guessing.
 */
export function parsePortSpec(
  spec: string,
): { ports: number[] } | { error: string } {
  const seen = new Set<number>();
  for (const part of spec.split(/[\s,]+/).filter(Boolean)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    const from = match ? Number(match[1]) : NaN;
    const to = match?.[2] === undefined ? from : Number(match[2]);
    if (!match || from < 1 || to > MAX_PORT || from > to) {
      return {
        error: `Invalid port "${part}": use ports or ranges between 1 and ${MAX_PORT}, e.g. 22, 80, 8000-8010`,
      };
    }
    for (let port = from; port <= to; port++) seen.add(port);
  }
  if (seen.size === 0) return { error: 'Enter at least one port' };
  return { ports: [...seen].sort((a, b) => a - b) };
}

/**
 * Ports field of the port-scanning tools: either an explicit list or a spec string
 * ("22, 80, 8000-8010", "1-65535"). Clients send the spec string so that large scans stay a
 * tiny request; the API expands it to the full list when it validates the body.
 */
export const portsSchema = z
  .union([portListSchema, z.string().max(MAX_PORT_SPEC_LENGTH)])
  .transform((value, ctx) => {
    if (typeof value !== 'string') return value;
    const result = parsePortSpec(value);
    if ('error' in result) {
      ctx.addIssue({ code: 'custom', message: result.error });
      return z.NEVER;
    }
    return result.ports;
  });

export function isIpLiteral(value: string): boolean {
  return ipSchema.safeParse(value).success;
}

const CIDR_RE = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/;

/** Smallest subnet (largest prefix) accepted: a single host. */
const MIN_CIDR_PREFIX = 0;
/** Largest subnet (smallest prefix) accepted: bounded further per-tool. */
const MAX_CIDR_PREFIX = 32;

/** IPv4 CIDR notation, e.g. "192.168.1.0/24". A bare IPv4 is accepted as a /32. */
export const cidrSchema = z
  .string()
  .trim()
  .transform((v) => (CIDR_RE.test(v) ? v : `${v}/32`))
  .pipe(
    z
      .string()
      .regex(CIDR_RE, 'Expected IPv4 CIDR notation, e.g. 192.168.1.0/24')
      .refine((v) => {
        const m = CIDR_RE.exec(v)!;
        const prefix = Number(m[2]);
        return (
          z.ipv4().safeParse(m[1]).success &&
          prefix >= MIN_CIDR_PREFIX &&
          prefix <= MAX_CIDR_PREFIX
        );
      }, 'Expected IPv4 CIDR notation, e.g. 192.168.1.0/24'),
  );
