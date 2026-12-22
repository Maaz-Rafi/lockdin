import { redirect } from 'next/navigation';

export default function AdminTopicGraphRedirectPage() {
  redirect('/admin/guide?tab=graph');
}
