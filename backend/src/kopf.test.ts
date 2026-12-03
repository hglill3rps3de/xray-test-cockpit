import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kopfLesen, kopfSchreiben } from './kopf.js';

test('Kopf-Kommentar: schreiben und wieder lesen', () => {
  const k = { idoc: '0000000123456', belegStatus: 'gebucht', paketDatum: '2026-12-03', kommentar: 'Zeile 1\nHinweis: kein Feld' };
  const text = kopfSchreiben(k);
  assert.equal(text, 'Paket Datum: 2026-12-03\nIDoc: 0000000123456\nBeleg Status: gebucht\n\nZeile 1\nHinweis: kein Feld');
  assert.deepEqual(kopfLesen(text), k);
});

test('Kopf-Kommentar: alter Freitext und Markdown-Fett', () => {
  assert.deepEqual(kopfLesen('Fehler gemeldet'), { kommentar: 'Fehler gemeldet' });
  assert.deepEqual(kopfLesen('**OSIS Nummer:** 42\r\nrest'), { osis: '42', kommentar: 'rest' });
  assert.deepEqual(kopfLesen(''), {});
  assert.equal(kopfSchreiben({ idoc: ' ' }), '');
});
