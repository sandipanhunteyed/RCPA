export type Page<T> = { items: T[]; total: number; page: number; size: number };

export type MasterRecord = {
  id: string;
  company_id?: string;
  name: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  pincode?: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  region?: string;
  zone?: string;
  territory?: string;
  beat?: string;
  [key: string]: unknown;
};

export type Product = MasterRecord & { sku?: string; description?: string };
