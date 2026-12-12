/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/src/test/setup.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/maestro/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  collectCoverageFrom: ['src/domain/**/*.ts', 'src/shared/db/repositories/**/*.ts'],
  coverageThreshold: {
    'src/domain/': { statements: 95, branches: 90, functions: 95, lines: 95 },
  },
};
