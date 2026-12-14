import { FileText, Gauge, X } from "lucide-react";
import { ChatMetrics, Citation } from "../types";

interface SourceDrawerProps {
  citations: Citation[];
  activeIndex: number | null;
  metrics?: ChatMetrics | null;
  onSelect: (index: number) => void;
  onClose: () => void;
}

export function SourceDrawer({
  citations,
  activeIndex,
  metrics,
  onSelect,
  onClose,
}: SourceDrawerProps) {
  return (
    <aside className="flex h-full w-full max-w-md flex-col border-l border-silver bg-canvas md:w-[380px] lg:w-[420px]">
      <div className="flex items-center justify-between border-b border-silver px-5 py-3.5">
        <div>
          <h2 className="font-display text-sm font-black tracking-tight text-ink">
            Source Inspector
          </h2>
          <p className="text-xs font-medium text-slate">
            {citations.length} retrieved {citations.length === 1 ? "passage" : "passages"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-silver p-1.5 text-ink transition hover:border-primary hover:bg-canvas-soft"
          aria-label="Close source inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {metrics && (
        <div className="flex flex-wrap items-center gap-3 border-b border-silver bg-canvas-soft px-5 py-2.5 font-mono text-[11px] text-slate">
          <span className="inline-flex items-center gap-1 font-bold text-ink">
            <Gauge className="h-3.5 w-3.5" />
            Trace
          </span>
          {metrics.retrieval_ms !== undefined && <span>Retrieval: {metrics.retrieval_ms}ms</span>}
          {metrics.llm_ms !== undefined && <span>LLM: {metrics.llm_ms}ms</span>}
          {metrics.total_ms !== undefined && <span>Total: {metrics.total_ms}ms</span>}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {citations.length === 0 ? (
          <div className="rounded-lg border border-silver bg-canvas-soft p-4 text-xs font-medium text-slate">
            No passages met the similarity threshold for this response.
          </div>
        ) : (
          citations.map((c) => {
            const isActive = activeIndex === c.index;
            const scorePct = Math.round(c.score * 100);
            return (
              <div
                key={c.chunk_id}
                onClick={() => onSelect(c.index)}
                className={`cursor-pointer rounded-lg p-4 transition ${
                  isActive
                    ? "border-2 border-primary bg-canvas-soft"
                    : "border border-silver bg-canvas hover:border-border-gray"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 font-mono text-[11px] font-bold text-on-primary">
                      {c.index}
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-bold text-ink">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-slate" />
                      <span className="truncate">{c.filename}</span>
                    </span>
                  </div>
                  <span className="shrink-0 rounded-sm bg-canvas-soft px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    p.{c.page_number}
                  </span>
                </div>

                <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-slate">
                  <span>Similarity match</span>
                  <span className="font-bold text-royal">{scorePct}%</span>
                </div>

                <p className="whitespace-pre-wrap text-[13px] font-medium leading-relaxed text-ink">
                  {c.content}
                </p>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
