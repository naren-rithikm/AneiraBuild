import 'server-only';

/**
 * Server-side upload validation: magic-byte sniff + size cap + extension
 * normalisation. Prevents the SVG / HTML / disguised-extension classes of
 * stored-XSS attacks against the custom admin CMS.
 *
 * Allowed image types (raster only — SVG is intentionally rejected):
 *   - JPEG       FF D8 FF
 *   - PNG        89 50 4E 47 0D 0A 1A 0A
 *   - WEBP       52 49 46 46 ?? ?? ?? ?? 57 45 42 50
 *   - AVIF       (skipped — ftyp avif signature varies; allowlist when needed)
 */

const MAX_BYTES = 5 * 1024 * 1024;

export const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp'
] as const;

export type ValidatedUpload = {
  bytes: Buffer;
  ext: 'jpg' | 'png' | 'webp';
  mime: (typeof ALLOWED_MIMES)[number];
};

export class UploadValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadValidationError';
  }
}

function sniff(buf: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: (typeof ALLOWED_MIMES)[number] } | null {
  if (buf.length < 12) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP (RIFF....WEBP)
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

/**
 * Validates an incoming `File` from a server action: size cap, MIME / magic
 * byte sniff, extension normalised. Throws `UploadValidationError` with a
 * user-safe message on rejection.
 */
export async function validateImageUpload(
  file: File
): Promise<ValidatedUpload> {
  if (!file || file.size === 0) {
    throw new UploadValidationError('No file provided.');
  }
  if (file.size > MAX_BYTES) {
    throw new UploadValidationError(
      `Image must be under ${(MAX_BYTES / 1024 / 1024).toFixed(0)} MB.`
    );
  }
  // Reject SVG / HTML at the MIME layer too — defense in depth alongside
  // the magic-byte sniff below.
  const claimed = file.type.toLowerCase();
  if (
    claimed === 'image/svg+xml' ||
    claimed === 'image/svg' ||
    claimed === 'text/html' ||
    claimed === 'application/xhtml+xml'
  ) {
    throw new UploadValidationError(
      'SVG / HTML uploads are not allowed.'
    );
  }
  if (claimed && !ALLOWED_MIMES.includes(claimed as (typeof ALLOWED_MIMES)[number])) {
    throw new UploadValidationError(
      `Unsupported image type: ${claimed}. Use JPEG, PNG, or WEBP.`
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const sniffed = sniff(bytes);
  if (!sniffed) {
    throw new UploadValidationError(
      'File contents do not match a supported image format.'
    );
  }
  // The Content-Type header is from the client and untrusted; the sniff
  // wins. If they disagree, refuse — almost always a disguised payload.
  if (claimed && claimed !== sniffed.mime) {
    throw new UploadValidationError(
      `File extension and contents mismatch (got ${claimed} but bytes are ${sniffed.mime}).`
    );
  }

  return { bytes, ext: sniffed.ext, mime: sniffed.mime };
}
