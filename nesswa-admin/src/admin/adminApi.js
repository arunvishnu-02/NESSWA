import { PRODUCT_BUCKET, supabase } from '../supabase';

// Everything in /admin talks to Supabase directly, gated by the row-level security policies in
// supabase/nesswa-setup.sql. NESSWA has no server of its own.

// Product photos go straight from the browser to Supabase Storage — the bucket's policies only
// allow writes from an admin.
export async function uploadProductImage(file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(PRODUCT_BUCKET).upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error(error.message || 'Could not upload the image.');
  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(path);
  return { url: data.publicUrl, path };
}

// Photos that came with the website (paths like /assets/img/...) are not in Storage and have no
// `path`, so only uploaded ones are ever deleted.
export const deleteProductImage = (path) => (path ? supabase.storage.from(PRODUCT_BUCKET).remove([path]) : Promise.resolve());
