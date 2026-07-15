export type AuditLogListItem = {
  id: string;
  company_id?: string | null;
  actor_user_id?: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  module: string;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  entity_label?: string | null;
  description?: string | null;
  status: "success" | "failed" | "denied" | string;
  ip_address?: string | null;
  request_id?: string | null;
  occurred_at: string;
};

export type AuditLogDetail = AuditLogListItem & {
  route?: string | null;
  http_method?: string | null;
  user_agent?: string | null;
  session_id?: string | null;
  changed_fields?: Record<string, unknown> | unknown[] | null;
  before_data?: Record<string, unknown> | unknown[] | null;
  after_data?: Record<string, unknown> | unknown[] | null;
  metadata?: Record<string, unknown> | unknown[] | null;
  error_message?: string | null;
  created_at: string;
};

export type AuditLogPage = {
  items: AuditLogListItem[];
  page: number;
  size: number;
  total: number;
  pages: number;
};

export type AuditLogSummary = {
  today: number;
  failed_today: number;
  security_events_today: number;
  active_users_today: number;
  exports_today: number;
  imports_today: number;
};
