export const SCREENSHOT_LIMITS = {
  MIN_WIDTH_PX: 16,
  MIN_HEIGHT_PX: 16,
  MAX_WIDTH_PX: 7680,
  MAX_HEIGHT_PX: 4320,
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024,
  ALLOWED_MIME_TYPES: ["image/png"] as const,
} as const;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IHDR_TAG = Buffer.from("IHDR", "ascii");

export type PngValidationResult =
  | { valid: true; width: number; height: number }
  | { valid: false; reason: string };

/**
 * Validates that an uploaded buffer is a genuine PNG within SnapCord's size
 * and physical-pixel dimension limits.
 */
export function validatePngBuffer(buffer: Buffer): PngValidationResult {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    return { valid: false, reason: "Uploaded payload is empty or too small to be a valid PNG." };
  }

  if (buffer.length > SCREENSHOT_LIMITS.MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      reason: `Uploaded PNG exceeds the maximum allowed size of ${SCREENSHOT_LIMITS.MAX_UPLOAD_BYTES} bytes.`,
    };
  }

  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { valid: false, reason: "Invalid PNG file signature." };
  }

  if (!buffer.subarray(12, 16).equals(IHDR_TAG)) {
    return { valid: false, reason: "Missing PNG IHDR header chunk." };
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);

  if (width < SCREENSHOT_LIMITS.MIN_WIDTH_PX || height < SCREENSHOT_LIMITS.MIN_HEIGHT_PX) {
    return {
      valid: false,
      reason: `PNG dimensions (${width}x${height}) are below minimum supported size.`,
    };
  }

  if (width > SCREENSHOT_LIMITS.MAX_WIDTH_PX || height > SCREENSHOT_LIMITS.MAX_HEIGHT_PX) {
    return {
      valid: false,
      reason: `PNG dimensions (${width}x${height}) exceed maximum supported size.`,
    };
  }

  return { valid: true, width, height };
}
