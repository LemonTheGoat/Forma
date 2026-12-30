/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      colors: {
        industrial: {
          bg: '#0A0B0E',
          panel: '#101216',
          surface: '#161920',
          border: '#252932',
          text: '#F3F2EE',
          muted: '#8A909B',
        },
      },
    },
  },
  plugins: [],
};
