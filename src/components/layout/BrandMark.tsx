import Image from 'next/image';
import lockdinLogo from '@/app/lockdin-logo.png';

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <Image
      src={lockdinLogo}
      alt="LOCKD.IN logo"
      width={size}
      height={size}
      loading="eager"
      className="shrink-0 rounded-lg border border-[var(--line)]/40 bg-[#0D1B2A] object-cover"
    />
  );
}
