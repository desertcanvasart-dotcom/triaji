import type { Config } from 'tailwindcss';
import rtlPlugin from 'tailwindcss-rtl';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        // The site font is Noto Sans Arabic. `font-cairo` is kept as the utility
        // name (it is on <body> and across the doctor forms) so the font can
        // change without touching every component.
        cairo: ['var(--font-noto-arabic)', 'var(--font-noto-latin)', 'Tahoma', 'Arial', 'sans-serif'],
        sans: ['var(--font-noto-arabic)', 'var(--font-noto-latin)', 'Tahoma', 'Arial', 'sans-serif'],
      },
      colors: {
        // Brand teal. #0D7A7A is the brand colour and sits at 600 (the step
        // buttons and links use); the steps below it are lighter and livelier.
        // White text only on 600 and darker.
        teal: {
          DEFAULT: '#0D7A7A',
          50: '#EFFAF8',
          100: '#D5F3EE',
          200: '#ACE6DD',
          300: '#74D2C5',
          400: '#3BB7A9',
          500: '#17998F',
          600: '#0D7A7A',
          700: '#0E6466',
          800: '#105053',
          900: '#103F43',
          950: '#062729',
        },
        // Warm accent: the main call to action on patient pages, "new" and
        // waiting markers, highlights. Never errors. White text on 600+.
        coral: {
          DEFAULT: '#F45D43',
          50: '#FFF4F1',
          100: '#FFE2DB',
          200: '#FFC4B6',
          300: '#FF9F8A',
          400: '#FF7B62',
          500: '#F45D43',
          600: '#D9442A',
          700: '#B5341F',
          800: '#8F2A17',
          900: '#6B2114',
        },
        // Neutrals with a faint teal cast, so grey surfaces belong to the brand.
        // 500 keeps AA contrast for body text on white.
        gray: {
          50: '#F6F9F9',
          100: '#EEF3F3',
          200: '#E2E9EA',
          300: '#CDD7D9',
          400: '#9AA8AC',
          500: '#64747A',
          600: '#4B5A60',
          700: '#3A484E',
          800: '#253238',
          900: '#172126',
          950: '#0C1417',
        },
        // The app's page ground behind white cards.
        canvas: '#F3FAF8',
        ink: {
          DEFAULT: '#14263A',
          soft: '#4A5D70',
          faint: '#8796A6',
        },
        navy: {
          DEFAULT: '#1A2F4A',
          50: '#E8EBF0',
          100: '#D1D7E1',
          200: '#A3AFC3',
          300: '#7587A5',
          400: '#475F87',
          500: '#1A2F4A',
          600: '#15263B',
          700: '#101C2C',
          800: '#0A131E',
          900: '#05090F',
        },
      },
      boxShadow: {
        // Soft two-layer elevation: a crisp contact shadow plus a wide teal-tinted glow.
        card: '0 1px 2px rgb(13 59 58 / 0.06), 0 8px 24px -12px rgb(13 59 58 / 0.18)',
        raised: '0 2px 4px rgb(13 59 58 / 0.06), 0 18px 40px -18px rgb(13 59 58 / 0.30)',
        glow: '0 10px 30px -10px rgb(13 122 122 / 0.45)',
        'glow-coral': '0 10px 30px -10px rgb(244 93 67 / 0.45)',
      },
      backgroundImage: {
        // Ends at #128C86 so small white text on it keeps ~4.3:1; liveliness comes
        // from the decorative glows layered on top, not a pale end stop.
        'brand-gradient': 'linear-gradient(135deg, #0D7A7A 0%, #0F8580 55%, #128C86 100%)',
        'brand-deep': 'linear-gradient(135deg, #105053 0%, #0D7A7A 60%, #17998F 100%)',
        'coral-gradient': 'linear-gradient(135deg, #F45D43 0%, #FF7B62 100%)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pop: { '0%': { transform: 'scale(.6)', opacity: '0' }, '60%': { transform: 'scale(1.08)', opacity: '1' }, '100%': { transform: 'scale(1)' } },
        rise: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: {
        shimmer: 'shimmer 1.4s infinite',
        pop: 'pop .45s cubic-bezier(.2,.8,.2,1) both',
        rise: 'rise .35s ease-out both',
      },
    },
  },
  plugins: [rtlPlugin],
};

export default config;
