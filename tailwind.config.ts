import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0f1b2d", soft: "#3b4a5f", faint: "#6b7a90" },
        slate: { surface: "#f2f1ed", line: "#d8d5cc" },
        steel: { DEFAULT: "#16324f", dark: "#0c2038" },
        signal: { DEFAULT: "#0e8f8a", dark: "#0a6f6b" },
        hivis: { DEFAULT: "#f6b800", dark: "#c99400" },
        danger: "#b42318",
      },
      fontFamily: { sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"] },
    },
  },
  plugins: [],
} satisfies Config;
