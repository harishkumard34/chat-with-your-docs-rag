import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, ArrowUp, Database, FileSearch } from "lucide-react";
import {
  deleteDocument,
  deleteSession,
  fetchDocuments,
  fetchHealth,
  fetchSessionMessages,
  fetchSessions,
  streamChatQuery,
  uploadDocument,
} from "./api/client";
import { MessageBubble } from "./components/MessageBubble";
import { Sidebar } from "./components/Sidebar";
import { SourceDrawer } from "./components/SourceDrawer";
import { ChatMessage, ChatMetrics, ChatSession, Citation, DocumentItem, HealthStatus } from "./types";

const SAMPLE_QUESTIONS = [
  "Summarize the key takeaways across the uploaded documents.",
  "What specific requirements, metrics, or deadlines are mentioned?",
  "Are there any risks, limitations, or open action items?",
];

export default function App() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [input, setInput] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerCitations, setDrawerCitations] = useState<Citation[]>([]);
  const [drawerActiveIndex, setDrawerActiveIndex] = useState<number | null>(null);
  const [drawerMetrics, setDrawerMetrics] = useState<ChatMetrics | null | undefined>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const refreshInitial = useCallback(async () => {
    try {
      const [docs, sess, h] = await Promise.all([
        fetchDocuments(),
        fetchSessions(),
        fetchHealth().catch(() => null),
      ]);
      setDocuments(docs);
      setSelectedDocIds(docs.map((d) => d.id));
      setSessions(sess);
      setHealth(h);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to connect to backend.");
    }
  }, []);

  useEffect(() => {
    void refreshInitial();
  }, [refreshInitial]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleUploadFile = async (file: File) => {
    setErrorBanner(null);
    setIsUploading(true);
    try {
      const uploaded = await uploadDocument(file);
      setDocuments((prev) => [uploaded, ...prev]);
      setSelectedDocIds((prev) => [...prev, uploaded.id]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    setErrorBanner(null);
    try {
      await deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleToggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSelectAllDocs = () => {
    if (selectedDocIds.length === documents.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(documents.map((d) => d.id));
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    setErrorBanner(null);
    setActiveSessionId(sessionId);
    try {
      const msgs = await fetchSessionMessages(sessionId);
      setMessages(msgs);
      setDrawerOpen(false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to load chat session.");
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setMessages([]);
        setDrawerOpen(false);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to delete session.");
    }
  };

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setDrawerOpen(false);
    setErrorBanner(null);
  };

  const handleOpenCitation = (
    citations: Citation[],
    index: number,
    metrics?: ChatMetrics | null
  ) => {
    setDrawerCitations(citations);
    setDrawerActiveIndex(index);
    setDrawerMetrics(metrics);
    setDrawerOpen(true);
  };

  const handleSend = async (customQuery?: string) => {
    const query = (customQuery ?? input).trim();
    if (!query || isStreaming) return;
    if (documents.length === 0) {
      setErrorBanner("Upload at least one document in the left sidebar first.");
      return;
    }

    setErrorBanner(null);
    if (!customQuery) setInput("");

    const tempUserMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: query,
    };
    const tempAssistantId = `assistant-${Date.now()}`;
    const tempAssistantMsg: ChatMessage = {
      id: tempAssistantId,
      role: "assistant",
      content: "",
      citations_json: [],
      isStreaming: true,
    };

    setMessages((prev) => [...prev, tempUserMsg, tempAssistantMsg]);
    setIsStreaming(true);

    const docScope =
      selectedDocIds.length > 0 && selectedDocIds.length < documents.length
        ? selectedDocIds
        : null;

    try {
      await streamChatQuery(
        {
          query,
          session_id: activeSessionId,
          document_ids: docScope,
        },
        {
          onSources: ({ session_id, sources }) => {
            if (!activeSessionId) {
              setActiveSessionId(session_id);
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, citations_json: sources } : m))
            );
          },
          onToken: (text) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + text } : m
              )
            );
          },
          onReset: () => {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, content: "" } : m))
            );
          },
          onDone: ({ session_id, message_id, metrics }) => {
            setActiveSessionId(session_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, id: message_id, isStreaming: false, metrics_json: metrics }
                  : m
              )
            );
            void fetchSessions().then(setSessions).catch(() => undefined);
          },
          onError: (detail) => {
            setErrorBanner(detail);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, isStreaming: false, content: m.content || "Error generating response." }
                  : m
              )
            );
          },
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send message.";
      setErrorBanner(msg);
      setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink">
      <Sidebar
        documents={documents}
        selectedDocIds={selectedDocIds}
        onToggleDoc={handleToggleDoc}
        onSelectAllDocs={handleSelectAllDocs}
        onUploadFile={handleUploadFile}
        onDeleteDoc={handleDeleteDoc}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewChat={handleNewChat}
        onSelectSession={(id) => void handleSelectSession(id)}
        onDeleteSession={(id) => void handleDeleteSession(id)}
        isUploading={isUploading}
      />

      {/* Main Canvas */}
      <main className="flex min-w-0 flex-1 flex-col bg-canvas">
        {/* PayPal Nav Bar */}
        <header className="flex items-center justify-between border-b border-silver bg-canvas px-6 py-3">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <FileSearch className="h-4 w-4 text-ink" />
            <span>
              {documents.length === 0
                ? "No documents loaded"
                : selectedDocIds.length === 0 || selectedDocIds.length === documents.length
                ? `Searching all ${documents.length} document${documents.length > 1 ? "s" : ""}`
                : `Filtered to ${selectedDocIds.length} of ${documents.length} documents`}
            </span>
          </div>
          {health && (
            <div className="hidden items-center gap-2 rounded-xl border border-silver bg-canvas px-3 py-1 font-mono text-[11px] font-medium text-ink sm:inline-flex">
              <Database className="h-3 w-3 text-royal" />
              <span>{health.pgvector ? "pgvector" : "postgres"}</span>
              <span>·</span>
              <span>{health.chat_model}</span>
            </div>
          )}
        </header>

        {/* Error Toast */}
        {errorBanner && (
          <div className="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between rounded-lg border-2 border-negative bg-canvas px-4 py-2.5 text-xs font-bold text-negative">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="ml-3 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Messages or PayPal Sky-Blue Hero Band */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.length === 0 ? (
              <div className="space-y-5">
                {/* Signature PayPal Sky Band */}
                <section className="rounded-lg bg-sky p-8 text-ink sm:p-10">
                  <div className="mb-4 inline-flex items-center gap-2">
                    <span className="rounded-sm bg-badge-yellow px-2 py-1 text-[11px] font-bold uppercase text-navy">
                      New
                    </span>
                    <span className="text-xs font-bold text-ink">
                      Grounded Citations + Source Inspector
                    </span>
                  </div>
                  <h1 className="font-display text-4xl font-black leading-[1.05] tracking-normal text-ink sm:text-5xl">
                    Ask anything about your docs.
                  </h1>
                  <p className="mt-4 max-w-xl text-base font-medium leading-relaxed text-ink">
                    Upload PDFs, Word files, Markdown, or text notes on the left. Get streamed
                    answers with inline page citations and verifiable source passages.
                  </p>
                </section>

                {/* Sample Prompts as PayPal Solution Cards */}
                <div className="grid gap-3 sm:grid-cols-3">
                  {SAMPLE_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void handleSend(q)}
                      disabled={documents.length === 0}
                      className="flex flex-col justify-between rounded-lg border border-silver bg-canvas-soft p-4 text-left transition hover:border-2 hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="text-xs font-bold leading-relaxed text-ink">{q}</span>
                      <span className="mt-3 inline-flex items-center gap-1 text-xs font-black text-royal">
                        Ask now
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  onOpenCitation={handleOpenCitation}
                />
              ))
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer Band (Soft Cloud + Bordered Input + Black Capsule CTA) */}
        <div className="border-t border-silver bg-canvas-soft px-4 py-4 sm:px-8">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2.5 rounded-lg border border-border-gray bg-canvas p-2 pl-4 focus-within:ring-2 focus-within:ring-primary">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  documents.length === 0
                    ? "Upload a document first to start chatting..."
                    : "Ask a question about your uploaded documents..."
                }
                disabled={isStreaming}
                className="max-h-36 flex-1 resize-none bg-transparent py-2 text-sm font-medium text-ink placeholder:text-muted-gray focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!input.trim() || isStreaming || documents.length === 0}
                className="inline-flex h-10 items-center gap-1.5 rounded-pill bg-primary px-5 text-xs font-bold text-on-primary transition hover:opacity-85 disabled:bg-silver disabled:text-slate"
                aria-label="Send message"
              >
                <span>Ask</span>
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 text-center text-[11px] font-medium text-slate">
              Answers are strictly grounded in your uploaded files. Click any [1] pill to verify the source.
            </div>
          </div>
        </div>
      </main>

      {/* Right Source Inspector Drawer */}
      {drawerOpen && (
        <SourceDrawer
          citations={drawerCitations}
          activeIndex={drawerActiveIndex}
          metrics={drawerMetrics}
          onSelect={setDrawerActiveIndex}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
