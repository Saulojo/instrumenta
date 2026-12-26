import { LayoutList, LogOut, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MenuButton } from '../../design/components';
import { logout } from '../../net/account';
import type { AccountSummary } from '../../net/contracts.generated';
import { refreshSession } from '../../net/session';
import { accountPath, plantsPath } from '../links';
import { navigate } from '../navigation';

/** Sai da conta e volta ao início; a página de onde se sai pode ser só de quem tem conta. */
export async function signOut(): Promise<void> {
  try {
    await logout();
  } finally {
    navigate('/');
    await refreshSession();
  }
}

/** Menu da conta (T02): minhas plantas, a página da conta e sair. */
export function AccountMenu({ account }: { account: AccountSummary }) {
  const { t } = useTranslation();
  return (
    <MenuButton
      icon={UserRound}
      size="sm"
      alignEnd
      className="account-menu"
      menuLabel={t('nav.accountMenu', { name: account.displayName })}
      data-testid="account-menu"
      items={[
        {
          id: 'plants',
          label: t('nav.myPlants'),
          icon: LayoutList,
          onSelect: () => navigate(plantsPath),
        },
        {
          id: 'account',
          label: t('nav.account'),
          icon: UserRound,
          onSelect: () => navigate(accountPath),
          testId: 'open-account',
        },
        'separator',
        {
          id: 'sign-out',
          label: t('nav.signOut'),
          icon: LogOut,
          onSelect: () => void signOut(),
          testId: 'sign-out',
        },
      ]}
    >
      {account.displayName}
    </MenuButton>
  );
}
