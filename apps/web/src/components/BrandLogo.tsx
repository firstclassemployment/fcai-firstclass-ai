"use client";
import { useState } from "react";

/**
 * Central branding logo from the server (GET /api/branding/logo).
 * Renders NOTHING when no logo has been uploaded (no default letter tile) —
 * upload one in Settings -> Branding Logo. The ref callback handles the
 * cached-image race where `load` fires before React hydration attaches handlers.
 */
export default function BrandLogo({
  size = 44,
  version = "",
  imgClassName = "",
  wide = false,
}: {
  size?: number;
  version?: string;
  fallbackText?: string;
  tileClassName?: string;
  imgClassName?: string;
  /** Wide wordmark rendering: `size` is the width, height auto (for wide logos on the login page). */
  wide?: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const src = `/api/branding/logo${version ? `?v=${encodeURIComponent(version)}` : ""}`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={(el) => {
        if (el && el.complete && el.naturalWidth === 0) setHidden(true);
      }}
      src={src}
      alt="First Class Employment logo"
      className={imgClassName}
      style={wide
        ? { width: size, maxWidth: "100%", height: "auto", objectFit: "contain", borderRadius: 10, background: "transparent" }
        : { width: size, height: size, objectFit: "contain", borderRadius: 10, background: "#fff" }}
      onError={() => setHidden(true)}
    />
  );
}
