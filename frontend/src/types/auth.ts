export type TokenResponse = { access_token: string; refresh_token: string; token_type: string };
export type UserMe = {
  id: string;
  company_id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  enabled_modules?: string[];
  subscription_plan?: string;
  subscription_status?: string;
  subscription_expiry_date?: string | null;
  user_limit?: number;
  storage_limit_mb?: number;
};
