module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      // The shop's typeface: header, product names and page headings.
      fontFamily: { display: ['Jost', 'system-ui', 'sans-serif'] },
      // The logo's brown.
      colors: { ink: '#3e2c22' },
    },
  },
  plugins: [],
}