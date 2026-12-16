/**
 * Physical desktop pixel coordinates for a saved screenshot capture region.
 *
 * Coordinates are always stored in physical screen pixels (never WPF logical DIPs)
 * and may contain negative x/y values on multi-monitor layouts where a secondary
 * monitor sits to the left of or above the primary monitor.
 */
export interface ScreenshotRegion {
  /** Stable Windows monitor/display device identifier (e.g., DISPLAY1 / EDID-derived ID). */
  monitorId: string;
  /** Left edge in physical desktop pixels. */
  x: number;
  /** Top edge in physical desktop pixels. */
  y: number;
  /** Width in physical pixels (must be > 0). */
  width: number;
  /** Height in physical pixels (must be > 0). */
  height: number;
}

export const SCREENSHOT_LIMITS = {
  MIN_WIDTH_PX: 16,
  MIN_HEIGHT_PX: 16,
  MAX_WIDTH_PX: 7680,
  MAX_HEIGHT_PX: 4320,
  MAX_UPLOAD_BYTES: 8 * 1024 * 1024, // 8 MiB (within Discord standard attachment limit)
  ALLOWED_MIME_TYPES: ["image/png"] as const,
} as const;

export type AllowedScreenshotMimeType =
  (typeof SCREENSHOT_LIMITS.ALLOWED_MIME_TYPES)[number];
