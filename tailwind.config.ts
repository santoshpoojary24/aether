import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      colors: {
        frost: {
          50: "#F4F7FB",
          100: "#EAF0F8",
          200: "#D8E2F0",
          300: "#BFD0E6",
        },
        midnight: {
          950: "#090D16",
          900: "#0F1624",
          850: "#151E30",
          800: "#1E293B",
        },
        aurora: {
          DEFAULT: "#4F46E5",
          hover: "#4338CA",
          cyan: "#06B6D4",
          soft: "rgba(79, 70, 229, 0.14)",
        },
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
