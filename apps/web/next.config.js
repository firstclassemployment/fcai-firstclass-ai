/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // pdfkit reads font files via fs at runtime — keep it (and its deps) out of the webpack bundle.
  // tesseract.js / pdfjs-dist / @napi-rs/canvas must load from node_modules at runtime
  // (OCR worker threads + native canvas + bundled language data in ./tessdata).
  experimental: {
    serverComponentsExternalPackages: ["pdfkit", "fontkit", "linebreak", "tesseract.js", "pdfjs-dist", "@napi-rs/canvas"],
    outputFileTracingIncludes: {
      "/api/applicants/intake": ["./tessdata/**/*"],
      "/api/applicants/[id]/extract": ["./tessdata/**/*"],
    },
  },
};
