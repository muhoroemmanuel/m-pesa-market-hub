import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import type { Product, Seller } from "@/lib/store";
import { productMutationSchema, sellerDetailsSchema } from "@/lib/catalog-schema";

type DbClient = SupabaseClient<Database>;
type ProductRow = Database["public"]["Tables"]["products"]["Row"];
type SellerRow = Database["public"]["Tables"]["sellers"]["Row"];

export type Catalog = { sellers: Seller[]; products: Product[] };
export type SellerProduct = Product & { imagePath: string };
export type SellerWorkspace =
  | { status: "ready"; seller: Seller; products: SellerProduct[] }
  | { status: "pending"; seller: null; products: [] };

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

function mapSeller(row: SellerRow): Seller {
  return { id: row.id, name: row.name, location: row.location, approved: row.approved, verified: row.verified };
}

async function ownedSeller(supabase: DbClient, userId: string): Promise<SellerRow | null> {
  const { data: allowed, error: roleError } = await supabase.rpc("has_role", { _user_id: userId, _role: "seller" });
  if (roleError) throw new Error("Could not verify seller access");
  if (!allowed) return null;
  const { data, error } = await supabase.from("sellers").select("*").eq("owner_user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load the seller account");
  return data;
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
  return {
    sellers: sellers.map(mapSeller),
    products: await Promise.all(products.map((row) => mapProduct(supabase, row))),
  };
});

export const getSellerWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SellerWorkspace> => {
    const seller = await ownedSeller(context.supabase, context.userId);
    if (!seller) return { status: "pending", seller: null, products: [] };
    const { data, error } = await context.supabase
      .from("products").select("*").eq("seller_id", seller.id).order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your products");
    return {
      status: "ready",
      seller: mapSeller(seller),
      products: await Promise.all(data.map((row) => mapProduct(context.supabase, row))),
    };
  });

export const saveSellerProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(productMutationSchema)
  .handler(async ({ data, context }) => {
    const seller = await ownedSeller(context.supabase, context.userId);
    if (!seller) throw new Error("Seller access is required");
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
    const seller = await ownedSeller(context.supabase, context.userId);
    if (!seller) throw new Error("Seller access is required");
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
    const seller = await ownedSeller(context.supabase, context.userId);
    if (!seller) throw new Error("Seller access is required");
    const { error } = await context.supabase
      .from("sellers").update({ name: data.name, location: data.location }).eq("id", seller.id).eq("owner_user_id", context.userId);
    if (error) throw new Error("Business details could not be saved");
    return { ok: true as const };
  });
