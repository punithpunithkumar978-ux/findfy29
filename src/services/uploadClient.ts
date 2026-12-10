import { apiRequest, fileToBase64 } from './apiClient.ts';

export const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file: File): void {
  if (!ALLOWED_IMAGE_MIMES.includes(file.type as (typeof ALLOWED_IMAGE_MIMES)[number])) {
    throw new Error(`Unsupported file type "${file.type}". Upload JPEG, PNG, or WebP.`);
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 5 MB limit.`);
  }
}

export async function uploadImageFile(
  file: File,
  options?: { visibility?: 'public' | 'private' }
): Promise<{ url: string; fileName: string }> {
  validateImageFile(file);
  const dataBase64 = await fileToBase64(file);
  return apiRequest<{ url: string; fileName: string }>('/uploads', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      visibility: options?.visibility ?? 'public',
      dataBase64,
    }),
  });
}

export async function uploadImageFiles(
  files: FileList | File[],
  options?: { maxFiles?: number; visibility?: 'public' | 'private' }
): Promise<Array<{ url: string; fileName: string }>> {
  const limit = options?.maxFiles ?? 5;
  const selected = Array.from(files).slice(0, Math.max(0, limit));
  const results: Array<{ url: string; fileName: string }> = [];
  for (const file of selected) {
    results.push(await uploadImageFile(file, { visibility: options?.visibility }));
  }
  return results;
}
