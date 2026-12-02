/** Junta nomes de classe, ignorando os vazios e falsos. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
