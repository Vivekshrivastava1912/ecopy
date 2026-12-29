/**
 * AWS S3 Storage Provider (Migration-Ready Stub)
 *
 * When ready to migrate from Cloudinary to AWS S3:
 * 1. Install dependencies in server/: npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
 * 2. Set env vars:
 *    STORAGE_PROVIDER=s3
 *    AWS_REGION=ap-south-1
 *    AWS_ACCESS_KEY_ID=...
 *    AWS_SECRET_ACCESS_KEY=...
 *    AWS_S3_BUCKET=ecopy-print-jobs
 *    AWS_S3_SIGNED_URL_TTL=300
 * 3. Uncomment the SDK implementation below (see docs/S3_MIGRATION.md).
 *
 * Implements the exact same interface as cloudinaryProvider.js.
 */

const ensureS3Config = () => {
  const missing = ['AWS_REGION', 'AWS_S3_BUCKET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].filter(
    (k) => !process.env[k]
  );
  if (missing.length > 0) {
    throw new Error(
      `S3 storage provider selected but missing env vars: ${missing.join(', ')}. See docs/S3_MIGRATION.md.`
    );
  }
};

export const s3Provider = {
  name: 's3',

  async upload(fileData, options = {}) {
    ensureS3Config();
    /*
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    const client = new S3Client({ region: process.env.AWS_REGION });
    const matches = /^data:([^;]+);base64,(.+)$/.exec(fileData);
    if (!matches) throw new Error('Invalid base64 data URI for S3 upload');
    const contentType = matches[1];
    const buffer = Buffer.from(matches[2], 'base64');
    const ext = contentType === 'application/pdf' ? 'pdf' : (contentType.split('/')[1] || 'jpg');
    const key = `print-jobs/${options.key || Date.now()}.${ext}`;

    await client.send(new PutObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      ServerSideEncryption: 'AES256'
    }));

    const { url } = await s3Provider.getDownloadUrl(key);
    return {
      success: true,
      provider: 's3',
      key,
      url,
      resourceType: contentType === 'application/pdf' ? 'raw' : 'image',
      format: ext,
      bytes: buffer.length,
      totalPages: options.totalPages || 1,
      pagePreviews: [url],
      mainPreviewUrl: url
    };
    */
    throw new Error(
      'AWS S3 provider stub is not enabled yet. Install @aws-sdk/client-s3 and uncomment server/services/storage/s3Provider.js (see docs/S3_MIGRATION.md).'
    );
  },

  async delete(keysOrUrls = []) {
    ensureS3Config();
    /*
    const { S3Client, DeleteObjectsCommand } = await import('@aws-sdk/client-s3');
    const client = new S3Client({ region: process.env.AWS_REGION });
    const list = (Array.isArray(keysOrUrls) ? keysOrUrls : [keysOrUrls]).filter(Boolean);
    if (list.length === 0) return { success: true, purged: true, results: [] };
    const result = await client.send(new DeleteObjectsCommand({
      Bucket: process.env.AWS_S3_BUCKET,
      Delete: { Objects: list.map((Key) => ({ Key })) }
    }));
    return { success: true, purged: true, results: result.Deleted || [] };
    */
    throw new Error('AWS S3 delete stub is not enabled yet. See docs/S3_MIGRATION.md.');
  },

  async getDownloadUrl(key) {
    ensureS3Config();
    /*
    const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
    const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
    const client = new S3Client({ region: process.env.AWS_REGION });
    const ttl = Number(process.env.AWS_S3_SIGNED_URL_TTL || 300);
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key }),
      { expiresIn: ttl }
    );
    return { provider: 's3', url, expiresInSeconds: ttl };
    */
    throw new Error('AWS S3 signed URL stub is not enabled yet. See docs/S3_MIGRATION.md.');
  }
};

export default s3Provider;
