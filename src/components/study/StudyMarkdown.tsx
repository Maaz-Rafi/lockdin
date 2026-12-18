import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { normalizeMathDelimiters } from '@/lib/markdown/math-normalize';
import styles from './StudyWorkspace.module.css';

// Render text only; raw HTML and remote images from model output are never executed.
export function StudyMarkdown({ children, citations, openCitation }: {
  children: string;
  citations?: ReadonlySet<string>;
  openCitation?: (id: string) => void;
}) {
  const withCitations = citations ? children.replace(/\[(S\d+)\]/g, (marker, id) =>
    citations.has(id) ? `[${id}](#study-citation-${id})` : marker) : children;
  const markdown = normalizeMathDelimiters(withCitations);
  return <div className={styles.markdown}><Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, { trust: false, strict: 'ignore' }]]}
    skipHtml components={{
      table: ({ children }) => <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Response table"><table>{children}</table></div>,
      a: ({ children, href }) => {
        const id = href?.match(/^#study-citation-(S\d+)$/)?.[1];
        if (id && citations?.has(id) && openCitation) {
          return <button type="button" className={styles.inlineCitation} aria-label={`Open citation ${id}`}
            onClick={() => openCitation(id)}>{children}</button>;
        }
        return citations ? <span>{children}</span> : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
      },
      img: ({ alt }) => <span>{alt}</span>,
    }}>{markdown}</Markdown></div>;
}
