/**
 * Prefixo das chaves que o site guarda neste navegador (tema, notação de endereço, abas de cada planta).
 * Até a Etapa N o prefixo era o do nome antigo do projeto (D60); `migrateLegacyStorage` leva o que foi gravado
 * com ele para o prefixo novo, para a troca do nome não apagar as preferências de quem já usava o site.
 */
export const storagePrefix = 'instrumenta';

/** Prefixo das chaves gravadas antes da troca do nome (D60, Etapa N). */
export const legacyStoragePrefix = 'industrialsim';

/**
 * Copia cada chave com o prefixo antigo (`industrialsim:…` ou `industrialsim.…`) para a mesma chave com o prefixo
 * novo e apaga a antiga. Se a chave nova já existe, ela vale (é mais recente) e a antiga só sai. Chamar antes
 * de ler qualquer preferência (main.tsx); repetir não muda nada. Sem armazenamento (modo privado restrito), não
 * faz nada. Devolve quantas chaves migrou.
 */
export function migrateLegacyStorage(storage?: Storage): number {
  let target: Storage;
  try {
    target = storage ?? window.localStorage;
  } catch {
    return 0;
  }

  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < target.length; i++) {
      const key = target.key(i);
      if (key !== null && isLegacyKey(key)) {
        legacyKeys.push(key);
      }
    }

    let migrated = 0;
    for (const key of legacyKeys) {
      const value = target.getItem(key);
      const newKey = storagePrefix + key.slice(legacyStoragePrefix.length);
      if (value !== null && target.getItem(newKey) === null) {
        target.setItem(newKey, value);
        migrated++;
      }
      target.removeItem(key);
    }
    return migrated;
  } catch {
    // Armazenamento cheio ou bloqueado no meio: o que já foi copiado fica; o resto continua com o nome antigo.
    return 0;
  }
}

function isLegacyKey(key: string): boolean {
  const separator = key.charAt(legacyStoragePrefix.length);
  return key.startsWith(legacyStoragePrefix) && (separator === ':' || separator === '.');
}
