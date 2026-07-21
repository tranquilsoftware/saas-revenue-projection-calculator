module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#10161F',
        panel: '#1A2332',
        paper: '#EEE8DA',
        brass: '#C99A3D',
        teal: '#4F9D93',
        slate: {
          DEFAULT: '#7C8798',
          muted: '#7C8798',
        },
        background: '#10161F',
        foreground: '#EEE8DA',
        card: '#1A2332',
        border: 'rgba(124, 135, 152, 0.27)',
        primary: {
          DEFAULT: '#C99A3D',
          light: '#DDB05C',
          foreground: '#10161F',
        },
        secondary: {
          DEFAULT: '#1A2332',
          light: '#243049',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['IBM Plex Sans', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '0.75rem',
      },
      animation: {
        spin: 'spin 1s linear infinite',
      },
    },
  },
  plugins: [],
};
