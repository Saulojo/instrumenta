import { useTranslation } from 'react-i18next';
import './logo.css';

/**
 * Logotipo (D61): a malha de controle (arco com seta) em volta de um tubulão com o nível de água, e o nome. O
 * símbolo é o de docs/design/logo/simbolo-36.svg: o mesmo desenho, na grade de 36 px, para os traços (3 e 2 px) e
 * a linha d'água caírem em pixels inteiros e o símbolo ficar nítido (tools/design/logo.test.mjs confere a
 * geometria). Cores pelos tokens (traço em --color-text e nível em --color-accent, nos temas claro e escuro); o
 * nome é texto na fonte do site, em semibold.
 */
export function Logo() {
  const { t } = useTranslation();
  return (
    <span className="logo">
      <svg className="logo__symbol" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <path
          className="logo__ink"
          d="M28.83 24.25 A12.5 12.5 0 1 1 28.83 11.75"
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <path className="logo__head" d="M30.73 15.44 L31.52 9.93 L26.13 12.83 Z" />
        <path className="logo__level" d="M11 18 H25 A4 4 0 0 1 21 22 H15 A4 4 0 0 1 11 18 Z" />
        <rect
          className="logo__ink"
          x="11"
          y="14"
          width="14"
          height="8"
          rx="4"
          fill="none"
          strokeWidth={2}
        />
      </svg>
      <span className="logo__name">{t('app.name')}</span>
    </span>
  );
}
