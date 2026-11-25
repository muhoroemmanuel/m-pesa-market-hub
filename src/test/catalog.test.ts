import { describe, expect, it } from "vitest";
import { canManageProducts, productInputSchema, productMutationSchema, sellerApplicationSchema, sellerDetailsSchema, sellerReviewSchema } from "@/lib/catalog-schema";

const validProduct = {
  name: "Test coffee",
  price: 950,
  stock: 12,
  category: "Groceries" as const,
  image: "https://images.unsplash.com/photo-1559056199-641a0ac8b55e",
  description: "Kenyan coffee",
};

const validApplication = {
  businessType: "business" as const,
  name: "Thika Fresh Market",
  location: "Thika, Kenyatta Highway",
  phone: "254712345678",
  registrationNumber: "CPR/2026/123456",
  description: "We source fresh produce directly from trusted local farmers.",
  productsOffered: "Fresh vegetables, fruit, and dry cereals",
};

describe("seller product rules", () => {
  it("requires a price greater than zero", () => {
    expect(productInputSchema.safeParse({ ...validProduct, price: 0 }).success).toBe(false);
    expect(productInputSchema.safeParse(validProduct).success).toBe(true);
  });

  it("does not allow negative stock", () => {
    expect(productInputSchema.safeParse({ ...validProduct, stock: -1 }).success).toBe(false);
  });

  it("accepts uploaded image paths but rejects unsafe image sources", () => {
    expect(productInputSchema.safeParse({ ...validProduct, image: "seller-1/product.jpg" }).success).toBe(true);
    expect(productInputSchema.safeParse({ ...validProduct, image: "javascript:alert(1)" }).success).toBe(false);
  });

  it("does not accept a seller id from the product form", () => {
    const parsed = productMutationSchema.safeParse({ ...validProduct, seller_id: "another-seller" });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("seller_id");
  });

  it("locks product management until both approval and seller role are present", () => {
    expect(canManageProducts(false, false)).toBe(false);
    expect(canManageProducts(true, false)).toBe(false);
    expect(canManageProducts(false, true)).toBe(false);
    expect(canManageProducts(true, true)).toBe(true);
  });
});

describe("seller business rules", () => {
  it("requires a business name and location", () => {
    expect(sellerDetailsSchema.safeParse({ name: "A", location: "" }).success).toBe(false);
    expect(sellerDetailsSchema.safeParse({ name: "Mama Njeri Fresh", location: "Kiambu" }).success).toBe(true);
  });
});

describe("seller application rules", () => {
  it("requires a registration number for a registered business", () => {
    expect(sellerApplicationSchema.safeParse({ ...validApplication, registrationNumber: "" }).success).toBe(false);
    expect(sellerApplicationSchema.safeParse(validApplication).success).toBe(true);
  });

  it("allows a sole trader to use a National ID", () => {
    expect(sellerApplicationSchema.safeParse({ ...validApplication, businessType: "sole_trader", registrationNumber: "12345678" }).success).toBe(true);
  });

  it("allows a sole trader to use a KRA PIN", () => {
    expect(sellerApplicationSchema.safeParse({ ...validApplication, businessType: "sole_trader", registrationNumber: "A001234567Z" }).success).toBe(true);
  });

  it("requires rejection feedback but not approval feedback", () => {
    expect(sellerReviewSchema.safeParse({ sellerId: "seller-1", decision: "rejected", reason: "" }).success).toBe(false);
    expect(sellerReviewSchema.safeParse({ sellerId: "seller-1", decision: "approved", reason: "" }).success).toBe(true);
  });
});
