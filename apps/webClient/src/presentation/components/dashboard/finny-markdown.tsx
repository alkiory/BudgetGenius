import { createContext, useContext, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";

/**
 * Finny answers in light Markdown (`**bold**`, `- items`, `### sections`) for
 * a narrow rail. Rendering the reply as one raw string showed the asterisks
 * and rules to the user, so the answer now goes through react-markdown with a
 * restricted component map: the syntax is handled by a maintained dependency
 * and this file only decides what a 22rem column can show.
 *
 * The map is the safety boundary. Only inline formatting, lists, headings,
 * quotes and fenced code are allowed, so raw HTML is never injected; tables
 * (which do not fit the rail), images and horizontal rules (models sprinkle
 * `---` between every section) are dropped rather than half-rendered, and a
 * link must be http(s) or it stays as plain text.
 */

const ALLOWED_ELEMENTS = [
  "p",
  "br",
  "strong",
  "em",
  "del",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "code",
  "pre",
  "blockquote",
  "a",
];

/** A whole reply wrapped in one fence is Markdown typing, not code. */
const WRAPPING_FENCE = /^\s*```[a-z]*\n([\s\S]*?)\n```\s*$/i;

/** Set while a `code` element is inside a `pre`, so it skips the inline chip. */
const InBlockCode = createContext(false);

function SectionHeading({ children }: { children?: ReactNode }) {
  return (
    <h3 className="text-[0.85rem] font-semibold leading-snug text-teal-700 dark:text-teal-300">
      {children}
    </h3>
  );
}

function Code({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  if (useContext(InBlockCode)) {
    return <code className={className}>{children}</code>;
  }
  return (
    <code className="rounded bg-slate-900/[0.06] px-1 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-white/10 dark:text-slate-100">
      {children}
    </code>
  );
}

function Pre({ children }: { children?: ReactNode }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-slate-900/5 p-2 font-mono text-[0.8rem] leading-relaxed text-slate-800 dark:bg-black/30 dark:text-slate-200">
      <InBlockCode.Provider value>{children}</InBlockCode.Provider>
    </pre>
  );
}

function Anchor({ children, href }: { children?: ReactNode; href?: string }) {
  // `javascript:` and relative targets are dropped by react-markdown's
  // url sanitizer, but an empty href still renders a focusable link; showing
  // the text is both safer and clearer in a chat bubble.
  if (!href || !/^https?:\/\//i.test(href)) return <span>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="font-medium text-teal-700 underline decoration-teal-500/40 underline-offset-2 hover:decoration-teal-500 dark:text-teal-300"
    >
      {children}
    </a>
  );
}

const components: Components = {
  h1: SectionHeading,
  h2: SectionHeading,
  h3: SectionHeading,
  h4: SectionHeading,
  h5: SectionHeading,
  h6: SectionHeading,
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  strong: ({ children }) => (
    <strong className="font-semibold text-slate-900 dark:text-white">
      {children}
    </strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => <del className="opacity-70">{children}</del>,
  ul: ({ children }) => (
    <ul className="list-disc space-y-1 pl-4 marker:text-teal-600 dark:marker:text-teal-300">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal space-y-1 pl-4 marker:text-teal-600 dark:marker:text-teal-300">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-teal-500/40 pl-3 text-slate-600 dark:text-slate-400">
      {children}
    </blockquote>
  ),
  code: Code,
  pre: Pre,
  a: Anchor,
};

export function FinnyMarkdown({ content }: { content: string }) {
  const fence = WRAPPING_FENCE.exec(content);
  // A reply that opens and closes two separate blocks matches the same pattern
  // with everything between them inside; stripping both ends would leave the
  // inner fences unbalanced and turn the prose between them into code.
  const singleBlock = fence !== null && !fence[1].includes("```");

  return (
    <div className="space-y-2">
      <Markdown allowedElements={ALLOWED_ELEMENTS} components={components}>
        {singleBlock ? fence[1] : content}
      </Markdown>
    </div>
  );
}
