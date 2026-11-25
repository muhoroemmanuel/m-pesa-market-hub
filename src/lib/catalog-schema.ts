import { z } from "zod";

export const PRODUCT_CATEGORIES = ["Electronics", "Fashion", "Home", "Groceries", "Beauty", "Crafts"] as const;

const imageSchema = z.string().trim().min(1, "Add a product image").max(2048).refine(
  (value) => value.startsWith("https://") || /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._/-]+$/.test(value),
  "Use an HTTPS image or an uploaded product image",
);

export const productInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  price: z.number().int("Price must be a whole number").positive("Price must be greater than zero").max(10_000_000),
  stock: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").max(1_000_000),
  category: z.enum(PRODUCT_CATEGORIES),
  image: imageSchema,
  description: z.string().trim().max(2000, "Description is too long"),
});

export const productMutationSchema = productInputSchema.extend({
  id: z.string().trim().min(1).max(100).optional(),
});

export const sellerDetailsSchema = z.object({
  name: z.string().trim().min(2, "Business name must be at least 2 characters").max(120),
  location: z.string().trim().min(2, "Add a business location").max(200),
});

export type ProductMutationInput = z.infer<typeof productMutationSchema>;
