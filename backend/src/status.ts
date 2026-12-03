// Gesamtstatus eines Test Runs aus den Schritt-Status ableiten.
// Xray Cloud berechnet den Run-Status nicht zuverlässig neu, wenn Schritte per API geändert werden
// (beobachtet: Schritt 1 PASSED, Schritt 2 EXECUTING → Run PASSED). Das Cockpit setzt ihn daher selbst.

export type Klasse = 'PASS' | 'FAIL' | 'EXECUTING' | 'TODO' | 'ANDERE';

export function statusKlasse(s: string): Klasse {
  const u = s.toUpperCase();
  if (u.includes('PASS')) return 'PASS';
  if (u.includes('FAIL') || u.includes('ABORT')) return 'FAIL';
  if (u.includes('EXEC')) return 'EXECUTING';
  if (u.includes('TO DO') || u.includes('TODO')) return 'TODO';
  return 'ANDERE';
}

const STANDARD: Record<Exclude<Klasse, 'ANDERE'>, string> = { PASS: 'PASSED', FAIL: 'FAILED', EXECUTING: 'EXECUTING', TODO: 'TO DO' };

/**
 * Regeln: ein Schritt FAILED → FAILED; alle PASSED → PASSED; alle offen → TO DO; sonst EXECUTING.
 * Liefert den Namen aus den Run-Status der Instanz (z. B. "TO DO" statt Schritt-Status "TODO").
 */
export function runStatusAusSchritten(schritte: (string | undefined)[], runStatusNamen: string[] = []): string | undefined {
  if (!schritte.length) return undefined;
  const k = schritte.map((s) => statusKlasse(s ?? 'TODO'));
  const ziel: Exclude<Klasse, 'ANDERE'> = k.includes('FAIL') ? 'FAIL'
    : k.every((x) => x === 'PASS') ? 'PASS'
    : k.every((x) => x === 'TODO') ? 'TODO'
    : 'EXECUTING';
  return runStatusNamen.find((n) => statusKlasse(n) === ziel) ?? STANDARD[ziel];
}
