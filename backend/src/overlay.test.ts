import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verlaufJeTest } from './overlay.js';

test('je Test zählt der Run aus der zuletzt angelegten Execution', () => {
  const v = verlaufJeTest([
    { key: 'P-6', erstellt: '2026-11-16T10:00:00Z', runs: [{ testIssueId: 'A', status: 'PASSED' }, { testIssueId: 'B', status: 'FAILED' }, { testIssueId: 'C', status: 'FAILED' }] },
    { key: 'P-9', erstellt: '2026-11-23T10:00:00Z', runs: [{ testIssueId: 'B', status: 'PASSED' }, { testIssueId: 'C', status: 'TO DO' }] },
  ]);
  assert.equal(v.get('A')![0].executionKey, 'P-6'); // nur in der alten Execution
  assert.deepEqual(v.get('B')!.map((r) => `${r.executionKey}:${r.status}`), ['P-9:PASSED', 'P-6:FAILED']);
  assert.equal(v.get('C')![0].status, 'TO DO'); // neu eingeplant, noch nicht ausgeführt
  assert.equal(v.get('D'), undefined); // nie ausgeführt
});

test('ohne Anlagedatum entscheidet die Key-Nummer', () => {
  const v = verlaufJeTest([
    { key: 'P-10', runs: [{ testIssueId: 'A', status: 'PASSED' }] },
    { key: 'P-9', runs: [{ testIssueId: 'A', status: 'FAILED' }] },
  ]);
  assert.equal(v.get('A')![0].executionKey, 'P-10');
});
