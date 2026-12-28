import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../net/session';
import { RequireAccount } from '../account/RequireAccount';
import { AppLink } from '../AppLink';
import { joinPath, plantsPath } from '../links';
import { CodeForm } from './CodeForm';

/**
 * Guarda o código do link enquanto a pessoa entra na conta: assim ele não vai no endereço da página de entrada, que
 * chega aos logs do servidor.
 */
const storageKey = 'instrumenta:join-code';

const codeFromLink = () => decodeURIComponent(window.location.hash.replace(/^#/, ''));

/** O código sai da barra de endereço; se a pessoa já foi levada a Entrar, o endereço é outro. */
function hideCode(): void {
  if (window.location.pathname === joinPath && window.location.hash) {
    window.history.replaceState(null, '', joinPath);
  }
}

/**
 * Página do link de convite (`/join#CÓDIGO`). Pede um clique: abrir um link não pode, sozinho, pôr a conta numa
 * planta. Sem sessão, leva a Entrar e volta para cá com o código.
 */
export function JoinPage() {
  const { t } = useTranslation();
  const [code, setCode] = useState(
    () => codeFromLink() || (window.sessionStorage.getItem(storageKey) ?? ''),
  );
  const signedIn = Boolean(useSession()?.account);

  useEffect(() => {
    hideCode();
    // Outro link aberto nesta mesma aba só troca o fragmento, sem recarregar a página.
    const onHashChange = () => {
      const next = codeFromLink();
      if (next) setCode(next);
      hideCode();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (signedIn) window.sessionStorage.removeItem(storageKey);
    else if (code) window.sessionStorage.setItem(storageKey, code);
  }, [signedIn, code]);

  return (
    <RequireAccount path={joinPath}>
      {() => (
        <div className="auth">
          <section className="auth__card" aria-labelledby="join-title">
            <h1 id="join-title" className="auth__title">
              {t('join.title')}
            </h1>
            <p>{t('join.text')}</p>
            <CodeForm key={code} initialCode={code} wide />
            <AppLink to={plantsPath} className="ui-button auth__wide">
              {t('nav.myPlants')}
            </AppLink>
          </section>
        </div>
      )}
    </RequireAccount>
  );
}
