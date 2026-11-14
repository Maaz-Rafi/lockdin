
import { PageShell } from '@/components/layout/PageShell';
import { MembershipPage } from '@/components/billing/MembershipPage';

export default function Page() {
  return <PageShell><MembershipPage account/></PageShell>;
}
