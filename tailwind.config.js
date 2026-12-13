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
        darkBg: '#121318',
        darkCard: '#1A1B23',
        darkSurface: '#232530',
        darkBorder: '#2C2E3B',
        lightBg: '#F3F0EA',
        lightCard: '#FCFBF8',
        lightSurface: '#F8F3EB',
        lightBorder: '#E5DED2',
        indigo: {
          50: '#FDF6EF',
          100: '#FAEAD9',
          200: '#F4D4B4',
          300: '#EBB888',
          400: '#DF9557',
          500: '#D9772B',
          600: '#C25E1A',
          700: '#9E4914',
          800: '#7D3A14',
          900: '#632F14',
          950: '#381808',
        },
        primaryIndigo: {
          500: '#D9772B',
          600: '#C25E1A',
          700: '#9E4914',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

