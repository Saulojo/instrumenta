import { useTranslation } from 'react-i18next';
import './logo.css';

/**
 * Logotipo (D61): a malha de controle (arco com seta) em volta de um tubulão com o nível de água, e o nome. O
 * símbolo segue docs/design/logo/simbolo.svg, com as cores pelos tokens (traço em --color-text e nível em
 * --color-accent, nos temas claro e escuro); o nome é texto na fonte do site, em semibold.
 */
export function Logo() {
  const { t } = useTranslation();
  return (
    <span className="logo">
      <svg className="logo__symbol" width="32" height="32" viewBox="0 0 64 64" aria-hidden="true">
        <path
          className="logo__ink"
          d="M51.05 43 A22 22 0 1 1 51.05 21"
          fill="none"
          strokeWidth={5}
          strokeLinecap="round"
        />
        <path className="logo__head" d="M54.4 27.5 L55.8 17.8 L46.3 22.9 Z" />
        <path className="logo__level" d="M20 32 H44 A7 7 0 0 1 37 39 H27 A7 7 0 0 1 20 32 Z" />
        <rect
          className="logo__ink"
          x="20"
          y="25"
          width="24"
          height="14"
          rx="7"
          fill="none"
          strokeWidth={3}
        />
      </svg>
      <span className="logo__name">{t('app.name')}</span>
    </span>
  );
}
