/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // pdfkit reads font files via fs at runtime — keep it (and its deps) out of the webpack bundle.
  experimental: { serverComponentsExternalPackages: ["pdfkit", "fontkit", "linebreak"] },
};
