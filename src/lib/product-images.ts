import { supabase } from "@/integrations/supabase/client";

const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export async function uploadProductImage(sellerId: string, file: File) {
  if (!ACCEPTED.has(file.type)) throw new Error("Use a JPEG, PNG, WebP or AVIF image");
  if (file.size > 5 * 1024 * 1024) throw new Error("Images must be 5MB or smaller");
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${sellerId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("product-images").upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) throw new Error("Image upload failed. Please try again.");
  const { data, error: signError } = await supabase.storage.from("product-images").createSignedUrl(path, 3600);
  if (signError) throw new Error("The image was uploaded but its preview could not be created");
  return { path, previewUrl: data.signedUrl };
}
