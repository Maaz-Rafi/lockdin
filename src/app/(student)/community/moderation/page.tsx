import { Management } from '@/components/hub/Management';
import { PageShell } from '@/components/layout/PageShell';

export default function CommunityModerationPage() {
  return <PageShell><Management admin={false}/></PageShell>;
}
