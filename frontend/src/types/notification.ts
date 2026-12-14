export type NotificationSeverity = "info" | "success" | "warning" | "error";

export type NotificationItem = {
  id: string;
  company_id: string;
  recipient_user_id: string;
  type: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  entity_type?: string;
  entity_id?: string;
  action_url?: string;
  is_read: boolean;
  read_at?: string;
  created_at: string;
  updated_at: string;
};

export type NotificationUnreadCount = { count: number };

export type NotificationPreferences = {
  id: string;
  company_id: string;
  user_id: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  survey_submitted: boolean;
  survey_approved: boolean;
  survey_rejected: boolean;
  reminders: boolean;
  user_security: boolean;
  imports: boolean;
  created_at: string;
  updated_at: string;
};
