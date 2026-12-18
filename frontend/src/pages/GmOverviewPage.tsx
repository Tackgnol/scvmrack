import { GmOverview } from '@/components/organisms/GmOverview/GmOverview';
import { appHistory } from '@/router/history';

async function openParty(id: string) {
  await appHistory.push('/party/' + id);
  appHistory.flush();
}

export function GmOverviewPage() {
  return <GmOverview onCreated={openParty} />;
}
