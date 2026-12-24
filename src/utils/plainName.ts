// "Fancy" letters people copy into their Facebook or Instagram name, such as 𝓐, 𝔸, 🄰 and Ａ.
// Many devices cannot draw them and show empty boxes.
const FANCY = /[\u24B6-\u24E9\uFF10-\uFF5A\u{1D400}-\u{1D6A3}\u{1D7CE}-\u{1D7FF}\u{1F130}-\u{1F149}\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}]/gu;

const letter = (index: number, start = 65) => String.fromCharCode(start + index);

function toPlain(char: string): string {
  const code = char.codePointAt(0)!;
  // Worked out by position, as these blocks have gaps that name generators still use
  if (code >= 0x1d400 && code <= 0x1d6a3) {
    const at = (code - 0x1d400) % 52;
    return at < 26 ? letter(at) : letter(at - 26, 97);
  }
  if (code >= 0x1d7ce && code <= 0x1d7ff) return String((code - 0x1d7ce) % 10);
  if (code >= 0x1f170) return letter(code - 0x1f170);
  if (code >= 0x1f150) return letter(code - 0x1f150);
  if (code >= 0x1f130) return letter(code - 0x1f130);
  return char.normalize('NFKC');
}

/** The same name in normal letters. Tamil, Malayalam, emoji and all other text stay as they are. */
export function plainName(name: string): string {
  return name.replace(FANCY, toPlain);
}

/** The letter for a round picture. Never half a character, which shows as "�". */
export function firstLetter(name: string | null | undefined, fallback = 'C'): string {
  const text = plainName(name || '').trim();
  return (text.match(/[\p{L}\p{N}]/u)?.[0] || Array.from(text)[0] || fallback).toUpperCase();
}

/** Makes the names in a server answer about leads or contacts readable. Changes only what is shown. */
export function withPlainNames<T>(data: T): T {
  const fix = (row: any) => {
    if (!row || typeof row !== 'object') return;
    if (typeof row.customerName === 'string') row.customerName = plainName(row.customerName);
    if (typeof row.fullName === 'string') row.fullName = plainName(row.fullName);
    if (row.customer) fix(row.customer);
  };
  const rows = Array.isArray(data) ? data : Array.isArray((data as any)?.content) ? (data as any).content : [data];
  rows.forEach(fix);
  return data;
}
