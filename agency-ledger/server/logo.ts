/**
 * The agency's logo, printed on its invoices, receipts and statements.
 *
 * Stored as a data: URL in its own table (company_logos), so the picture isn't
 * read on every request the way the companies row is. Only PNG, JPEG and WebP
 * are accepted, and the bytes must really be that kind of picture: no SVG,
 * which can carry scripts. The website shrinks the picture before uploading,
 * so a logo is normally well under the limit.
 */
import type { Sql } from './db.ts';
import { badRequest, nowIso } from './util.ts';

/** Largest picture accepted, in bytes (the data: URL is about a third longer). */
export const LOGO_MAX_BYTES = 300_000;
/** Longest request body the upload reads, with room for the JSON around the data: URL. */
export const LOGO_MAX_BODY = Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 1_000;

const SIGNATURES: Record<'png' | 'jpeg' | 'webp', (b: Uint8Array) => boolean> = {
  png: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x),
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  // RIFF....WEBP
  webp: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};

/** Check an uploaded logo and return it as stored. Throws a 400 a person can act on. */
export function checkLogo(dataUrl: string): string {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) throw badRequest('The logo must be a PNG, JPEG or WebP picture.');
  const kind = m[1] as keyof typeof SIGNATURES;
  const b64 = m[2];
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > LOGO_MAX_BYTES) throw badRequest('The logo is too large. Use a picture under 300 KB.');
  if (bytes < 16) throw badRequest('The logo picture is empty.');
  // atob, not Buffer: this code also runs in the in-browser demo.
  const head = Uint8Array.from(atob(b64.slice(0, 24)), (ch) => ch.charCodeAt(0));
  if (!SIGNATURES[kind](head)) throw badRequest('The logo must be a PNG, JPEG or WebP picture.');
  return dataUrl;
}

export function getLogo(sql: Sql, companyId: number): string | null {
  return sql.get<{ data: string }>(`SELECT data FROM company_logos WHERE company_id = ?`, companyId)?.data ?? null;
}

/** Save (or with null, remove) the logo; companies.logo_updated_at tells the apps to fetch it again. */
export function setLogo(sql: Sql, companyId: number, dataUrl: string | null) {
  sql.tx(() => {
    if (dataUrl == null) {
      sql.run(`DELETE FROM company_logos WHERE company_id = ?`, companyId);
      sql.run(`UPDATE companies SET logo_updated_at = NULL WHERE id = ?`, companyId);
      return;
    }
    const at = nowIso();
    sql.run(
      `INSERT INTO company_logos (company_id, data, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (company_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      companyId,
      dataUrl,
      at,
    );
    sql.run(`UPDATE companies SET logo_updated_at = ? WHERE id = ?`, at, companyId);
  });
}
