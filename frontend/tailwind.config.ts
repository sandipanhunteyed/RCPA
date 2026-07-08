import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eefaf7",
          100: "#d5f2eb",
          500: "#18a687",
          600: "#11876e",
          900: "#0d3d36"
        }
      },
      boxShadow: {
        soft: "0 12px 35px rgba(15, 61, 54, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
