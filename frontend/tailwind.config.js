/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system", "BlinkMacSystemFont", "SF Pro Text",
          "SF Pro Display", "Helvetica Neue", "Arial", "sans-serif",
        ],
        mono: ["SF Mono", "ui-monospace", "Menlo", "Monaco", "monospace"],
      },
      colors: {
        surface: "#f5f5f7",
        card: "#ffffff",
        line: "#d2d2d7",
        "line-light": "#e8e8ed",
        accent: "#0071e3",
        "accent-dark": "#0077ed",
        muted: "#6e6e73",
        subtle: "#aeaeb2",
        bridge: "#bf5af2",
        // 커뮤니티 색상 (일관성 있는 팔레트)
        comm: {
          0: "#3b82f6",
          1: "#8b5cf6",
          2: "#10b981",
          3: "#f59e0b",
          4: "#ef4444",
          5: "#06b6d4",
          6: "#ec4899",
          7: "#84cc16",
        },
      },
      fontSize: {
        "2xs": ["0.688rem", { lineHeight: "1rem" }],
      },
      borderRadius: {
        card: "1rem",
        input: "0.75rem",
      },
    },
  },
  plugins: [],
};
