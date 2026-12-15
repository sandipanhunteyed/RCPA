export type ProductPrice = {
  id: string;
  company_id: string;
  product_id: string;
  product_name: string | null;
  price_list_name: string | null;
  mrp: string | null;
  ptr: string | null;
  pts: string | null;
  distributor_price: string | null;
  retailer_price: string | null;
  tax_percent: string | null;
  effective_from: string;
  effective_to: string | null;
  is_default: boolean;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductPriceCreatePayload = {
  product_id: string;
  price_list_name?: string | null;
  mrp?: number | null;
  ptr?: number | null;
  pts?: number | null;
  distributor_price?: number | null;
  retailer_price?: number | null;
  tax_percent?: number | null;
  effective_from: string;
  is_active?: boolean;
};

export type ProductPriceUpdatePayload = {
  price_list_name?: string | null;
  mrp?: number | null;
  ptr?: number | null;
  pts?: number | null;
  distributor_price?: number | null;
  retailer_price?: number | null;
  tax_percent?: number | null;
  effective_from?: string;
  is_active?: boolean;
};
