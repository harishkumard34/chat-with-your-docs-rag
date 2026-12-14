import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowRight, Check, Copy } from "lucide-react";
import { ChatMessage, Citation } from "../types";

interface MessageBubbleProps {
  message: ChatMessage;
  onOpenCitation: (citations: Citation[], index: number, metrics?: ChatMessage["metrics_json"]) => void;
}

function linkifyCitations(text: string): string {
  return text.replace(/\[(\d+)\](?!\(|\[)/g, "[[$1]](#cite-$1)");
}

export function MessageBubble({ message, onOpenCitation }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-xl bg-primary px-5 py-3 text-[15px] font-medium leading-relaxed text-on-primary">
          {message.content}
        </div>
      </div>
    );
  }

  const citations = message.citations_json ?? [];
  const metrics = message.metrics_json;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-3 rounded-lg border border-silver bg-canvas p-4 sm:p-5">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <span className="font-display text-xs font-black uppercase tracking-wide text-ink">
            DocPulse Answer
          </span>
          {message.isStreaming && (
            <span className="rounded-sm bg-badge-yellow px-1.5 py-0.5 text-[10px] font-bold uppercase text-navy">
              Live
            </span>
          )}
        </div>
        {!message.isStreaming && message.content && (
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-xl border border-silver px-2.5 py-1 text-[11px] font-bold text-ink transition hover:border-primary"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>

      {/* Monochrome pill source chips */}
      {citations.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {citations.map((c) => (
            <button
              key={c.chunk_id}
              type="button"
              onClick={() => onOpenCitation(citations, c.index, metrics)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-xl border-2 border-ink bg-canvas px-3 py-1 text-left text-xs font-bold text-ink transition hover:bg-ink hover:text-on-primary sm:max-w-[240px]"
            >
              <span className="font-mono text-[11px]">[{c.index}]</span>
              <span className="truncate">{c.filename}</span>
              <span className="shrink-0 font-mono text-[10px] opacity-75">p.{c.page_number}</span>
            </button>
          ))}
        </div>
      )}

      {/* Markdown body */}
      <div className="prose prose-sm max-w-none overflow-x-auto text-[15px] font-medium leading-relaxed text-ink prose-headings:font-display prose-headings:font-black prose-headings:text-ink prose-p:my-2 prose-code:rounded-xs prose-code:bg-canvas-soft prose-code:px-1.5 prose-code:py-0.5 prose-code:font-mono prose-code:text-[13px] prose-pre:rounded-lg prose-pre:bg-primary prose-pre:text-on-primary">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => {
              if (href?.startsWith("#cite-")) {
                const idx = Number(href.replace("#cite-", ""));
                return (
                  <button
                    type="button"
                    onClick={() => onOpenCitation(citations, idx, metrics)}
                    className="mx-0.5 inline-flex h-5 min-w-[20px] -translate-y-0.5 items-center justify-center rounded-full border border-ink bg-canvas px-1.5 font-mono text-[10px] font-bold text-ink transition hover:bg-primary hover:text-on-primary"
                  >
                    {idx}
                  </button>
                );
              }
              return (
                <a href={href} target="_blank" rel="noreferrer" className="font-bold text-royal underline">
                  {children}
                </a>
              );
            },
          }}
        >
          {linkifyCitations(message.content || (message.isStreaming ? "..." : ""))}
        </ReactMarkdown>
      </div>

      {/* Footer trace + PayPal weight-900 arrow link */}
      {!message.isStreaming && metrics && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-silver pt-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate">
            {metrics.total_ms !== undefined && <span>{metrics.total_ms}ms total</span>}
            {metrics.retrieval_ms !== undefined && <span>{metrics.retrieval_ms}ms retrieval</span>}
            {metrics.top_score !== undefined && (
              <span>Top match {Math.round(metrics.top_score * 100)}%</span>
            )}
          </div>
          {citations.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenCitation(citations, citations[0].index, metrics)}
              className="inline-flex items-center gap-1 text-xs font-black text-royal hover:underline"
            >
              Inspect sources
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
