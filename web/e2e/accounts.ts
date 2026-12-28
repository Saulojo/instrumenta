import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { mailDir } from '../playwright.config';

/** Contas nos testes de ponta a ponta: cadastro e entrada pela tela, com o link lido do e-mail gravado em arquivo. */

export const password = 'uma frase de teste';

/** Texto de um e-mail gravado pelo servidor (.eml), já decodificado; de um com HTML, só a parte em texto. */
function mailBody(source: string): string {
  const boundary = /^Content-Type:\s*multipart\/alternative;\s*boundary="([^"]+)"/im.exec(
    source,
  )?.[1];
  if (boundary) {
    const parts = source.split(`--${boundary}`).slice(1);
    return mailBody(
      (parts.find((part) => /^Content-Type:\s*text\/plain/im.test(part)) ?? '').trimStart(),
    );
  }
  const [head = '', ...rest] = source.split(/\r?\n\r?\n/);
  const body = rest.join('\n\n');
  const encoding = /^Content-Transfer-Encoding:\s*(\S+)/im.exec(head)?.[1]?.toLowerCase();
  if (encoding === 'base64') return Buffer.from(body, 'base64').toString('utf8');
  if (encoding === 'quoted-printable') {
    const bytes = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(bytes, 'latin1').toString('utf8');
  }
  return body;
}

/** Espera o próximo e-mail para `email` com um link para `path` e devolve o link. */
export async function linkFromMail(email: string, path: string, skip = 0): Promise<string> {
  let link = '';
  await expect
    .poll(() => {
      const links = readdirSync(mailDir)
        .filter((name) => name.endsWith('.eml'))
        .sort()
        .map((name) => readFileSync(join(mailDir, name), 'utf8'))
        .filter((source) => source.includes(`To: ${email}`))
        .flatMap((source) => mailBody(source).match(/https?:\/\/\S+/g) ?? [])
        .filter((url) => url.includes(path));
      link = links[skip] ?? '';
      return link;
    })
    .not.toBe('');
  return link;
}

export async function signUp(page: Page, email: string, name: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('auth-sign-up').click();
  await page.getByLabel('Nome de exibição').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('mail-sent')).toContainText(email);
  await page.goto(await linkFromMail(email, '/account/confirm-email'));
  await page.getByRole('button', { name: 'Confirmar o e-mail' }).click();
  await page.getByText('Você já pode entrar').waitFor();
}

export async function signIn(page: Page, email: string, secret = password): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(secret);
  await page.getByTestId('auth-submit').click();
}
