"use client";
import { useState } from "react";

/**
 * Sarah's profile image from the server (GET /api/branding/sarah-avatar).
 * Falls back to the default gold "S" circle when no image has been uploaded
 * (upload one in Settings -> Sarah Profile Image).
 */
export default function SarahAvatar({
  size = 80,
  version = "",
}: {
  size?: number;
  version?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!failed && loaded) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/branding/sarah-avatar${version ? `?v=${encodeURIComponent(version)}` : ""}`}
        alt="Sarah — AI interviewer"
        style={{ width: size, height: size, objectFit: "cover", borderRadius: "9999px" }}
        className="shadow-lg"
      />
    );
  }
  return (
    <>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/branding/sarah-avatar${version ? `?v=${encodeURIComponent(version)}` : ""}`}
          alt=""
          aria-hidden
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          style={{ width: 0, height: 0, opacity: 0, position: "absolute" }}
        />
      )}
      <div
        className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-200 to-gold font-black text-brand-900 shadow-lg"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
        aria-label="Sarah — AI interviewer"
      >
        S
      </div>
    </>
  );
}
