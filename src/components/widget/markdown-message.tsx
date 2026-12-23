"use client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";

// Safe Markdown renderer for chat bubbles (GFM tables, bold, lists, code, links).
// Raw HTML is not rendered (react-markdown escapes it), so model output cannot inject DOM.
export function MarkdownMessage({ content, inverted = true }: { content: string; inverted?: boolean }) {
  const border = inverted ? "border-white/25" : "border-black/15";
  const thBg = inverted ? "bg-white/10" : "bg-black/5";
  const codeBg = inverted ? "bg-black/25" : "bg-black/10";
  return (
    <div className="markdown-body break-words text-[13px] leading-6">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          p: ({ children }) => <p className="whitespace-pre-wrap break-words [&:not(:first-child)]:mt-1.5">{children}</p>,
          strong: ({ children }) => <strong className="font-bold">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium underline underline-offset-2 hover:opacity-80">
              {children}
            </a>
          ),
          ul: ({ children }) => <ul className="my-1.5 list-disc space-y-0.5 pr-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-0.5 pr-5">{children}</ol>,
          li: ({ children }) => <li className="leading-6">{children}</li>,
          h1: ({ children }) => <div className="mb-1 mt-2 text-base font-bold">{children}</div>,
          h2: ({ children }) => <div className="mb-1 mt-2 text-sm font-bold">{children}</div>,
          h3: ({ children }) => <div className="mb-1 mt-1.5 text-[13px] font-bold">{children}</div>,
          h4: ({ children }) => <div className="mb-1 mt-1.5 text-[13px] font-semibold">{children}</div>,
          blockquote: ({ children }) => <blockquote className={`my-1.5 border-r-2 pr-2.5 italic opacity-90 ${inverted ? "border-white/50" : "border-black/30"}`}>{children}</blockquote>,
          table: ({ children }) => (
            <div className={`my-2 overflow-x-auto rounded-lg border ${border}`}>
              <table className={`w-full min-w-[260px] border-collapse text-[11px] ${border}`}>{children}</table>
            </div>
          ),
          th: ({ children }) => <th className={`border ${border} ${thBg} px-2 py-1 text-right align-top font-semibold`}>{children}</th>,
          td: ({ children }) => <td className={`border ${border} px-2 py-1 align-top whitespace-pre-wrap break-words`}>{children}</td>,
          pre: ({ children }) => <pre className={`my-2 overflow-x-auto rounded-lg ${codeBg} p-2.5 font-mono text-[11px] leading-5`}>{children}</pre>,
          code: ({ className, children }) => {
            const isBlock = typeof className === "string" && className.includes("language-");
            if (isBlock) return <code className="block whitespace-pre font-mono text-[11px] leading-5">{children}</code>;
            return <code className={`rounded px-1 py-0.5 font-mono text-[11px] ${codeBg}`}>{children}</code>;
          },
          hr: () => <hr className={`my-2 border-t ${border}`} />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
