/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { fontFamily: { sans: ['"Maersk Text"', '"Maersk Text Regular"', "Inter", "ui-sans-system", "system-ui", "-apple-system", '"Segoe UI"', "Roboto", "Arial", "sans-serif"] }, colors: { brand: { 50:"#eef4ff",100:"#dbe7ff",500:"#1d4ed8",600:"#1e40af",700:"#1e3a8a",800:"#172e66",900:"#0f2048" }, gold:"#c9a227" } } },
  plugins: []
};
