import {
  uploadToCloudinary,
  deleteFromCloudinary,
  extractPublicIdFromUrl,
  getCloudinaryPageUrl
} from '../../config/cloudinary.js';

/**
 * Cloudinary Storage Provider
 * Implements the standard StorageProvider interface so the backend
 * can switch to AWS S3 later without touching route logic.
 *
 * Interface:
 *  - name: string
 *  - upload(fileData, options) -> { success, provider, key, url, resourceType, format, bytes, totalPages, pagePreviews, mainPreviewUrl }
 *  - delete(keysOrUrls, meta) -> { success, purged, results }
 *  - getDownloadUrl(key, url) -> { url, expiresInSeconds }
 */
export const cloudinaryProvider = {
  name: 'cloudinary',

  async upload(fileData, options = {}) {
    const result = await uploadToCloudinary(fileData, {
      public_id: options.key,
      filterMode: options.filterMode,
      rotation: options.rotation,
      isBw: options.isBw,
      overwrite: true,
      invalidate: true
    });

    if (!result || !result.success) {
      return {
        success: false,
        provider: 'cloudinary',
        error: result?.error || 'Cloudinary upload failed'
      };
    }

    return {
      success: true,
      provider: 'cloudinary',
      key: result.publicId,
      url: result.url,
      resourceType: result.resourceType || 'image',
      format: result.format,
      bytes: result.bytes,
      totalPages: result.totalPages || 1,
      pagePreviews: result.pagePreviews || [result.url],
      mainPreviewUrl: result.mainPreviewUrl || result.url
    };
  },

  async delete(keysOrUrls, meta = {}) {
    return deleteFromCloudinary(keysOrUrls, meta.resourceType || 'image');
  },

  async getDownloadUrl(key, fallbackUrl = '') {
    // Cloudinary secure URLs are directly downloadable until purged.
    return {
      provider: 'cloudinary',
      url: fallbackUrl || (key ? getCloudinaryPageUrl(key, 1, 'png') : ''),
      expiresInSeconds: null
    };
  },

  extractKeyFromUrl: extractPublicIdFromUrl
};

export default cloudinaryProvider;
