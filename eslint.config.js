import js from '@eslint/js';
import importX from 'eslint-plugin-import-x';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'src-tauri/target/**',
      'playwright-report/**',
      'test-results/**',
      'src/styles/tokens.css',
      'tests/screenshots/baselines/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.es2022 },
      parserOptions: {
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      'import-x': importX,
      react,
      'react-hooks': reactHooks,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tauri-apps/*'],
              message: 'Only src/platform/ may import @tauri-apps/* modules.',
            },
          ],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-magic-numbers': [
        'error',
        {
          ignore: [-1, 0, 1, 2],
          ignoreArrayIndexes: true,
          ignoreDefaultValues: true,
          ignoreEnums: true,
          ignoreClassFieldInitialValues: true,
        },
      ],
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'type'],
          alphabetize: { order: 'asc', caseInsensitive: true },
          'newlines-between': 'never',
        },
      ],
      'import-x/no-default-export': 'error',
      'react/jsx-no-literals': ['error', { noStrings: true, ignoreProps: true }],
      'react/jsx-no-target-blank': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: [
      'src/config/**/*.ts',
      'src/sim/**/*.ts',
      'src/app/SimLab.tsx',
      'src/app/MechanicsLab.tsx',
      'src/app/mechanics/**/*.{ts,tsx}',
      'src/app/SandboxLab.tsx',
      'src/app/sandbox-types.ts',
      'src/app/sandbox-extra.ts',
      'src/labs/sandbox/**/*.ts',
      'src/app/GravityLab.tsx',
      'src/app/gravity/**/*.{ts,tsx}',
      'src/app/FluidsLab.tsx',
      'src/app/fluids/**/*.{ts,tsx}',
      'src/app/WavesLab.tsx',
      'src/app/waves/**/*.{ts,tsx}',
      'src/app/ElectricityLab.tsx',
      'src/app/electricity/**/*.{ts,tsx}',
      'src/app/electricity/**/*.{ts,tsx}',
      'src/app/ElectricityLab.tsx',
      'src/app/thermo/**/*.{ts,tsx}',
      'src/app/ThermoLab.tsx',
      'src/app/rq/**/*.{ts,tsx}',
      'src/app/RelativityQuantumLab.tsx',
      'src/app/LearnLab.tsx',
      'src/app/MissionOverlay.tsx',
      'src/missions/**/*.ts',
      'src/state/mission-*.ts',
      'src/state/missions.ts',
      'src/state/data.ts',
      'src/state/settings.ts',
      'src/ui/**/*.ts',
      'src/render/**/*.ts',
      'tests/unit/graphics.test.ts',
      'src/config/disclosure.ts',
      'src/app/CommandPalette.tsx',
      'src/app/CoachMarks.tsx',
      'src/app/HelpDialog.tsx',
      'src/labs/waves/**/*.ts',
      'src/labs/fluids/**/*.ts',
      'src/state/gallery.ts',
      'src/labs/mechanics/**/*.ts',
      'src/state/missions.ts',
      'src/state/data.ts',
      'src/state/settings.ts',
      'src/ui/**/*.ts',
      'src/render/**/*.ts',
      'tests/unit/graphics.test.ts',
      'src/config/disclosure.ts',
      'src/app/CommandPalette.tsx',
      'src/app/CoachMarks.tsx',
      'src/app/HelpDialog.tsx',
      'src/data/**/*.ts',
      'src/app/data/**/*.{ts,tsx}',
      'src/design/tokens.ts',
      'src/content/model-cards.ts',
      'tests/**/*.{ts,tsx}',
      'vite.config.ts',
      'playwright.config.ts',
      'scripts/**/*.mjs',
      'eslint.config.js',
      '**/*.d.ts',
    ],
    rules: {
      'no-magic-numbers': 'off',
      'react/jsx-no-literals': 'off',
    },
  },
  {
    files: ['src/platform/**/*.ts'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  {
    files: [
      'vite.config.ts',
      'playwright.config.ts',
      'playwright.audit.config.ts',
      'eslint.config.js',
      'scripts/**/*.mjs',
    ],
    rules: {
      'import-x/no-default-export': 'off',
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
      sourceType: 'module',
    },
  },
);
