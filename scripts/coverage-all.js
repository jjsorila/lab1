import { readFile } from 'node:fs/promises';
import { printCoverage } from './coverage.js';
// A single root Vitest run combines both backend workspaces with weighted counts.
const { total } = JSON.parse(await readFile(new URL('../coverage/coverage-summary.json', import.meta.url), 'utf8'));
printCoverage('All backend services', total);
