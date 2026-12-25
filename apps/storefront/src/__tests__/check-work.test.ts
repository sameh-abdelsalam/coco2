import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { solveWork } from '../components/check/check-work';

test('the calculation gives what the server checks: 14 zero bits', async () => {
  const id = 'ab'.repeat(16);
  const sum = createHash('sha256')
    .update(`${id}:${await solveWork(id, 14)}`)
    .digest();
  expect(sum.readUInt16BE(0) >>> 2).toBe(0);
});
