import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, ArrowUp, Database, FileSearch, Menu } from "lucide-react";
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
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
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
    setMobileSidebarOpen(false);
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
    setMobileSidebarOpen(false);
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
    <div className="relative flex h-[100dvh] w-full overflow-hidden bg-canvas text-ink">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <div
        className={`fixed inset-y-0 left-0 z-40 h-full transition-transform duration-200 md:static md:translate-x-0 ${
          mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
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
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      </div>

      {/* Main Canvas */}
      <main className="flex min-w-0 flex-1 flex-col bg-canvas">
        {/* PayPal Nav Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-silver bg-canvas px-3.5 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-ink">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-silver bg-canvas text-ink md:hidden"
              aria-label="Open documents and chats menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <FileSearch className="hidden h-4 w-4 shrink-0 text-ink sm:block" />
            <span className="truncate">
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
          <div className="mx-auto mt-3 w-full max-w-3xl px-4 sm:px-0">
            <div className="flex items-center justify-between rounded-lg border-2 border-negative bg-canvas px-4 py-2.5 text-xs font-bold text-negative">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {errorBanner}
              </span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="ml-3 shrink-0 underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Messages or PayPal Sky-Blue Hero Band */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-8 sm:py-6">
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.length === 0 ? (
              <div className="space-y-4 sm:space-y-5">
                {/* Signature PayPal Sky Band */}
                <section className="rounded-lg bg-sky p-5 text-ink sm:p-10">
                  <div className="mb-3 inline-flex items-center gap-2 sm:mb-4">
                    <span className="rounded-sm bg-badge-yellow px-2 py-1 text-[11px] font-bold uppercase text-navy">
                      New
                    </span>
                    <span className="text-xs font-bold text-ink">
                      Grounded Citations + Source Inspector
                    </span>
                  </div>
                  <h1 className="font-display text-3xl font-black leading-[1.08] tracking-normal text-ink sm:text-5xl">
                    Ask anything about your docs.
                  </h1>
                  <p className="mt-3 max-w-xl text-sm font-medium leading-relaxed text-ink sm:mt-4 sm:text-base">
                    Upload PDFs, Word files, Markdown, or text notes in the sidebar. Get streamed
                    answers with inline page citations and verifiable source passages.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobileSidebarOpen(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-pill bg-primary px-4 py-2 text-xs font-bold text-on-primary md:hidden"
                  >
                    Upload Documents
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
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
        <div className="border-t border-silver bg-canvas-soft px-3 py-3 sm:px-8 sm:py-4">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-lg border border-border-gray bg-canvas p-1.5 pl-3 focus-within:ring-2 focus-within:ring-primary sm:gap-2.5 sm:p-2 sm:pl-4">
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
                className="max-h-36 flex-1 resize-none bg-transparent py-2 text-base font-medium text-ink placeholder:text-muted-gray focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!input.trim() || isStreaming || documents.length === 0}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-pill bg-primary px-4 text-xs font-bold text-on-primary transition hover:opacity-85 disabled:bg-silver disabled:text-slate sm:px-5"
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
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 md:static md:inset-auto md:z-auto md:bg-transparent">
          <SourceDrawer
            citations={drawerCitations}
            activeIndex={drawerActiveIndex}
            metrics={drawerMetrics}
            onSelect={setDrawerActiveIndex}
            onClose={() => setDrawerOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
