import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kopfAnfuegen, kopfLesen, zeitstempel } from './kopf.js';

test('Einträge werden oben angefügt, nichts geht verloren', () => {
  let t = kopfAnfuegen('', 'idoc', '111', '01.12.2026 09:00', 'Jakob');
  t = kopfAnfuegen(t, 'kommentar', 'Zeile 1\n\nZeile 2', '02.12.2026 10:00', 'Jakob');
  t = kopfAnfuegen(t, 'idoc', '222', '03.12.2026 11:30', 'Anna');
  assert.equal(t, '[03.12.2026 11:30 · Anna] IDoc: 222\n\n[02.12.2026 10:00 · Jakob] Kommentar: Zeile 1\nZeile 2\n\n[01.12.2026 09:00 · Jakob] IDoc: 111');
  const k = kopfLesen(t);
  assert.deepEqual(k.aktuell, { idoc: '222', kommentar: 'Zeile 1\nZeile 2' });
  assert.deepEqual(k.von.idoc, { zeit: '03.12.2026 11:30', wer: 'Anna' });
  assert.equal(k.eintraege.length, 3);
  assert.equal(k.eintraege[2].wert, '111');
});

test('Älteres Format und Freitext bleiben lesbar und erhalten', () => {
  const alt = 'Paket OSIS Nummer: 880112\nBeleg Status: in Prüfung\n\nWarte auf Rückmeldung';
  const t = kopfAnfuegen(alt, 'belegStatus', 'gebucht', '03.12.2026 12:00');
  assert.ok(t.endsWith(alt));
  const k = kopfLesen(t);
  assert.deepEqual(k.aktuell, { belegStatus: 'gebucht', paketOsis: '880112', kommentar: 'Warte auf Rückmeldung' });
  assert.deepEqual(kopfLesen('Fehler gemeldet').aktuell, { kommentar: 'Fehler gemeldet' });
  assert.throws(() => kopfAnfuegen(t, 'idoc', '  ', 'x'));
});

test('Zeitstempel deutsch', () => {
  assert.equal(zeitstempel(new Date('2026-12-03T13:05:00Z')), '03.12.2026 14:05');
});
