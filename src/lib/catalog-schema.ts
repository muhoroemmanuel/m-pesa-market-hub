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
  pickupLat: z.number().min(-90).max(90).nullable().default(null),
  pickupLng: z.number().min(-180).max(180).nullable().default(null),
}).refine((value) => (value.pickupLat === null) === (value.pickupLng === null), "Add both pickup coordinates");

export const sellerApplicationSchema = z.object({
  businessType: z.enum(["business", "sole_trader"]),
  name: z.string().trim().min(2, "Enter your shop or business name").max(120),
  location: z.string().trim().min(2, "Add your shop location").max(200),
  phone: z.string().trim().regex(/^[0-9+ ]{7,20}$/, "Enter a valid business phone number"),
  registrationNumber: z.string().trim().min(3, "Enter your registration number, National ID, or KRA PIN").max(80)
    .regex(/^[a-zA-Z0-9 .\/-]+$/, "Use only letters, numbers, spaces, dots, slashes, or hyphens"),
  description: z.string().trim().min(20, "Describe your shop in at least 20 characters").max(2000),
  productsOffered: z.string().trim().min(3, "List the products you sell").max(500),
  pickupLat: z.number().min(-90).max(90).nullable().default(null),
  pickupLng: z.number().min(-180).max(180).nullable().default(null),
}).refine((value) => (value.pickupLat === null) === (value.pickupLng === null), "Add both pickup coordinates");

export const sellerReviewSchema = z.object({
  sellerId: z.string().trim().min(1).max(100),
  decision: z.enum(["approved", "rejected", "suspended"]),
  reason: z.string().trim().max(500, "Keep the reason under 500 characters").default(""),
}).superRefine((value, context) => {
  if (value.decision === "rejected" && value.reason.length < 3) {
    context.addIssue({ code: "custom", path: ["reason"], message: "Explain why the application is rejected" });
  }
});

export function canManageProducts(approved: boolean, hasSellerRole: boolean) {
  return approved && hasSellerRole;
}

export type SellerApplicationInput = z.infer<typeof sellerApplicationSchema>;
export type ProductMutationInput = z.infer<typeof productMutationSchema>;
