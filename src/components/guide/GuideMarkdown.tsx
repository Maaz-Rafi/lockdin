'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { normalizeMathDelimiters } from '@/lib/markdown/math-normalize';
import { normalizeLegacyTeachingOutput } from '@/lib/markdown/legacy-teaching-normalize';
import { isSafeInlineSvg } from '@/lib/guide/safe-diagram';

export function GuideMarkdown({
  content,
  className = '',
}: {
  content: string;
  className?: string;
}) {
  const normalized = normalizeMathDelimiters(normalizeLegacyTeachingOutput(content));
  return (
    <div
      className={`guide-markdown prose-sm max-w-none break-words text-[var(--text)] [&_h1]:font-display [&_h1]:text-lg [&_h1]:font-bold [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h2]:font-display [&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_p]:leading-relaxed [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--line)] [&_th]:bg-[var(--surface-2)] [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_td]:min-w-24 [&_td]:align-top [&_td]:border [&_td]:border-[var(--line)] [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:text-xs [&_code]:rounded [&_code]:bg-[var(--surface-3)] [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-[var(--line)] [&_pre]:bg-[var(--bg)] [&_pre]:p-3 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent)] [&_blockquote]:pl-3 [&_blockquote]:text-[var(--text-2)] [&_.katex-error]:!text-[var(--text)] ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { trust: false, strict: 'ignore' }]]}
        skipHtml
        components={{
          // A wide table scrolls on its own, so its words never get squeezed on a phone.
          table: ({ children }) => <div className="my-2 overflow-x-auto"><table>{children}</table></div>,
          code({ className: codeClass, children, ...props }) {
            const match = /language-svg/i.exec(codeClass || '');
            if (match) {
              const rawSvg = String(children || '').trim();
              if (isSafeInlineSvg(rawSvg)) {
                return (
                  <div
                    className="my-3 w-full overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 text-[var(--text)] [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
                    role="img"
                    aria-label="Lockie teaching diagram"
                    dangerouslySetInnerHTML={{ __html: rawSvg }}
                  />
                );
              }
            }
            return (
              <code className={codeClass} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
