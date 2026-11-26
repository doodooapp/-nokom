// Lesing av CSV-filer frå nettbanken.

/**
 * Gjer om filinnhald (bytes) til tekst. Prøver UTF-8 først; viss fila ikkje er
 * gyldig UTF-8 (eldre bankfiler), blir windows-1252 brukt.
 */
export function decodeBytes(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'utf-8' };
  }
  if (u8[0] === 0xff && u8[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(u8.subarray(2)), encoding: 'utf-16le' };
  }
  if (u8[0] === 0xfe && u8[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(u8.subarray(2)), encoding: 'utf-16be' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(u8), encoding: 'windows-1252' };
  }
}

/** Finn skiljeteiknet (; , eller tabulator) ved å telje i dei første linjene, utanfor hermeteikn. */
export function detectDelimiter(text) {
  const candidates = [';', ',', '\t'];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let best = ';';
  let bestScore = -1;
  for (const d of candidates) {
    const counts = lines.map((line) => {
      let n = 0; let inQ = false;
      for (const ch of line) {
        if (ch === '"') inQ = !inQ;
        else if (ch === d && !inQ) n++;
      }
      return n;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (!nonZero.length) continue;
    // Mest konsistent tal på felt per linje vinn, deretter flest felt
    const freq = new Map();
    for (const c of nonZero) freq.set(c, (freq.get(c) || 0) + 1);
    const [mode, modeCount] = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const score = modeCount * 100 + mode;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

/** RFC 4180-aktig tolking: støttar hermeteikn, "" inne i felt og linjeskift inne i felt. */
export function parseCSV(text, delimiter) {
  const src = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
