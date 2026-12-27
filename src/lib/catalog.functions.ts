import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import type { Product, Seller } from "@/lib/store";
import {
  canManageProducts,
  productMutationSchema,
  sellerApplicationSchema,
  sellerDetailsSchema,
  sellerReviewSchema,
} from "@/lib/catalog-schema";

type DbClient = SupabaseClient<Database>;
type ProductRow = Database["public"]["Tables"]["products"]["Row"];
type SellerRow = Database["public"]["Tables"]["sellers"]["Row"];

export type Catalog = { sellers: SellerDetails[]; products: Product[] };
export type SellerProduct = Product & { imagePath: string };
export type SellerDetails = Seller & { pickupLat: number | null; pickupLng: number | null };
export type SellerApplicationStatus = "pending" | "approved" | "rejected" | "suspended";
export type SellerApplication = Seller & {
  description: string;
  productsOffered: string;
  registrationNumber: string;
  businessType: "business" | "sole_trader";
  phone: string;
  status: SellerApplicationStatus;
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
};
export type SellerWorkspace =
  | { status: "ready"; seller: SellerDetails; products: SellerProduct[] }
  | { status: "not_applied"; seller: null; products: [] }
  | { status: "pending" | "rejected" | "suspended"; seller: SellerApplication; products: [] };

function publicClient(url: string, key: string): DbClient {
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

async function imageUrl(supabase: DbClient, path: string): Promise<string> {
  if (path.startsWith("https://")) return path;
  const { data, error } = await supabase.storage.from("product-images").createSignedUrl(path, 3600);
  return error ? "" : data.signedUrl;
}

async function mapProduct(supabase: DbClient, row: ProductRow): Promise<SellerProduct> {
  return {
    id: row.id,
    sellerId: row.seller_id,
    name: row.name,
    price: row.price,
    stock: row.stock,
    category: row.category,
    image: await imageUrl(supabase, row.image),
    imagePath: row.image,
    rating: Number(row.rating),
    reviews: row.reviews,
    description: row.description,
  };
}

function mapSeller(row: SellerRow): SellerDetails {
  return { id: row.id, name: row.name, location: row.location, approved: row.approved, verified: row.verified, pickupLat: row.pickup_lat, pickupLng: row.pickup_lng };
}

function mapApplication(row: SellerRow): SellerApplication {
  const status: SellerApplicationStatus = ["pending", "approved", "rejected", "suspended"].includes(row.status)
    ? row.status as SellerApplicationStatus
    : "pending";
  return {
    ...mapSeller(row),
    description: row.description,
    productsOffered: row.products_offered,
    registrationNumber: row.registration_number,
    businessType: row.seller_type === "sole_trader" ? "sole_trader" : "business",
    phone: row.phone,
    status,
    rejectionReason: row.rejection_reason,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
  };
}

async function sellerForOwner(supabase: DbClient, userId: string): Promise<SellerRow | null> {
  const { data, error } = await supabase.from("sellers").select("*").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load the seller application");
  return data;
}

async function hasSellerRole(supabase: DbClient, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "seller" });
  if (error) throw new Error("Could not verify seller access");
  return data;
}

async function approvedOwnedSeller(supabase: DbClient, userId: string): Promise<SellerRow> {
  const [seller, allowed] = await Promise.all([sellerForOwner(supabase, userId), hasSellerRole(supabase, userId)]);
  if (!seller || !canManageProducts(seller.approved && seller.status === "approved", allowed)) {
    throw new Error("Your seller application must be approved before managing products");
  }
  return seller;
}

async function requireAdmin(supabase: DbClient, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error("Could not verify administrator access");
  if (!data) throw new Error("Administrator access required");
}

export const getPublicCatalog = createServerFn({ method: "GET" }).handler(async (): Promise<Catalog> => {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const url = process.env["SUPABASE_URL"];
  if (!key || !url) throw new Error("Catalog is not configured");
  const supabase = publicClient(url, key);
  const { data: sellers, error: sellerError } = await supabase
    .from("sellers").select("*").eq("approved", true).order("name");
  if (sellerError) throw new Error("Could not load sellers");
  const { data: products, error: productError } = await supabase
    .from("products").select("*").order("created_at", { ascending: true });
  if (productError) throw new Error("Could not load products");
  const { supabaseAdmin: signer } = await import("@/integrations/supabase/client.server");
  return {
    sellers: sellers.map(mapSeller),
    // Images are private; sign only listed products' images with the server key after RLS filtered the rows.
    products: await Promise.all(products.map(async (row) => mapProduct(signer, row))),
  };
});

export const getSellerWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SellerWorkspace> => {
    const seller = await sellerForOwner(context.supabase, context.userId);
    if (!seller) return { status: "not_applied", seller: null, products: [] };
    const allowed = await hasSellerRole(context.supabase, context.userId);
    if (!canManageProducts(seller.approved && seller.status === "approved", allowed)) {
      const application = mapApplication(seller);
      const status = application.status === "approved" ? "pending" : application.status;
      return { status, seller: { ...application, status }, products: [] };
    }
    const { data, error } = await context.supabase
      .from("products").select("*").eq("seller_id", seller.id).order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your products");
    return {
      status: "ready",
      seller: mapSeller(seller),
      products: await Promise.all(data.map((row) => mapProduct(context.supabase, row))),
    };
  });

export const submitSellerApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(sellerApplicationSchema)
  .handler(async ({ data, context }) => {
    const { data: sellerId, error } = await context.supabase.rpc("submit_seller_application", {
      p_name: data.name,
      p_location: data.location,
      p_description: data.description,
      p_products_offered: data.productsOffered,
      p_registration_number: data.registrationNumber,
      p_phone: data.phone,
      p_business_type: data.businessType,
    });
    if (error || !sellerId) throw new Error("Your application could not be submitted. Please review your details and try again.");
    // The RPC has no pickup params (and RLS only allows updating name/location),
    // so save the pin server-side with the admin client for the seller we just
    // created/updated for this authenticated user. Validated by the Zod schema.
    if (data.pickupLat != null && data.pickupLng != null) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("sellers").update({ pickup_lat: data.pickupLat, pickup_lng: data.pickupLng }).eq("id", sellerId).eq("owner_user_id", context.userId);
    }
    return { id: sellerId };
  });

export const getAdminSellerApplications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SellerApplication[]> => {
    await requireAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase.from("sellers").select("*")
      .not("owner_user_id", "is", null).order("submitted_at", { ascending: false });
    if (error) throw new Error("Could not load seller applications");
    return data.map(mapApplication);
  });

export const reviewSellerApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(sellerReviewSchema)
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.rpc("review_seller_application", {
      p_seller_id: data.sellerId,
      p_decision: data.decision,
      p_reason: data.reason,
    });
    if (error) throw new Error("The application review could not be saved");
    return { ok: true as const };
  });

export const saveSellerProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(productMutationSchema)
  .handler(async ({ data, context }) => {
    const seller = await approvedOwnedSeller(context.supabase, context.userId);
    const values = {
      seller_id: seller.id,
      name: data.name,
      price: data.price,
      stock: data.stock,
      category: data.category,
      image: data.image,
      description: data.description,
    };
    const query = data.id
      ? context.supabase.from("products").update(values).eq("id", data.id).eq("seller_id", seller.id)
      : context.supabase.from("products").insert(values);
    const { data: saved, error } = await query.select("id").single();
    if (error || !saved) throw new Error("The product could not be saved");
    return { id: saved.id };
  });

export const deleteSellerProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: input.id.trim() }))
  .handler(async ({ data, context }) => {
    const seller = await approvedOwnedSeller(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("products").delete().eq("id", data.id).eq("seller_id", seller.id).select("id").maybeSingle();
    if (error) throw new Error("The product could not be deleted");
    if (!deleted) throw new Error("Product not found or access denied");
    return { id: deleted.id };
  });

export const updateSellerDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(sellerDetailsSchema)
  .handler(async ({ data, context }) => {
    const seller = await approvedOwnedSeller(context.supabase, context.userId);
    const { error } = await context.supabase
      .from("sellers").update({ name: data.name, location: data.location, pickup_lat: data.pickupLat, pickup_lng: data.pickupLng }).eq("id", seller.id).eq("owner_user_id", context.userId);
    if (error) throw new Error("Business details could not be saved");
    return { ok: true as const };
  });
