export type AttendanceStatus = "present" | "absent" | "half_day" | "on_leave";

export type AttendanceRecord = {
  id: string;
  company_id: string;
  user_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  punch_in_at: string | null;
  punch_in_latitude: string | number | null;
  punch_in_longitude: string | number | null;
  punch_in_device_imei?: string | null;
  punch_out_at: string | null;
  punch_out_latitude: string | number | null;
  punch_out_longitude: string | number | null;
  punch_out_device_imei?: string | null;
  total_hours: string | number | null;
  is_late: boolean;
  lock_overridden?: boolean;
  remarks: string | null;
  marked_by_user_id: string | null;
  user_name: string | null;
  marked_by_name: string | null;
  created_at: string;
  updated_at: string;
};

export type AttendanceSummary = {
  date: string;
  present: number;
  half_day: number;
  on_leave: number;
  absent: number;
  late: number;
  scoped_employees: number;
};

export type AttendancePunchPayload = {
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  location_source: string;
  permission_state: string;
  heading?: number | null;
  speed?: number | null;
  altitude?: number | null;
};

export type AttendanceMarkPayload = {
  user_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  remarks?: string | null;
};
