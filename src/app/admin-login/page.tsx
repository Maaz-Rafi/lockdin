import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminLoginForm } from '@/components/auth/AdminLoginForm';
import { adminConfig, getAdminAccess, googleProviderEnabled } from '@/lib/auth/admin';
import { passwordConfigured } from '@/lib/auth/password.mjs';

export const metadata: Metadata = {
  title: 'Admin Sign-In | LOCKD.IN',
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await getAdminAccess()).authorized) redirect('/admin');
  const { error } = await searchParams;
  return <AdminLoginForm passwordEnabled={passwordConfigured(adminConfig())} googleEnabled={Boolean(adminConfig().email) && await googleProviderEnabled()} error={error} />;
}
