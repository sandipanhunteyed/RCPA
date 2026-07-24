import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters")
});

export const retailerVisitCreateSchema = z.object({
  visit_date: z.string().min(1, "Visit date is required"),
  territory_id: z.string().min(1, "Territory is required"),
  beat_id: z.string().optional(),
  retailer_id: z.string().min(1, "Retailer is required"),
  mr_user_id: z.string().optional(),
  visit_purpose: z.string().optional(),
  contact_person: z.string().optional(),
  remarks: z.string().optional(),
});
