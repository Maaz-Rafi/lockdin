import Image from 'next/image';

export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <Image
      src="/lockdin-logo.webp"
      alt=""
      width={size}
      height={size}
      unoptimized
      loading="eager"
      className="shrink-0 rounded-lg"
    />
  );
}
