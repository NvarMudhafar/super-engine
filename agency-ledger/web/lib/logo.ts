/**
 * The agency's own logo: fetched once per version for printing, and shrunk in
 * the browser before upload so it stays small (the server takes PNG, JPEG or
 * WebP up to 300 KB).
 */
import { useQuery } from './api.ts';
import { useSession } from './session.tsx';
import { t } from './i18n.tsx';

/** The logo as a data: URL, or null when the agency has none (or it is still loading). */
export function useAgencyLogo(): string | null {
  const { me } = useSession();
  const v = me.company.logoVersion;
  const q = useQuery<{ logo: string | null }>(v ? `/company/logo?v=${encodeURIComponent(v)}` : null);
  return v ? (q.data?.logo ?? null) : null;
}

/** Big enough for a crisp A4 header (about 7 cm wide at 300 dpi), small enough to upload quickly. */
const MAX_W = 900;
const MAX_H = 450;
/** Stay under the server's 300 KB, which is about 400,000 characters as a data: URL. */
const MAX_CHARS = 380_000;

class TooDetailed extends Error {}

/**
 * Any picture the browser can open (PNG, JPEG, WebP, SVG, and HEIC in Safari),
 * scaled down to fit and saved as PNG, keeping a transparent background; very
 * detailed pictures fall back to JPEG on white.
 */
export async function shrinkLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(t("Choose a picture file (PNG or JPEG)."));
  // FileReader rather than an object URL: the site's security policy allows data: pictures only.
  const source = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error(t("Could not read this picture. Try a PNG or JPEG.")));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error(t("Could not read this picture. Try a PNG or JPEG.")));
    i.src = source;
  });
  const w0 = img.naturalWidth || 600;
  const h0 = img.naturalHeight || 300;
  const scale = Math.min(1, MAX_W / w0, MAX_H / h0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t("Could not read this picture. Try a PNG or JPEG."));
  try {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let out = canvas.toDataURL('image/png');
    if (out.length > MAX_CHARS) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const q of [0.9, 0.8, 0.65]) {
        out = canvas.toDataURL('image/jpeg', q);
        if (out.length <= MAX_CHARS) break;
      }
    }
    if (out.length > MAX_CHARS) throw new TooDetailed(t("This picture is too detailed. Try a simpler logo, PNG or JPEG."));
    return out;
  } catch (err) {
    if (err instanceof TooDetailed) throw err;
    // Some SVGs can't be copied onto a canvas in some browsers.
    throw new Error(t("Could not read this picture. Try a PNG or JPEG."));
  }
}
