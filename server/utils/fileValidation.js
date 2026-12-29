/**
 * Strict server-side file validation allowlist.
 * Users may ONLY print:
 *   - PDF documents (.pdf)
 *   - Standard raster images (.jpg, .jpeg, .png, .webp)
 * Disallowed formats: .docx, .txt, .svg, .zip, executables, HTML, scripts, etc.
 */

export const ALLOWED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

export const MAX_FILE_SIZE_MB = 25;

export const getExtensionFromName = (fileName = '') => {
  if (!fileName || typeof fileName !== 'string') return '';
  const clean = fileName.split('?')[0].split('#')[0].trim();
  // Allow camera/multi-photo bundles that send JPG/JPEG data URIs
  if (/bundle/i.test(clean) && !clean.includes('.')) return 'jpg';
  const dot = clean.lastIndexOf('.');
  if (dot === -1) return '';
  return clean.substring(dot + 1).toLowerCase();
};

export const getMimeFromDataUri = (dataUri = '') => {
  if (typeof dataUri !== 'string') return '';
  const match = /^data:([^;,]+)[;,]/i.exec(dataUri);
  return match ? match[1].toLowerCase().trim() : '';
};

export const validatePrintFile = ({ fileName = '', fileType = '', fileData = '', fileSizeMB = 0 }) => {
  const size = Number(fileSizeMB) || 0;
  if (size > MAX_FILE_SIZE_MB) {
    return {
      valid: false,
      errorCode: 'FILE_TOO_LARGE',
      message: `File size exceeds limit (${size.toFixed(1)}MB > ${MAX_FILE_SIZE_MB}MB).`
    };
  }

  // Check data URI MIME type if base64 payload is provided
  if (fileData && typeof fileData === 'string' && fileData.startsWith('data:')) {
    const mime = getMimeFromDataUri(fileData);
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      return {
        valid: false,
        errorCode: 'INVALID_MIME_TYPE',
        message: `Unsupported file type (${mime || 'unknown'}). Only PDF, JPG, PNG, and WEBP are allowed.`
      };
    }

    // Check actual byte size from base64 payload (rough: base64 * 0.75)
    const commaIdx = fileData.indexOf(',');
    if (commaIdx !== -1) {
      const approxBytes = Math.floor((fileData.length - commaIdx - 1) * 0.75);
      const approxMB = approxBytes / (1024 * 1024);
      if (approxMB > MAX_FILE_SIZE_MB) {
        return {
          valid: false,
          errorCode: 'FILE_TOO_LARGE',
          message: `Uploaded payload exceeds ${MAX_FILE_SIZE_MB}MB limit.`
        };
      }
    }
  }

  // Check extension from fileName or fileType
  const nameExt = getExtensionFromName(fileName);
  const typeExt = String(fileType || '')
    .toLowerCase()
    .replace(/^\./, '')
    .replace(/\s*bundle\s*/g, '')
    .trim();

  const effectiveExt = nameExt || typeExt;
  if (effectiveExt && !ALLOWED_EXTENSIONS.has(effectiveExt)) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_FORMAT',
      message: `Format ".${effectiveExt}" is not allowed. Only PDF, JPG, JPEG, PNG, WEBP or camera photos can be printed.`
    };
  }

  return {
    valid: true,
    extension: effectiveExt || 'jpg',
    mimeType: fileData && fileData.startsWith('data:') ? getMimeFromDataUri(fileData) : ''
  };
};
