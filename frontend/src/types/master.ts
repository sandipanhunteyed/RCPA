export type Page<T> = { items: T[]; total: number; page: number; size: number };

export type MasterRecord = {
  id: string;
  company_id?: string;
  name: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
};

export type Product = MasterRecord & { sku?: string; description?: string };
