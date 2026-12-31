import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { Intl: 'readonly', console: 'readonly' },
    },
    rules: { 'no-undef': 'error', 'no-unused-vars': 'error', eqeqeq: 'error' },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { globals: { document: 'readonly' } },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  {
    files: ['vite.config.js', '**/*.test.js'],
    languageOptions: { globals: { process: 'readonly', URL: 'readonly' } },
  },
];
