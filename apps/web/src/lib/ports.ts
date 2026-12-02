import { MAX_PORT } from '@recon/shared';

/**
 * Parses a port list like "22, 80 8000-8010" into numbers. Ranges are clamped to 1-65535,
 * so "1-65535" selects every port. Invalid parts are left for the API to reject.
 */
export function parsePorts(text: string): number[] {
  return text
    .split(/[\s,]+/)
    .flatMap((part) => {
      const range = /^(\d+)-(\d+)$/.exec(part);
      if (!range) return part ? [Number(part)] : [];
      const from = Math.max(1, Number(range[1]));
      const to = Math.min(MAX_PORT, Number(range[2]));
      return Array.from(
        { length: Math.max(0, to - from + 1) },
        (_, i) => from + i,
      );
    })
    .filter((n) => !Number.isNaN(n));
}
