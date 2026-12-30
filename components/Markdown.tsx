'use client';

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Styled to sit inside the Holmes chat bubbles and AI panels.
const COMPONENTS: Components = {
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold" style={{ color: 'var(--text-primary)' }}>{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  ul: ({ children }) => <ul className="mb-2 last:mb-0 pl-4 list-disc flex flex-col gap-1">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 last:mb-0 pl-4 list-decimal flex flex-col gap-1">{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  h1: ({ children }) => <p className="mb-1.5 font-bold" style={{ fontFamily: 'Syne, sans-serif', color: 'var(--text-primary)' }}>{children}</p>,
  h2: ({ children }) => <p className="mb-1.5 font-bold" style={{ fontFamily: 'Syne, sans-serif', color: 'var(--text-primary)' }}>{children}</p>,
  h3: ({ children }) => <p className="mb-1.5 font-semibold" style={{ fontFamily: 'Syne, sans-serif', color: 'var(--text-primary)' }}>{children}</p>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer" className="underline" style={{ color: 'var(--electric)' }}>{children}</a>
  ),
  code: ({ children }) => (
    <code className="px-1 rounded" style={{ background: 'rgba(177,59,255,0.15)', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.9em' }}>
      {children}
    </code>
  ),
  table: ({ children }) => (
    <div className="mb-2 last:mb-0 overflow-x-auto">
      <table className="w-full text-left border-collapse text-[0.95em]">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="px-2 py-1 font-semibold" style={{ borderBottom: '1px solid rgba(177,59,255,0.35)', color: 'var(--text-primary)' }}>{children}</th>
  ),
  td: ({ children }) => (
    <td className="px-2 py-1" style={{ borderBottom: '1px solid rgba(177,59,255,0.12)' }}>{children}</td>
  ),
};

export default function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
      {children}
    </ReactMarkdown>
  );
}
