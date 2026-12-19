import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/', '**/dist/', '**/coverage/', '**/shots/'] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 'latest', sourceType: 'module' } },
  { files: ['server/**/*.js', '*.js', 'e2e/**/*.js', 'client/*.js'], languageOptions: { globals: globals.node } },
  {
    files: ['client/src/**/*.{js,jsx}'],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  // Page scripts inside the browser test run in the browser.
  { files: ['e2e/**/*.js'], languageOptions: { globals: { ...globals.node, ...globals.browser, axe: 'readonly' } } },
];
