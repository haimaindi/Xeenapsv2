/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./App.tsx",
    "./index.tsx",
    "./src/**/*.{js,ts,jsx,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#004A74',
          dark: '#013452',
          light: '#0a6399',
        },
        secondary: {
          DEFAULT: '#FED400',
          dark: '#e5bf00',
          light: '#fee033',
        },
        accent: '#004A74',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '0.875rem' }],
      },
      aspectRatio: {
        banner: '21 / 9',
      },
      minHeight: {
        dvh: '100dvh',
      },
      height: {
        dvh: '100dvh',
      },
      maxHeight: {
        modal: '90dvh',
      },
    },
  },
  plugins: [],
}
