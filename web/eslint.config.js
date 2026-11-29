import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import i18next from 'eslint-plugin-i18next';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Atributos de SVG que pintam: só aceitam os valores abaixo, um token (var(--…)) ou um url(#id). */
const svgPaintAttributes = '/^(fill|stroke|color|stopColor|floodColor|lightingColor)$/';
const allowedPaint =
  '/^(none|currentColor|currentcolor|transparent|inherit|var\\(--[a-z0-9-]+\\)|url\\(#[A-Za-z0-9_-]+\\))$/';
/** Propriedades da prop style que têm token (as mesmas que o stylelint confere). */
const styleTokenProperties =
  '/^(color|background|backgroundColor|fill|stroke|strokeWidth|borderColor|outlineColor|font|fontFamily|fontSize|fontWeight|lineHeight|margin|marginTop|marginRight|marginBottom|marginLeft|marginInline|marginBlock|padding|paddingTop|paddingRight|paddingBottom|paddingLeft|paddingInline|paddingBlock|gap|rowGap|columnGap|borderRadius|boxShadow|border|borderWidth|outline|outlineWidth|outlineOffset)$/';
/** Cor escrita como texto: hexadecimal, rgb() ou hsl(). */
const colorLiteral =
  '/^(#[0-9a-fA-F]{3,4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|(rgba?|hsla?)\\(.*\\))$/';
const tokenMessage =
  'Cor ou medida fixa no código. Use um token de design (var(--...)) de src/design/tokens.css, de preferência numa classe CSS.';

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'tests/fixtures', 'test-results', 'playwright-report']),
  {
    files: ['**/*.{ts,tsx,js}'],
    extends: [js.configs.recommended, tseslint.configs.strict, reactHooks.configs.flat.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    // RNF11 / D16: nenhum texto de interface fora dos arquivos de idioma.
    files: ['src/**/*.tsx'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          'jsx-attributes': {
            include: [
              '^(title|alt|placeholder|label|aria-label|aria-description|aria-placeholder)$',
            ],
          },
          message:
            'Texto de interface fixo no componente. Coloque-o em src/locales e use t("chave").',
        },
      ],
    },
  },
  {
    // D48: cores e medidas só pelos tokens (src/design/tokens.css). O stylelint cobre os .css; esta regra
    // cobre o que o CSS não vê: atributos de SVG, a prop style e cores escritas no código.
    files: ['src/**/*.{ts,tsx}', 'catalog/**/*.{ts,tsx}'],
    ignores: ['src/design/tokens.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name=${svgPaintAttributes}] Literal:not([value=${allowedPaint}])`,
          message: tokenMessage,
        },
        {
          selector: `JSXAttribute[name.name='style'] Property[key.name=${styleTokenProperties}] > :matches(Literal:not([value=/^var\\(--[a-z0-9-]+\\)$/]), TemplateLiteral)`,
          message: tokenMessage,
        },
        {
          selector: `Literal[value=${colorLiteral}]`,
          message: tokenMessage,
        },
      ],
    },
  },
  prettier,
]);
