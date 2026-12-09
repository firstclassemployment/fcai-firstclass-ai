"use client";
import { useState } from "react";

/**
 * Central branding logo from the server (GET /api/branding/logo), with a
 * letter-tile fallback when no logo has been uploaded yet or it fails to load.
 */
export default function BrandLogo({
  size = 44,
  version = "",
  fallbackText = "FCE",
  tileClassName = "",
  imgClassName = "",
}: {
  size?: number;
  version?: string;
  fallbackText?: string;
  tileClassName?: string;
  imgClassName?: string;
}) {
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const src = `/api/branding/logo${version ? `?v=${encodeURIComponent(version)}` : ""}`;
  return (
    <>
      {state === "ok" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="First Class Employment logo" className={imgClassName} style={{ width: size, height: size, objectFit: "contain", borderRadius: 10, background: "#fff" }} />
      ) : (
        <div className={tileClassName} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>{fallbackText}</div>
      )}
      {state === "loading" && (
        // Probe image (hidden until loaded) — keeps the tile visible meanwhile without layout flash of a broken icon.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" style={{ display: "none" }} onLoad={() => setState("ok")} onError={() => setState("none")} />
      )}
    </>
  );
}
