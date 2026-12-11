import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dev-dist', 'node_modules', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // Money must never be a float: forbid parseFloat and toFixed in app code.
      'no-restricted-globals': [
        'error',
        { name: 'parseFloat', message: 'Money is integer rupees. Use parseRupees from lib/money.' },
      ],
      'no-restricted-properties': [
        'error',
        { property: 'toFixed', message: 'Money is integer rupees. Use formatRs from lib/money.' },
      ],
    },
  },
  {
    // The router module builds route objects, it is not a component module.
    files: ['src/app/router.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
);
