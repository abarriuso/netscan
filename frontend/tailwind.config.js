const defaultTheme = require('tailwindcss/defaultTheme')

const color = (name) => `rgb(var(--${name}) / <alpha-value>)`
const pair = (name) => ({ DEFAULT: color(name), foreground: color(`${name}-foreground`) })

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist Variable"', ...defaultTheme.fontFamily.sans],
        mono: ['"Geist Mono Variable"', ...defaultTheme.fontFamily.mono],
      },
      // Two ends of a scale: enormous and thin, or small and quiet.
      fontSize: {
        giant: ['clamp(5.5rem, 15.5vw, 16.5rem)', { lineHeight: '0.8', letterSpacing: '-0.07em', fontWeight: '200' }],
        title: ['clamp(3rem, 8vw, 8rem)', { lineHeight: '0.95', letterSpacing: '-0.06em', fontWeight: '250' }],
        heading: ['clamp(1.5rem, 2.2vw, 2.25rem)', { lineHeight: '1.1', letterSpacing: '-0.035em', fontWeight: '350' }],
        figure: ['clamp(1.75rem, 2.4vw, 2.5rem)', { lineHeight: '1', letterSpacing: '-0.045em', fontWeight: '300' }],
      },
      gridTemplateColumns: {
        16: 'repeat(16, minmax(0, 1fr))',
        32: 'repeat(32, minmax(0, 1fr))',
      },
      spacing: {
        gutter: 'var(--gutter)',
        bar: 'var(--bar)',
        dock: 'var(--dock)',
      },
      colors: {
        border: color('border'),
        input: color('input'),
        ring: color('ring'),
        background: color('background'),
        foreground: color('foreground'),
        warn: color('warn'),
        primary: pair('primary'),
        secondary: pair('secondary'),
        destructive: pair('destructive'),
        muted: pair('muted'),
        accent: pair('accent'),
        popover: pair('popover'),
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        // The only shadow: under what floats over the page (menus, dialogs, cards).
        float: '0 24px 60px -16px rgb(0 0 0 / 0.85)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}
