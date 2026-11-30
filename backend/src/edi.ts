// EDIFACT-Datei für einen Testlauf anpassen (Phase 2, F-07).
//
// Regeln (Stand 30.11.2026, Beispiel Plan TGTM2-3, Ausführung TGTM2-6):
//   BGM: Belegnummer (2. Datenelement)        → "<Plan-Key>_<Execution-Key>"   BGM+380+TGTM2-3_TGTM2-6+9'
//   UNB: Datenaustauschreferenz (5. Element) → Nummer der Execution            UNB+…+260616:1800+6'
//   UNZ: Datenaustauschreferenz (2. Element) → Nummer der Execution            UNZ+5+6'
//
// Alles andere bleibt Byte für Byte erhalten (Zeichensatz, Zeilenumbrüche, übrige Segmente).
// Die Datei wird als latin1 gelesen und geschrieben – das ist für jede Bytefolge verlustfrei.

export interface EdiAnpassung {
  planKey: string;
  executionKey: string;
}

export interface EdiErgebnis {
  inhalt: Buffer;
  belegnummer: string;
  austauschreferenz: string;
  aenderungen: { segment: 'BGM' | 'UNB' | 'UNZ'; vorher: string; nachher: string }[];
  warnungen: string[];
}

interface Trenner {
  komponente: string;
  element: string;
  freigabe: string;
  segment: string;
}

const STANDARD: Trenner = { komponente: ':', element: '+', freigabe: '?', segment: "'" };

/** UNA-Vorspann auswerten: UNA + 6 Zeichen (Komponente, Element, Dezimal, Freigabe, reserviert, Segmentende). */
function trennerLesen(text: string): { t: Trenner; start: number } {
  const i = text.search(/\S/);
  if (i >= 0 && text.startsWith('UNA', i) && text.length >= i + 9) {
    const c = text.slice(i + 3, i + 9);
    return { t: { komponente: c[0], element: c[1], freigabe: c[3], segment: c[5] }, start: i + 9 };
  }
  return { t: STANDARD, start: 0 };
}

/** Text an einem Trennzeichen aufteilen; mit dem Freigabezeichen maskierte Trenner bleiben erhalten. */
function teilen(text: string, trenner: string, freigabe: string): string[] {
  const teile: string[] = [];
  let aktuell = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === freigabe && i + 1 < text.length) {
      aktuell += ch + text[++i];
    } else if (ch === trenner) {
      teile.push(aktuell);
      aktuell = '';
    } else {
      aktuell += ch;
    }
  }
  teile.push(aktuell);
  return teile;
}

/** Sonderzeichen in einem neuen Wert mit dem Freigabezeichen maskieren. */
function maskieren(wert: string, t: Trenner) {
  return [...wert].map((ch) => ([t.komponente, t.element, t.freigabe, t.segment].includes(ch) ? t.freigabe + ch : ch)).join('');
}

/** Nummer einer Execution aus ihrem Key, z. B. "TGTM2-6" → "6". */
export const executionNummer = (key: string) => {
  const m = key.match(/-(\d+)$/);
  if (!m) throw new Error(`Execution-Key ohne Nummer: ${key}`);
  return m[1];
};

export function ediAnpassen(datei: Buffer, a: EdiAnpassung): EdiErgebnis {
  const text = datei.toString('latin1');
  const { t, start } = trennerLesen(text);
  const belegnummer = `${a.planKey}_${a.executionKey}`;
  const austauschreferenz = executionNummer(a.executionKey);
  const aenderungen: EdiErgebnis['aenderungen'] = [];
  const warnungen: string[] = [];

  // Segmente am Segmentende trennen. Leerraum/Zeilenumbrüche zwischen Segmenten gehören
  // als Präfix zum folgenden Segment und bleiben unverändert.
  const segmente = teilen(text.slice(start), t.segment, t.freigabe);
  const neu = segmente.map((seg) => {
    const praefix = seg.match(/^\s*/)![0];
    const kern = seg.slice(praefix.length);
    const tag = kern.slice(0, 3);
    if (tag !== 'BGM' && tag !== 'UNB' && tag !== 'UNZ') return seg;
    const el = teilen(kern, t.element, t.freigabe);
    const index = tag === 'BGM' ? 2 : tag === 'UNB' ? 5 : 2;
    const wert = tag === 'BGM' ? belegnummer : austauschreferenz;
    if (el.length <= index) {
      warnungen.push(`${tag}-Segment ohne ${index}. Datenelement – nicht angepasst: ${kern.slice(0, 60)}`);
      return seg;
    }
    const vorher = el[index];
    el[index] = maskieren(wert, t);
    aenderungen.push({ segment: tag, vorher, nachher: el[index] });
    return praefix + el.join(t.element);
  });

  for (const s of ['BGM', 'UNB', 'UNZ'] as const) {
    if (!aenderungen.some((x) => x.segment === s)) warnungen.push(`Kein ${s}-Segment gefunden.`);
  }
  if (belegnummer.length > 35) warnungen.push(`Belegnummer ${belegnummer} ist länger als 35 Zeichen (EDIFACT an..35).`);

  const inhalt = Buffer.from(text.slice(0, start) + neu.join(t.segment), 'latin1');
  return { inhalt, belegnummer, austauschreferenz, aenderungen, warnungen };
}

/** Kurze Zusammenfassung für das Protokoll, z. B. "BGM 5× → TGTM2-3_TGTM2-6 · UNB 358 → 6 · UNZ 358 → 6". */
export function zusammenfassung(e: EdiErgebnis) {
  const teile: string[] = [];
  const bgm = e.aenderungen.filter((x) => x.segment === 'BGM');
  if (bgm.length) teile.push(`BGM ${bgm.length > 1 ? bgm.length + '× ' : bgm[0].vorher + ' '}→ ${e.belegnummer}`);
  for (const s of ['UNB', 'UNZ'] as const) {
    const x = e.aenderungen.filter((y) => y.segment === s);
    if (x.length) teile.push(`${s} ${[...new Set(x.map((y) => y.vorher))].join('/')} → ${e.austauschreferenz}`);
  }
  return teile.join(' · ');
}
