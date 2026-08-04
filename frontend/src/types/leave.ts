export type LeaveRequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export type LeaveType = {
  id: string;
  company_id: string;
  name: string;
  code: string | null;
  annual_quota_days: number;
  is_paid: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Holiday = {
  id: string;
  company_id: string;
  name: string;
  holiday_date: string;
  is_optional: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type LeaveRequest = {
  id: string;
  company_id: string;
  user_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  status: LeaveRequestStatus;
  reviewer_user_id: string | null;
  review_remarks: string | null;
  reviewed_at: string | null;
  user_name: string | null;
  leave_type_name: string | null;
  reviewer_name: string | null;
  created_at: string;
  updated_at: string;
};

export type LeaveRequestCreatePayload = {
  leave_type_id: string;
  start_date: string;
  end_date: string;
  reason?: string | null;
};

export type LeaveBalanceItem = {
  leave_type_id: string;
  leave_type_name: string;
  annual_quota_days: number;
  used_days: number;
  remaining_days: number;
};

export type LeaveBalance = {
  year: number;
  balances: LeaveBalanceItem[];
};
