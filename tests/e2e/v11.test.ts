import { test, expect } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeTempDir, cleanup, runCli } from './helpers.js';

test('1.1.0 JSON contract and isolated component failures', async () => {
  const dir = makeTempDir();
  const write = (type: string, fields: object, version = '1.1.0') =>
    writeFileSync(
      join(dir, type + '.json'),
      JSON.stringify(
        {
          $schema: `https://agent-plugins.org/schemas/${version}/${type}.schema.json`,
          ...fields,
        },
        null,
        2,
      ) + '\n',
    );
  try {
    write('plugin', { name: 'sample', displayName: 'Sample' });
    write('hooks', { hooks: {} });
    write('mcp', {
      mcpServers: {
        demo: {
          type: 'stdio',
          command: 'echo',
          extensions: { 'org.example': {} },
        },
      },
    });
    const check = () => runCli(['check', dir, '--json']);
    const good = await check();
    expect(good.exitCode).toBe(0);
    const report = JSON.parse(good.stdout);
    expect(report.plugin.specVersion).toBe('1.1.0');
    expect(report.diagnostics).toEqual([]);
    expect(report.summary.counts.error).toBe(0);
    expect(Array.isArray(report.compatibility)).toBe(true);
    write('hooks', { hooks: { BadEvent: [] } });
    write('mcp', { mcpServers: {} }, '1.0.0');
    const bad = await check();
    expect(bad.exitCode).toBe(1);
    expect(JSON.parse(bad.stdout).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'DOC-8001',
          file: 'hooks.json',
          severity: 'error',
        }),
        expect.objectContaining({
          code: 'DOC-3007',
          file: 'mcp.json',
          severity: 'error',
        }),
      ]),
    );
  } finally {
    cleanup(dir);
  }
});

test('hooks.json in a 1.0.0 plugin stays an unexpected file', async () => {
  const dir = makeTempDir();
  try {
    writeFileSync(
      join(dir, 'plugin.json'),
      JSON.stringify(
        {
          $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
          name: 'sample',
        },
        null,
        2,
      ) + '\n',
    );
    writeFileSync(join(dir, 'hooks.json'), '{\n  "hooks": {}\n}\n');
    const { exitCode, stdout } = await runCli(['check', dir, '--json']);
    expect(exitCode).toBe(0);
    expect(JSON.parse(stdout).diagnostics).toEqual([
      expect.objectContaining({
        code: 'DOC-5003',
        file: 'hooks.json',
        severity: 'info',
      }),
    ]);
  } finally {
    cleanup(dir);
  }
});
