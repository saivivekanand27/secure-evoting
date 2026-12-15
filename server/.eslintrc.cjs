module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  env: {
    node: true,
    es2022: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
  ],
  rules: {
    'no-console': 'error',
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/explicit-function-return-type': 'off',
  },
  ignorePatterns: ['dist/', 'node_modules/', 'prisma/'],
  overrides: [
    {
      files: [
        'src/services/ballot.service.ts',
        'src/routes/anonymousVoting.routes.ts',
        'src/controllers/anonymousVoting.controller.ts',
        'src/services/receipt.service.ts',
        'src/routes/receipt.routes.ts',
        'src/controllers/receipt.controller.ts',
        'src/blockchain/*.ts',
        'src/blockchain/**/*.ts',
      ],
      rules: {
        'no-restricted-imports': ['error', {
          paths: [],
          patterns: [
            '**/*auth*',
            '**/*Auth*',
            '**/*voter*',
            '**/*Voter*',
            '**/*participation*',
            '**/*Participation*',
            '**/*risk*',
            '**/*Risk*',
            '**/*security*',
            '**/*Security*',
            '**/*session*',
            '**/*Session*',
          ],
        }],
      },
    },
    {
      files: ['src/assistant/**/*.ts', 'src/routes/assistant.routes.ts'],
      rules: {
        'no-restricted-imports': ['error', {
          paths: [],
          patterns: [
            '**/*auth*',
            '**/*Auth*',
            '**/*AuthGrant*',
            '**/*authGrant*',
            '**/*voter*',
            '**/*Voter*',
            '**/*ballot*',
            '**/*Ballot*',
            '**/*participation*',
            '**/*Participation*',
            '**/*risk*',
            '**/*Risk*',
            '**/*security*',
            '**/*Security*',
            '**/*security-event*',
            '**/*SecurityEvent*',
            '**/*session*',
            '**/*Session*',
          ],
        }],
      },
    },
  ],
};
