export type Page<T> = { items: T[]; total: number; page: number; size: number };

export type MasterRecord = {
  id: string;
  company_id?: string;
  name: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  sku?: string;
  code?: string;
  doctor_code?: string;
  phone?: string;
  alternate_phone?: string;
  email?: string;
  registration_number?: string;
  clinic?: string;
  address?: string;
  territory_id?: string;
  degree_id?: string;
  speciality_id?: string;
  hospital_id?: string;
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
