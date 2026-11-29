import { redirect } from 'next/navigation';
import { getCurrentAccount } from '@/lib/authz';
import { getAiModel, getAnthropicKeySource, getSetting } from '@/lib/settings';
import ConfiguracioClient from '@/components/forms/ConfiguracioClient';

export const dynamic = 'force-dynamic';

/**
 * Configuració global. La connexió amb el BARRUF és només del superadmin
 * (docs/pla-rols.md §1); la còpia de seguretat de la BD, de qualsevol admin.
 */
export default async function ConfiguracioPage() {
  const account = await getCurrentAccount();
  if (!account) redirect('/login');
  if (account.role !== 'superadmin' && account.role !== 'admin') redirect('/');

  const [barrufApiUrl, barrufApiKey, anthropicKeySource, anthropicModel, publicBaseUrl] = await Promise.all([
    getSetting('barruf_api_url'),
    getSetting('barruf_api_key'),
    getAnthropicKeySource(),
    getAiModel(),
    getSetting('public_base_url'),
  ]);

  return (
    <ConfiguracioClient
      barrufApiUrl={barrufApiUrl ?? ''}
      barrufApiKeyConfigured={Boolean(barrufApiKey)}
      anthropicKeySource={anthropicKeySource}
      anthropicModel={anthropicModel}
      publicBaseUrl={publicBaseUrl ?? ''}
      isSuperadmin={account.role === 'superadmin'}
    />
  );
}
