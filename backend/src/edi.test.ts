import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ediAnpassen, zusammenfassung } from './edi.js';

// Synthetische Testdaten (keine echten Kunden- oder Lieferantendaten im Repository).
const BEISPIEL =
  "UNA:+.? 'UNB+UNOC:3+4000000000001:14+4000000000002:14+260616:1800+358'" +
  "UNH+1+INVOIC:D:01B:UN:EAN010'BGM+380+261891+9'DTM+137:20260616:102'" +
  "NAD+BY+4000000000003::9++Testmarkt Köln GmbH+Straße 1+Köln++50668+DE'UNT+5+1'" +
  "UNH+2+INVOIC:D:01B:UN:EAN010'BGM+380+261895+9'FTX+AAK+1+Preis 5?+3 ?'Aktion?'::246'UNT+4+2'" +
  "UNZ+2+358'";
const anpassung = { planKey: 'TGTM2-3', executionKey: 'TGTM2-6' };

test('ersetzt BGM-Belegnummer, UNB- und UNZ-Referenz', () => {
  const e = ediAnpassen(Buffer.from(BEISPIEL, 'latin1'), anpassung);
  const text = e.inhalt.toString('latin1');
  assert.match(text, /BGM\+380\+TGTM2-3_TGTM2-6\+9'DTM/);
  assert.match(text, /BGM\+380\+TGTM2-3_TGTM2-6\+9'FTX/);
  assert.match(text, /UNB\+UNOC:3\+4000000000001:14\+4000000000002:14\+260616:1800\+6'/);
  assert.match(text, /UNZ\+2\+6'$/);
  assert.equal(e.warnungen.length, 0);
  assert.equal(zusammenfassung(e), 'BGM 2× → TGTM2-3_TGTM2-6 · UNB 358 → 6 · UNZ 358 → 6');
});

test('lässt alles andere byte-genau unverändert (Umlaute in ISO-8859-1, maskierte Zeichen)', () => {
  const vorher = Buffer.from(BEISPIEL, 'latin1');
  const nachher = ediAnpassen(vorher, anpassung).inhalt;
  const erwartet = BEISPIEL
    .replace('BGM+380+261891+9', 'BGM+380+TGTM2-3_TGTM2-6+9')
    .replace('BGM+380+261895+9', 'BGM+380+TGTM2-3_TGTM2-6+9')
    .replace('260616:1800+358', '260616:1800+6')
    .replace('UNZ+2+358', 'UNZ+2+6');
  assert.deepEqual(nachher, Buffer.from(erwartet, 'latin1'));
  assert.ok(nachher.includes(Buffer.from([0x4b, 0xf6, 0x6c, 0x6e]))); // "Köln" als ISO-8859-1
});

test('erhält Zeilenumbrüche zwischen Segmenten und funktioniert ohne UNA', () => {
  const ein = "UNB+UNOC:3+A:14+B:14+260616:1800+99'\r\nUNH+1+INVOIC'\r\nBGM+381+X1+9'\r\nUNT+3+1'\r\nUNZ+1+99'\r\n";
  const aus = ediAnpassen(Buffer.from(ein, 'latin1'), { planKey: 'P-1', executionKey: 'P-42' }).inhalt.toString('latin1');
  assert.equal(aus, "UNB+UNOC:3+A:14+B:14+260616:1800+42'\r\nUNH+1+INVOIC'\r\nBGM+381+P-1_P-42+9'\r\nUNT+3+1'\r\nUNZ+1+42'\r\n");
});

test('meldet fehlende Segmente als Warnung', () => {
  const e = ediAnpassen(Buffer.from("UNH+1+INVOIC'UNT+1+1'", 'latin1'), anpassung);
  assert.deepEqual(e.warnungen, ['Kein BGM-Segment gefunden.', 'Kein UNB-Segment gefunden.', 'Kein UNZ-Segment gefunden.']);
});
