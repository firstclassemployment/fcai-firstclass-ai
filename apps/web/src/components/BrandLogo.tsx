"use client";
import { useState } from "react";

/**
 * Central branding logo from the server (GET /api/branding/logo).
 * Renders NOTHING until a logo has been uploaded in Settings -> Branding Logo
 * (no default letter tile). tileClassName/fallbackText kept for call-site compatibility.
 */
export default function BrandLogo({
  size = 44,
  version = "",
  imgClassName = "",
}: {
  size?: number;
  version?: string;
  fallbackText?: string;
  tileClassName?: string;
  imgClassName?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = `/api/branding/logo${version ? `?v=${encodeURIComponent(version)}` : ""}`;
  if (failed) return null;
  return (
    <>
      {loaded && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="First Class Employment logo" className={imgClassName} style={{ width: size, height: size, objectFit: "contain", borderRadius: 10, background: "#fff" }} />
      )}
      {!loaded && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" style={{ display: "none" }} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
      )}
    </>
  );
}
