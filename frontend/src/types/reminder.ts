export type ReminderStatus = "draft" | "scheduled" | "active" | "completed" | "cancelled" | "expired";
export type ReminderCategory =
  | "general"
  | "survey"
  | "doctor_visit"
  | "retailer_followup"
  | "hospital_visit"
  | "meeting"
  | "tour_plan"
  | "expense"
  | "sample_distribution"
  | "attendance"
  | "leave"
  | "training"
  | "product"
  | "compliance"
  | "custom";
export type ReminderPriority = "low" | "normal" | "high" | "urgent";
export type ReminderAssignmentType = "user" | "role" | "territory" | "all_company_users";

export type ReminderAssignment = {
  id?: string;
  reminder_id?: string;
  assignment_type: ReminderAssignmentType;
  user_id?: string | null;
  role_id?: string | null;
  territory_id?: string | null;
  created_at?: string;
};

export type ReminderAudienceSummary = {
  label: string;
  users: number;
  roles: number;
  territories: number;
  includes_all_company_users: boolean;
};

export type ReminderRecipientProgress = {
  total: number;
  delivered: number;
  acknowledged: number;
  completed: number;
  failed: number;
  pending: number;
  overdue: number;
};

export type ReminderRecipient = {
  id: string;
  reminder_id: string;
  user_id: string;
  user_name: string;
  user_email?: string | null;
  user_phone?: string | null;
  role_name?: string | null;
  territory_name?: string | null;
  delivery_status: string;
  delivered_at?: string | null;
  acknowledged_at?: string | null;
  completed_at?: string | null;
  last_notification_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type ReminderDeliveryLog = {
  id: string;
  reminder_id: string;
  recipient_user_id: string;
  recipient_name: string;
  recipient_email?: string | null;
  scheduled_for: string;
  notification_id?: string | null;
  status: string;
  attempts: number;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type ReminderAudit = {
  id: string;
  action: string;
  actor_id?: string | null;
  actor_name?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  created_at: string;
};

export type ReminderRecord = {
  id: string;
  company_id: string;
  created_by_user_id?: string | null;
  created_by_name?: string | null;
  title: string;
  description?: string | null;
  category: ReminderCategory;
  priority: ReminderPriority;
  start_at?: string | null;
  due_at: string;
  timezone: string;
  recurrence_rule?: string | null;
  recurrence_end_at?: string | null;
  status: ReminderStatus;
  requires_acknowledgement: boolean;
  action_url?: string | null;
  delivery_channels: string[];
  cancelled_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  audience_summary: ReminderAudienceSummary;
  recipient_progress: ReminderRecipientProgress;
  assignments: ReminderAssignment[];
  my_delivery_status?: string | null;
  my_acknowledged_at?: string | null;
  my_completed_at?: string | null;
};

export type ReminderSummary = {
  due_today: number;
  upcoming: number;
  overdue: number;
  completed: number;
  scheduled: number;
  cancelled: number;
};

export type ReminderPayload = {
  title: string;
  description?: string | null;
  category: ReminderCategory;
  priority: ReminderPriority;
  start_at?: string | null;
  due_at: string;
  timezone: string;
  recurrence_rule?: string | null;
  recurrence_end_at?: string | null;
  status: ReminderStatus;
  requires_acknowledgement: boolean;
  action_url?: string | null;
  delivery_channels: string[];
  assignments: ReminderAssignment[];
};
