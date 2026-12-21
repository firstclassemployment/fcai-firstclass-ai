/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // pdfkit reads font files via fs at runtime — keep it (and its deps) out of the webpack bundle.
  // tesseract.js / pdfjs-dist / @napi-rs/canvas must load from node_modules at runtime
  // (OCR worker threads + native canvas + bundled language data in ./tessdata).
  experimental: {
    serverComponentsExternalPackages: ["pdfkit", "fontkit", "linebreak", "tesseract.js", "pdfjs-dist", "@napi-rs/canvas"],
    outputFileTracingIncludes: {
      // pdfjs needs its worker/build assets at runtime (fake-worker file is
      // resolved relative to the package and is NOT traced by default on
      // some hosts — extraction then fails with "Cannot find module
      // pdf.worker..."). Canvas native binaries are included for the same reason.
      "/api/applicants/intake": ["./tessdata/**/*", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/**/*", "./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/**/*"],
      "/api/applicants/[id]/extract": ["./tessdata/**/*", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/**/*", "./node_modules/tesseract.js/**/*", "./node_modules/tesseract.js-core/**/*"],
    },
  },
};
