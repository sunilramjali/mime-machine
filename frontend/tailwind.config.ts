import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0A0A0F",
        panel: "#14141C",
        panel2: "#1C1C27",
        lime: "#D8FF3E",
        pink: "#FF4FA3",
        cyan: "#5CE1FF",
        orange: "#FFB347",
        muted: "#8B8B9E",
      },
      fontFamily: {
        display: ["'Archivo Black'", "system-ui", "sans-serif"],
        body: ["'Space Grotesk'", "system-ui", "sans-serif"],
      },
      boxShadow: {
        pop: "0 18px 60px rgba(0,0,0,0.45)",
        lime: "0 0 40px rgba(216,255,62,0.25)",
        pink: "0 0 40px rgba(255,79,163,0.25)",
      },
      keyframes: {
        pop: {
          "0%": { transform: "scale(0.6)", opacity: "0" },
          "70%": { transform: "scale(1.08)", opacity: "1" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        floaty: {
          "0%,100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-10px)" },
        },
        wiggle: {
          "0%,100%": { transform: "rotate(-2deg)" },
          "50%": { transform: "rotate(2deg)" },
        },
        pulseGlow: {
          "0%,100%": { opacity: "0.55" },
          "50%": { opacity: "1" },
        },
        rise: {
          "0%": { transform: "translateY(24px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
        bar: {
          "0%": { width: "0%" },
        },
      },
      animation: {
        pop: "pop 0.5s cubic-bezier(.2,1.4,.4,1) both",
        floaty: "floaty 4s ease-in-out infinite",
        wiggle: "wiggle 0.6s ease-in-out infinite",
        pulseGlow: "pulseGlow 1.6s ease-in-out infinite",
        rise: "rise 0.45s ease-out both",
        bar: "bar 0.9s cubic-bezier(.2,1,.3,1) both",
      },
    },
  },
  plugins: [],
};

export default config;
