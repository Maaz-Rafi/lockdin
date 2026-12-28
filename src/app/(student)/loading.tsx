import { PageShell } from '@/components/layout/PageShell';
import { Shimmer } from '@/components/ui/Shimmer';

export default function Loading() {
  return <PageShell placeholder><Shimmer kind="page" label="Opening the page…" /></PageShell>;
}
