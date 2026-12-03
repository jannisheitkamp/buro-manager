/** @type {import('tailwindcss').Config} */

// Büro Manager 3.0 – Design-Tokens im Apple-Stil
// "gray" ist das neutrale Apple-Grau, "indigo"/"brand" das Systemblau,
// damit alle bestehenden Klassen automatisch im neuen System landen.
const neutral = {
  50: '#F5F5F7',
  100: '#EDEDF0',
  200: '#E3E3E8',
  300: '#D1D1D6',
  400: '#A1A1A6',
  500: '#86868B',
  600: '#6E6E73',
  700: '#48484A',
  800: '#2C2C2E',
  900: '#1C1C1E',
  950: '#111113',
};

// Systemblau (Apple)
const petrol = {
  50: '#EEF5FF',
  100: '#DCEBFF',
  200: '#B9D7FF',
  300: '#8BBDFF',
  400: '#4D9BFF',
  500: '#1A82FF',
  600: '#007AFF',
  700: '#0062D1',
  800: '#004FA8',
  900: '#003E85',
  950: '#00264F',
};

// Systemorange (Apple), für Hinweise und Warnungen
const amber = {
  50: '#FFF6EB',
  100: '#FFEACC',
  200: '#FFD699',
  300: '#FFC266',
  400: '#FFAD33',
  500: '#FF9500',
  600: '#E07A00',
  700: '#B35F00',
  800: '#8A4A05',
  900: '#6B3A08',
  950: '#3D2003',
};

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        gray: neutral,
        slate: neutral,
        indigo: petrol,
        violet: petrol,
        purple: petrol,
        brand: petrol,
        amber,
        ink: '#1D1D1F',
        paper: '#F5F5F7',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'Inter', 'system-ui', '"Segoe UI"', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', 'Inter', 'system-ui', '"Segoe UI"', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'monospace'],
      },
      borderRadius: {
        md: '0.5rem',
        lg: '0.625rem',
        xl: '0.75rem',
        '2xl': '1rem',
        '3xl': '1.25rem',
      },
      boxShadow: {
        sm: '0 1px 2px rgba(0, 0, 0, 0.04)',
        DEFAULT: '0 1px 3px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04)',
        md: '0 4px 16px -4px rgba(0, 0, 0, 0.08)',
        lg: '0 12px 32px -8px rgba(0, 0, 0, 0.12)',
        xl: '0 20px 48px -12px rgba(0, 0, 0, 0.16)',
        '2xl': '0 28px 64px -16px rgba(0, 0, 0, 0.22)',
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': {
          from: { opacity: '0', transform: 'translateY(4px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'pop-in': 'pop-in 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    },
  },
  plugins: [],
};
