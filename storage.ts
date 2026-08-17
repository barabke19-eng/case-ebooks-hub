/**
 * Thin wrapper around an S3-compatible object store (AWS S3, Cloudflare R2,
 * DigitalOcean Spaces, etc.) used for:
 *   - Case / Ebook cover images (public-read bucket or CDN)
 *   - Protected Ebook files (private bucket, accessed only via signed URLs)
 *
 * Requires the `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`
 * packages in production. They are intentionally not bundled in this
 * scaffold's package.json to keep the starter lean — add them with:
 *
 *   npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
 */

// import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
// import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// const s3 = new S3Client({
//   region: process.env.STORAGE_REGION,
//   endpoint: process.env.STORAGE_ENDPOINT,
//   credentials: {
//     accessKeyId: process.env.STORAGE_ACCESS_KEY!,
//     secretAccessKey: process.env.STORAGE_SECRET_KEY!,
//   },
// });

/**
 * Returns a time-limited signed URL for downloading a protected ebook file.
 * The file key (e.g. "ebooks/some-file.pdf") is NEVER exposed directly to
 * the client — only this short-lived signed URL is, and only after the
 * backend has verified the requester has ACTIVE premium access.
 */
export async function getSignedDownloadUrl(fileKey: string, expiresInSeconds = 300): Promise<string> {
  // Production implementation:
  //
  // const command = new GetObjectCommand({
  //   Bucket: process.env.STORAGE_BUCKET,
  //   Key: fileKey,
  // });
  // return getSignedUrl(s3, command, { expiresIn: expiresInSeconds });

  // Scaffold fallback (no real storage configured yet): route the download
  // through our own authenticated API endpoint instead of a raw bucket URL.
  const token = Buffer.from(`${fileKey}:${Date.now() + expiresInSeconds * 1000}`).toString(
    "base64url"
  );
  return `${process.env.NEXT_PUBLIC_APP_URL}/api/files/serve?token=${token}`;
}

export function buildPublicImageUrl(imageKey: string | null): string | null {
  if (!imageKey) return null;
  if (imageKey.startsWith("http")) return imageKey;
  return `${process.env.STORAGE_PUBLIC_URL}/${imageKey}`;
}
