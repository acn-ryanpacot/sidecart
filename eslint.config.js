const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  globalIgnores(['dist/*', 'coverage/*', 'drizzle/*', '.expo/*']),
  expoConfig,
  prettierRecommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Screens must go through hooks/services, never the database (architecture rule).
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/shared/db/*', '@/shared/db/*', 'drizzle-orm', 'drizzle-orm/*'],
              message: 'Screens and components must not touch the database. Use a hook.',
            },
          ],
        },
      ],
    },
  },
  {
    // Layers that are allowed to reach the database.
    files: [
      'src/shared/db/**',
      'src/**/services/**',
      'src/**/__tests__/**',
      'src/app/_layout.tsx',
      'src/test/**',
      'drizzle.config.ts',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
]);
