import { useTranslation } from 'react-i18next';

/**
 * Logotipo (D48, conceito B): o balão de instrumento da ISA-5.1 com uma resposta ao degrau, e o nome. O símbolo
 * segue docs/design/logo/simbolo.svg, com as cores pelos tokens (claro e escuro); o nome é texto na fonte do
 * site ("IndustrialSim" em semibold e "Web" em peso normal, na cor secundária), até o arquivo final em curvas.
 */
export function Logo() {
  const { t } = useTranslation();
  return (
    <span className="logo">
      <svg className="logo__symbol" width="32" height="32" viewBox="0 0 64 64" aria-hidden="true">
        <circle className="logo__ink" cx="32" cy="32" r="26" fill="none" strokeWidth={5} />
        <path className="logo__ink" d="M6 32 H58" fill="none" strokeWidth={5} />
        <path
          className="logo__accent"
          d="M13 26 H21 C25 26 25 13 31 13 C37 13 37 19 51 19"
          fill="none"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="logo__name">
        {t('app.brandMain')} <span className="logo__suffix">{t('app.brandSuffix')}</span>
      </span>
    </span>
  );
}
