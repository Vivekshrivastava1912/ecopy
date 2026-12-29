import cloudinaryProvider from './cloudinaryProvider.js';
import s3Provider from './s3Provider.js';

const PROVIDERS = {
  cloudinary: cloudinaryProvider,
  s3: s3Provider
};

/**
 * Returns the active storage provider based on STORAGE_PROVIDER env var.
 * Defaults to 'cloudinary'. Set STORAGE_PROVIDER=s3 once migrated.
 */
export const getStorageProvider = (providerName) => {
  const active = (providerName || process.env.STORAGE_PROVIDER || 'cloudinary').toLowerCase().trim();
  const provider = PROVIDERS[active];
  if (!provider) {
    throw new Error(`Unsupported STORAGE_PROVIDER "${active}". Allowed: ${Object.keys(PROVIDERS).join(', ')}`);
  }
  return provider;
};

export const getActiveStorageProviderName = () => {
  return (process.env.STORAGE_PROVIDER || 'cloudinary').toLowerCase().trim();
};

export default getStorageProvider;
