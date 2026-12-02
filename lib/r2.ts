// R2 helpers for admin routes. Server-only.

/**
 * Deletes an R2 object without throwing. Call it AFTER the KV list has been
 * updated: if this fails, an unused file stays in R2, which is harmless, instead
 * of the site showing an item whose file is gone.
 */
export async function deleteFileBestEffort(bucket: R2Bucket, key: string): Promise<void> {
  try {
    await bucket.delete(key);
  } catch (err) {
    console.error(`R2 delete failed for "${key}"; the file is now unused`, err);
  }
}
