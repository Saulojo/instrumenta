import { describe, expect, it } from 'vitest';
import ptBR from './pt-BR/translation.json';

/** Todos os textos do arquivo de idioma, com a chave. */
function texts(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    texts(value, path ? `${path}.${key}` : key),
  );
}

describe('textos da interface (pt-BR)', () => {
  it('falam com quem usa, não do desenvolvimento: sem etapas, fases, decisões nem como o site é feito', () => {
    // Revisão de 21/12/2026: "Novos cenários entram como pacotes de arquivos (modelo 3D e descrição), sem mudar o
    // site." aparecia na escolha de cenário. É o princípio 7 do descritivo, não algo que o usuário faz.
    const developerTalk =
      /\b(Etapa|Fase) \d|\bD\d{2}\b|pacotes? de arquivos|sem mudar o site|orientad[oa]s? a dados|descritivo/i;
    const offending = texts(ptBR).filter(([, text]) => developerTalk.test(text));
    expect(offending).toEqual([]);
  });
});
