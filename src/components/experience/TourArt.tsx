import type { ReactNode } from 'react';

const INK = '#202b36', SUN = '#ff9f1c', STEEL = '#4f7391', WHITE = '#ffffff', PAPER = '#ffe6bd', RED = '#d9483b', GREEN = '#2fa67a';
const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

/** One drawing per section. They all stand on the bottom edge, so they can sit on the ground of any scene. */
export const ART = {
  guide: <g {...line}>
    <path d="M16 66 70 48l60 18 54-18v112l-54 18-60-18-54 18Z" fill={WHITE} />
    <path d="M70 48l60 18v112l-60-18Z" fill={PAPER} />
    <path d="M34 146c20-34 44 10 62-22s22-34 46-28" fill="none" stroke={SUN} strokeWidth="8" strokeDasharray="2 15" />
    <path d="M150 104c-20-26-24-34-24-46a24 24 0 0 1 48 0c0 12-4 20-24 46Z" fill={STEEL} />
    <circle cx="150" cy="57" r="9" fill={WHITE} />
  </g>,
  tutor: <g {...line}>
    <path d="M62 128 44 178M138 128l18 50" fill="none" strokeWidth="7" />
    <rect x="14" y="20" width="172" height="112" rx="9" fill={WHITE} />
    <circle cx="62" cy="68" r="29" fill={PAPER} />
    <path d="M62 68V39a29 29 0 0 1 27 39Z" fill={SUN} />
    <path d="M108 50h56M108 68h38" fill="none" stroke={STEEL} strokeWidth="6" />
    <path d="M36 114c18-9 30 7 46-2s32 6 74-3" fill="none" stroke={RED} strokeWidth="6" />
    <path d="M78 134h44" strokeWidth="9" />
  </g>,
  dashboard: <g {...line}>
    <rect x="26" y="32" width="148" height="146" rx="13" fill={WHITE} />
    <path d="M26 72V45a13 13 0 0 1 13-13h122a13 13 0 0 1 13 13v27Z" fill={SUN} />
    <path d="M62 20v24M138 20v24" strokeWidth="8" />
    <rect x="42" y="88" width="19" height="19" rx="4" fill={GREEN} /><rect x="42" y="117" width="19" height="19" rx="4" fill={GREEN} /><rect x="42" y="146" width="19" height="19" rx="4" fill={WHITE} />
    <path d="M76 98h78M76 127h56M76 156h68" stroke={STEEL} strokeWidth="7" />
  </g>,
  subjects: <g {...line}>
    <rect x="18" y="146" width="158" height="32" rx="6" fill={STEEL} /><path d="M46 146v32M148 146v32" stroke={PAPER} />
    <rect x="34" y="112" width="140" height="34" rx="6" fill={SUN} /><path d="M58 112v34" />
    <rect x="22" y="80" width="134" height="32" rx="6" fill={WHITE} /><path d="M44 96h60" stroke={RED} strokeWidth="7" />
    <path d="m44 44 122-12 3 34L47 78Z" fill={RED} /><path d="m66 42 3 34" stroke={PAPER} />
  </g>,
  vault: <g {...line}>
    <path d="M58 40V10h62l18 18v20Z" fill={WHITE} /><path d="M74 24h32" stroke={SUN} />
    <path d="M42 166v12M158 166v12" strokeWidth="12" />
    <rect x="20" y="36" width="160" height="132" rx="14" fill={STEEL} />
    <rect x="36" y="52" width="128" height="100" rx="8" fill="#6d93b1" />
    <circle cx="92" cy="102" r="31" fill={SUN} />
    <path d="M92 80v44M70 102h44" strokeWidth="6" /><circle cx="92" cy="102" r="9" fill={WHITE} />
    <path d="M144 84v36" strokeWidth="9" />
  </g>,
  companion: <g {...line}>
    <path d="M100 126c-22-16-52-18-84-12v58c32-6 62-4 84 6 22-10 52-12 84-6v-58c-32-6-62-4-84 12Z" fill={WHITE} />
    <path d="M100 126v52M34 132c18-2 34 0 48 6M34 152c18-2 34 0 48 6M166 132c-18-2-34 0-48 6M166 152c-18-2-34 0-48 6" fill="none" stroke={STEEL} />
    <path d="M100 126v52" />
    <path d="M58 12h84a14 14 0 0 1 14 14v42a14 14 0 0 1-14 14h-30l-14 18-8-18H58a14 14 0 0 1-14-14V26a14 14 0 0 1 14-14Z" fill={SUN} />
    <path d="M88 38c0-16 25-15 25 1 0 10-13 9-13 19" fill="none" strokeWidth="7" /><circle cx="100" cy="70" r="2" strokeWidth="7" />
  </g>,
  community: <g {...line}>
    <path d="M22 16h84a14 14 0 0 1 14 14v40a14 14 0 0 1-14 14H54l-20 19V84H22A14 14 0 0 1 8 70V30a14 14 0 0 1 14-14Z" fill={STEEL} />
    <path d="M44 40v5M80 40v5" stroke={WHITE} strokeWidth="8" /><path d="M42 59c10 11 30 11 40 0" fill="none" stroke={WHITE} strokeWidth="6" />
    <path d="M104 58h74a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14h-10v20l-22-20h-42a14 14 0 0 1-14-14V72a14 14 0 0 1 14-14Z" fill={WHITE} />
    <path d="M118 90h.1M141 90h.1M164 90h.1" stroke={RED} strokeWidth="11" />
    <path d="M10 152h180" strokeWidth="10" /><path d="M34 156v22M166 156v22" strokeWidth="7" />
    <path d="M50 122h30l-4 28H54Z" fill={PAPER} />
  </g>,
  doubts: <g {...line}>
    <path d="m66 8 66 7-9 86-66-7Z" fill={WHITE} />
    <path d="M84 40c2-17 28-14 26 3-1 11-14 10-15 20" fill="none" stroke={RED} strokeWidth="8" /><circle cx="93" cy="78" r="2" stroke={RED} strokeWidth="8" />
    <path d="M22 92h156v72a14 14 0 0 1-14 14H36a14 14 0 0 1-14-14Z" fill={STEEL} />
    <path d="M14 92h172" strokeWidth="13" /><path d="M56 92h84" stroke={PAPER} strokeWidth="5" />
    <path d="M66 136h68" stroke={PAPER} strokeWidth="10" />
  </g>,
  toppers: <g {...line}>
    <path d="M52 34H22c0 32 10 48 38 52M148 34h30c0 32-10 48-38 52" fill="none" strokeWidth="9" />
    <path d="M48 16h104c0 60-14 98-52 98S48 76 48 16Z" fill={WHITE} />
    <path d="m100 34 8 17 19 2-14 13 4 19-17-10-17 10 4-19-14-13 19-2Z" fill={RED} />
    <path d="M100 114v28" strokeWidth="14" /><path d="M66 142h68v36H66Z" fill={STEEL} /><path d="M84 160h32" stroke={PAPER} />
  </g>,
  quiz: <g {...line}>
    <rect x="14" y="30" width="140" height="148" rx="14" fill={WHITE} />
    <path d="M34 54h72" strokeWidth="8" />
    <rect x="30" y="72" width="108" height="25" rx="8" fill={PAPER} /><rect x="30" y="105" width="108" height="25" rx="8" fill={GREEN} /><rect x="30" y="138" width="108" height="25" rx="8" fill={PAPER} />
    <path d="m44 117 6 6 12-12" fill="none" stroke={WHITE} strokeWidth="6" />
    <path d="M154 12v12M144 10h20" strokeWidth="7" /><circle cx="154" cy="52" r="30" fill={SUN} /><path d="M154 52V34M154 52l11 8" strokeWidth="6" />
  </g>,
  battle: <g {...line}>
    <g transform="rotate(40 100 98)"><path d="m100-4 13 17v101H87V13Z" fill={WHITE} /><path d="M70 114h60" strokeWidth="13" /><path d="M100 120v38" stroke={STEEL} strokeWidth="14" /></g>
    <g transform="rotate(-40 100 98)"><path d="m100-4 13 17v101H87V13Z" fill={WHITE} /><path d="M70 114h60" strokeWidth="13" /><path d="M100 120v38" stroke={STEEL} strokeWidth="14" /></g>
    <circle cx="100" cy="86" r="33" fill={SUN} />
    <path d="m82 74 8 25 8-25M120 78c-3-6-14-5-14 1 0 8 14 5 14 13 0 7-12 8-15 1" fill="none" strokeWidth="6" />
  </g>,
  leaderboard: <g {...line}>
    <rect x="12" y="104" width="58" height="74" fill={STEEL} /><rect x="70" y="72" width="60" height="106" fill={SUN} /><rect x="130" y="126" width="58" height="52" fill={WHITE} />
    <path d="m74 56-6-38 18 15 14-23 14 23 18-15-6 38Z" fill={PAPER} />
    <path d="m92 100 11-9v42" fill="none" strokeWidth="8" /><path d="M31 130c0-13 21-12 20 1-1 9-20 13-20 25h21" fill="none" stroke={WHITE} strokeWidth="7" />
    <path d="M149 142c4-7 19-6 18 3 0 7-10 7-10 7s12 0 11 8c-1 9-17 9-20 2" fill="none" strokeWidth="6" />
  </g>,
  rescue: <g {...line}>
    <path d="M68 62V42a12 12 0 0 1 12-12h40a12 12 0 0 1 12 12v20" fill="none" strokeWidth="10" />
    <rect x="12" y="60" width="176" height="118" rx="16" fill={RED} /><path d="M12 92h176" />
    <circle cx="100" cy="116" r="39" fill={WHITE} />
    <path d="M91 92h18v15h15v18h-15v15H91v-15H76v-18h15Z" fill={RED} strokeWidth="4" />
  </g>,
  memory: <g {...line}>
    <rect x="52" y="44" width="92" height="124" rx="12" fill={STEEL} transform="rotate(-19 98 168)" />
    <rect x="54" y="42" width="92" height="124" rx="12" fill={WHITE} transform="rotate(16 100 168)" />
    <rect x="54" y="50" width="92" height="124" rx="12" fill={SUN} />
    <path d="M100 70a27 27 0 0 0-14 50v10h28v-10a27 27 0 0 0-14-50Z" fill={WHITE} /><path d="M90 146h20M94 104l6 7 6-7" fill="none" />
  </g>,
  watch: <g {...line}>
    <rect x="22" y="40" width="156" height="108" rx="11" fill={STEEL} /><rect x="36" y="53" width="128" height="82" rx="4" fill={WHITE} />
    <path d="M86 72v44l38-22Z" fill={RED} /><path d="M6 150h188l-11 28H17Z" fill={PAPER} /><path d="M80 162h40" />
  </g>,
} satisfies Record<string, ReactNode>;

export function Art({ name }: { name: keyof typeof ART }) {
  return <svg viewBox="0 0 200 181" aria-hidden="true">{ART[name]}</svg>;
}
