import { useRef, useState } from "react";
import {
  CheckSquare,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Square,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { ChatSession, DocumentItem } from "../types";

interface SidebarProps {
  documents: DocumentItem[];
  selectedDocIds: string[];
  onToggleDoc: (docId: string) => void;
  onSelectAllDocs: () => void;
  onUploadFile: (file: File) => Promise<void>;
  onDeleteDoc: (docId: string) => Promise<void>;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  isUploading: boolean;
  onCloseMobile?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Sidebar({
  documents,
  selectedDocIds,
  onToggleDoc,
  onSelectAllDocs,
  onUploadFile,
  onDeleteDoc,
  sessions,
  activeSessionId,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  isUploading,
  onCloseMobile,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      await onUploadFile(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-silver bg-canvas-soft">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-silver bg-canvas px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-display text-xs font-black tracking-tight text-on-primary">
            DP
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-black tracking-tight text-ink">
                DocPulse
              </span>
              <span className="rounded-sm bg-badge-yellow px-1.5 py-0.5 text-[10px] font-bold uppercase text-navy">
                RAG
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate">Grounded Doc Engine</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex h-8 items-center gap-1 rounded-pill bg-primary px-3 text-xs font-bold text-on-primary transition hover:opacity-85"
            title="New conversation"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-silver bg-canvas text-ink md:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Upload Card */}
      <div className="p-3.5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.docx"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <div
          onClick={() => !isUploading && fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!isUploading) void handleFiles(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-3 py-4 text-center transition ${
            isDragging
              ? "border-primary bg-sky/25"
              : "border-border-gray bg-canvas hover:border-primary"
          } ${isUploading ? "pointer-events-none opacity-70" : ""}`}
        >
          {isUploading ? (
            <>
              <Loader2 className="mb-1.5 h-5 w-5 animate-spin text-ink" />
              <span className="text-xs font-bold text-ink">Indexing document...</span>
            </>
          ) : (
            <>
              <UploadCloud className="mb-1.5 h-5 w-5 text-ink" />
              <span className="text-xs font-bold text-ink">Upload Documents</span>
              <span className="mt-0.5 text-[11px] font-medium text-slate">
                PDF, DOCX, TXT, MD (max 20MB)
              </span>
            </>
          )}
        </div>
      </div>

      {/* Document Library */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate">
            Documents ({documents.length})
          </span>
          {documents.length > 0 && (
            <button
              type="button"
              onClick={onSelectAllDocs}
              className="text-[11px] font-bold text-royal hover:underline"
            >
              {selectedDocIds.length === documents.length ? "Clear filter" : "Select all"}
            </button>
          )}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {documents.length === 0 ? (
            <div className="rounded-lg border border-silver bg-canvas p-3 text-xs font-medium text-slate">
              No documents indexed yet. Upload a file above to ask citation-backed questions.
            </div>
          ) : (
            documents.map((doc) => {
              const isSelected = selectedDocIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  className={`group flex items-start gap-2 rounded-lg border p-2.5 transition ${
                    isSelected
                      ? "border-2 border-primary bg-canvas"
                      : "border-silver bg-canvas/80 hover:border-border-gray"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleDoc(doc.id)}
                    className="mt-0.5 shrink-0 text-ink"
                    title="Include in search scope"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4 text-border-gray" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-slate" />
                      <span className="truncate text-xs font-bold text-ink" title={doc.filename}>
                        {doc.filename}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted-gray">
                      <span>{doc.page_count}p</span>
                      <span>·</span>
                      <span>{doc.chunk_count} chunks</span>
                      <span>·</span>
                      <span>{formatBytes(doc.file_size)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteDoc(doc.id)}
                    className="shrink-0 rounded p-1 text-muted-gray opacity-100 transition hover:bg-canvas-soft hover:text-negative md:opacity-0 md:group-hover:opacity-100"
                    title="Delete document"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Past Chat Sessions */}
        {sessions.length > 0 && (
          <div className="mt-3 border-t border-silver pb-3 pt-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate">
              Recent Chats
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onSelectSession(s.id)}
                  className={`group flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition ${
                    activeSessionId === s.id
                      ? "bg-primary font-bold text-on-primary"
                      : "font-medium text-slate hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{s.title}</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(s.id);
                    }}
                    className="ml-1 rounded p-0.5 opacity-100 hover:text-negative md:opacity-0 md:group-hover:opacity-100"
                    title="Delete chat"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
