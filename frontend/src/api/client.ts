import { ChatMessage, ChatMetrics, ChatSession, Citation, DocumentItem, HealthStatus } from "../types";

const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      // keep default error text
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(apiUrl("/api/health"));
  return handleJson<HealthStatus>(res);
}

export async function fetchDocuments(): Promise<DocumentItem[]> {
  const res = await fetch(apiUrl("/api/documents"));
  return handleJson<DocumentItem[]>(res);
}

export async function uploadDocument(file: File): Promise<DocumentItem> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(apiUrl("/api/documents/upload"), {
    method: "POST",
    body: form,
  });
  return handleJson<DocumentItem>(res);
}

export async function deleteDocument(docId: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/documents/${docId}`), { method: "DELETE" });
  if (!res.ok) {
    let detail = "Failed to delete document";
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
}

export async function fetchSessions(): Promise<ChatSession[]> {
  const res = await fetch(apiUrl("/api/sessions"));
  return handleJson<ChatSession[]>(res);
}

export async function fetchSessionMessages(sessionId: string): Promise<ChatMessage[]> {
  const res = await fetch(apiUrl(`/api/sessions/${sessionId}/messages`));
  return handleJson<ChatMessage[]>(res);
}

export async function deleteSession(sessionId: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/sessions/${sessionId}`), { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete session");
}

export interface StreamHandlers {
  onSources: (payload: { session_id: string; sources: Citation[] }) => void;
  onToken: (text: string) => void;
  onReset?: () => void;
  onDone: (payload: { session_id: string; message_id: string; metrics: ChatMetrics }) => void;
  onError: (message: string) => void;
}

export async function streamChatQuery(
  params: { query: string; session_id?: string | null; document_ids?: string[] | null },
  handlers: StreamHandlers
): Promise<void> {
  const res = await fetch(apiUrl("/api/chat/stream"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    let detail = `Chat request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("Streaming response is not supported by the browser.");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      if (!block.trim()) continue;
      let eventName = "message";
      const dataLines: string[] = [];

      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) continue;
      const parsed = JSON.parse(dataLines.join("\n"));

      if (eventName === "sources") {
        handlers.onSources(parsed);
      } else if (eventName === "token") {
        handlers.onToken(parsed.text ?? "");
      } else if (eventName === "reset") {
        handlers.onReset?.();
      } else if (eventName === "done") {
        handlers.onDone(parsed);
      } else if (eventName === "error") {
        handlers.onError(parsed.detail ?? "Streaming error");
      }
    }
  }
}
