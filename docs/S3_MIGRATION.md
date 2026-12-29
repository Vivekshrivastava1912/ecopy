# Migrating from Cloudinary to AWS S3

The backend is already built around a pluggable storage adapter (`server/services/storage/`), so migrating to AWS S3 requires **no changes to the frontend, queue logic, or Desktop Print Agent API contract**.

## Step 1: Create a Private S3 Bucket
1. Open AWS S3 Console and create a bucket in a nearby region (e.g. `ap-south-1` Mumbai).
2. Keep **Block all public access = ON** (files are accessed strictly via short-lived presigned URLs).
3. Enable **Default Encryption** (`SSE-S3` / `AES256`).
4. Add a **Lifecycle Rule** under prefix `print-jobs/` to auto-expire objects after **1 day** as a privacy safety net (even if a browser tab closes before timeout purge).

## Step 2: Create an IAM Policy & User
Grant least-privilege permissions only on your bucket:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/print-jobs/*"
    }
  ]
}
```

## Step 3: Install AWS SDK Packages
```bash
cd server
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

## Step 4: Enable `s3Provider.js`
Open [server/services/storage/s3Provider.js](../server/services/storage/s3Provider.js) and uncomment the implementation blocks inside `upload`, `delete`, and `getDownloadUrl`.

## Step 5: Update Environment Variables
In `server/.env` and your Vercel project settings:
```env
STORAGE_PROVIDER=s3
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=<your-key>
AWS_SECRET_ACCESS_KEY=<your-secret>
AWS_S3_BUCKET=your-s3-bucket-name
AWS_S3_SIGNED_URL_TTL=300
```

## Step 6: Optional Upgrade for Large PDFs (>4.5MB on Vercel)
Vercel serverless functions cap request bodies at ~4.5MB. Once on S3, you can add a `POST /api/print/presign-upload` route that returns a short-lived S3 presigned **PUT** URL so the browser uploads up to 25MB directly to S3 after payment without routing bytes through Vercel.
