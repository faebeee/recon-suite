import { parsePortSpec, portsInputSchema } from '@recon/shared';

describe('parsePortSpec', () => {
  it('expands ports and ranges, dedupes and sorts', () => {
    expect(parsePortSpec('443, 22 80-82,81')).toEqual({
      ports: [22, 80, 81, 82, 443],
    });
  });

  it('expands the full port space', () => {
    const result = parsePortSpec('1-65535');
    expect('ports' in result && result.ports.length).toBe(65535);
  });

  it.each(['0', '65536', '10-5', 'abc', '80-', '1-65536'])(
    'rejects "%s"',
    (spec) => {
      expect(parsePortSpec(spec)).toHaveProperty('error');
    },
  );

  it('rejects an empty spec', () => {
    expect(parsePortSpec(' , ')).toEqual({ error: 'Enter at least one port' });
  });
});

describe('portsInputSchema ports field', () => {
  it('turns a spec string into a port list', () => {
    const parsed = portsInputSchema.parse({
      target: 'example.com',
      ports: '22, 8000-8002',
    });
    expect(parsed.ports).toEqual([22, 8000, 8001, 8002]);
  });

  it('still accepts an explicit list', () => {
    const parsed = portsInputSchema.parse({
      target: 'example.com',
      ports: [443, 80],
    });
    expect(parsed.ports).toEqual([443, 80]);
  });

  it('reports a readable message for an invalid spec', () => {
    const result = portsInputSchema.safeParse({
      target: 'example.com',
      ports: '22, 70000',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('Invalid port "70000"');
  });
});
