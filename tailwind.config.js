/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        darkBg: '#090E1A',
        darkCard: '#121A2B',
        darkSurface: '#1A2438',
        darkBorder: '#1F2A40',
        lightBg: '#F4F6FB',
        lightCard: '#FFFFFF',
        lightBorder: '#E2E8F0',
        primaryIndigo: {
          500: '#6366F1',
          600: '#4F46E5',
          700: '#4338CA',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

