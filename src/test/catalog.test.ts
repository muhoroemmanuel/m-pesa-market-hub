import { describe, expect, it } from "vitest";
import { productInputSchema, productMutationSchema, sellerDetailsSchema } from "@/lib/catalog-schema";

const validProduct = {
  name: "Test coffee",
  price: 950,
  stock: 12,
  category: "Groceries" as const,
  image: "https://images.unsplash.com/photo-1559056199-641a0ac8b55e",
  description: "Kenyan coffee",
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
});

describe("seller business rules", () => {
  it("requires a business name and location", () => {
    expect(sellerDetailsSchema.safeParse({ name: "A", location: "" }).success).toBe(false);
    expect(sellerDetailsSchema.safeParse({ name: "Mama Njeri Fresh", location: "Kiambu" }).success).toBe(true);
  });
});
