export interface DocumentItem {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  page_count: number;
  chunk_count: number;
  status: string;
  error_message?: string | null;
  created_at: string;
}

export interface Citation {
  index: number;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number;
  score: number;
  snippet: string;
  content: string;
}

export interface ChatMetrics {
  retrieval_ms?: number;
  llm_ms?: number;
  total_ms?: number;
  chunks_used?: number;
  top_score?: number;
  guardrail_triggered?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations_json?: Citation[] | null;
  metrics_json?: ChatMetrics | null;
  created_at?: string;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
}

export interface HealthStatus {
  status: string;
  database: string;
  pgvector: boolean;
  chat_model: string;
  embed_model: string;
}
