/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        sentinel: {
          bg: '#060b18',
          sidebar: '#070d1c',
          card: '#0b1222',
          border: 'rgba(148,163,184,0.10)',
          'border-strong': 'rgba(148,163,184,0.20)',
        },
      },
      fontFamily: {
        sans: [
          'PingFang SC',
          'HarmonyOS Sans',
          '-apple-system',
          'Microsoft YaHei',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'SF Mono',
          'Menlo',
          'ui-monospace',
          'monospace',
        ],
      },
      fontSize: {
        'page-title': ['22px', { lineHeight: '28px', fontWeight: '600', letterSpacing: '-0.01em' }],
        'section': ['15px', { lineHeight: '22px', fontWeight: '600' }],
        'body': ['13px', { lineHeight: '20px' }],
        'small': ['11px', { lineHeight: '16px' }],
        'caption': ['10px', { lineHeight: '14px' }],
      },
    },
  },
  plugins: [],
}
