/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#000000",
        "on-primary": "#ffffff",
        canvas: "#ffffff",
        "canvas-soft": "#f0f2f9",
        sky: "#60cdff",
        royal: "#002991",
        navy: "#001c64",
        "badge-yellow": "#ffd140",
        ink: "#000000",
        slate: "#545d68",
        "muted-gray": "#696969",
        "border-gray": "#929496",
        silver: "#cccccc",
        negative: "#a23544",
      },
      fontFamily: {
        display: ['"Archivo Black"', '"Inter"', "sans-serif"],
        sans: ['"Inter"', "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ['"JetBrains Mono"', "monospace"],
      },
      borderRadius: {
        xs: "4px",
        sm: "6px",
        md: "12px",
        lg: "16px",
        xl: "25px",
        xxl: "32px",
        giant: "40px",
        pill: "1000px",
      },
      boxShadow: {
        mockup: "0 24px 48px rgba(0, 0, 0, 0.08)",
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
