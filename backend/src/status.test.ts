import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runStatusAusSchritten } from './status.js';

test('Run-Status aus Schritten', () => {
  const namen = ['TO DO', 'EXECUTING', 'PASSED', 'FAILED'];
  assert.equal(runStatusAusSchritten(['PASSED', 'EXECUTING'], namen), 'EXECUTING');
  assert.equal(runStatusAusSchritten(['PASSED', 'TODO'], namen), 'EXECUTING');
  assert.equal(runStatusAusSchritten(['PASSED', 'PASSED'], namen), 'PASSED');
  assert.equal(runStatusAusSchritten(['PASSED', 'FAILED', 'TODO'], namen), 'FAILED');
  assert.equal(runStatusAusSchritten(['TODO', undefined], namen), 'TO DO');
  assert.equal(runStatusAusSchritten([], namen), undefined);
});
