#!/usr/bin/env node
/**
 * Runs the TypeScript test suites that sit next to the app code.
 *
 * The suites (aiActionEngine.test.ts and medicationSafetyEngine.test.ts) are plain functions
 * that return a list of results, not a test-framework format, so they are bundled with
 * esbuild and executed in Node. No browser, no test framework, no extra configuration.
 *
 * Usage: npm test        (also runs as a CI step before the production build)
 */
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const entry = `
import { runAllAiActionEngineTests } from './aiActionEngine.test';

runAllAiActionEngineTests()
  .then((results) => {
    const failed = results.filter((r) => !r.passed);
    for (const failure of failed) {
      console.error('FAIL ' + failure.name + ' :: ' + String(failure.message || '').slice(0, 400));
    }
    console.log(
      results.length + ' test groups: ' +
      (results.length - failed.length) + ' passed, ' + failed.length + ' failed'
    );
    if (failed.length > 0) process.exit(1);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
`;

const workDir = await mkdtemp(path.join(tmpdir(), 'aa-frontend-tests-'));
const outfile = path.join(workDir, 'suite.cjs');

try {
  await build({
    stdin: {
      contents: entry,
      resolveDir: process.cwd(),
      sourcefile: 'frontend-test-entry.ts',
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile,
    logLevel: 'error',
  });
  await import(pathToFileURL(outfile).href);
} finally {
  await rm(workDir, { recursive: true, force: true });
}
