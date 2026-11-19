'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';

export function DocumentLink({href,...props}:Omit<ComponentProps<typeof Link>,'href'|'onNavigate'> & {href:string}) {
  const path=href.split(/[?#]/,1)[0];
  const community=path==='/community'||path.startsWith('/community/');
  // The microphone policy is attached to the current HTML document.
  return <Link {...props} href={href} prefetch={community?false:props.prefetch ?? false}
    onNavigate={community?event=>{event.preventDefault();window.location.assign(href);}:undefined} />;
}
