import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getServerConfig } from '../config/env.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict cap

const MIME_TO_EXT: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface SavedUploadResult {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  fileName: string;
  visibility: 'public' | 'private';
}

function decodeStrictBase64(cleaned: string): Buffer {
  const compact = cleaned.replace(/\s+/g, '');
  if (!compact || compact.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new Error('Invalid base64 payload.');
  }
  return Buffer.from(compact, 'base64');
}

export function saveValidatedImageUpload(params: {
  fileName: string;
  mimeType: string;
  dataBase64: string;
  visibility?: 'public' | 'private';
}): SavedUploadResult {
  const allowedExts = MIME_TO_EXT[params.mimeType];
  if (!allowedExts) {
    throw new Error('Unsupported MIME type. Allowed: image/jpeg, image/png, image/webp.');
  }

  const ext = path.extname(params.fileName).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw new Error(`File extension "${ext}" does not match MIME type ${params.mimeType}.`);
  }

  const cleanedBase64 = params.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const buffer = decodeStrictBase64(cleanedBase64);

  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(`Image size must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes (5 MB).`);
  }

  if (!verifyMagicBytes(buffer, params.mimeType)) {
    throw new Error('Image binary header does not match declared MIME type.');
  }

  const visibility: 'public' | 'private' = params.visibility === 'private' ? 'private' : 'public';
  const prefix = visibility === 'private' ? 'PRV' : 'IMG';
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const id = `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  const safeFileName = `${id}${ext}`;

  const { uploadDir } = getServerConfig();
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const resolvedPath = path.resolve(uploadDir, safeFileName);
  if (!resolvedPath.startsWith(uploadDir + path.sep)) {
    throw new Error('Invalid upload destination path.');
  }

  fs.writeFileSync(resolvedPath, buffer);

  return {
    id,
    url: `/api/uploads/${safeFileName}`,
    mimeType: params.mimeType,
    sizeBytes: buffer.length,
    sha256,
    fileName: safeFileName,
    visibility,
  };
}

export function resolveSafeUploadedFile(
  fileName: string
): { path: string; mimeType: string; isPrivate: boolean } | null {
  if (!/^(IMG|PRV)-[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/.test(fileName)) {
    return null;
  }
  const { uploadDir } = getServerConfig();
  const resolved = path.resolve(uploadDir, fileName);
  if (!resolved.startsWith(uploadDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const ext = path.extname(fileName).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { path: resolved, mimeType, isPrivate: fileName.startsWith('PRV-') };
}

export function readImageAsBase64ForAnalysis(imageUrl: string): { mimeType: string; base64: string; sha256: string } | null {
  if (!imageUrl) return null;

  // 1. Uploaded image stored in data/uploads
  if (imageUrl.startsWith('/api/uploads/')) {
    const fileName = imageUrl.replace('/api/uploads/', '');
    const found = resolveSafeUploadedFile(fileName);
    if (!found) return null;
    const buf = fs.readFileSync(found.path);
    return {
      mimeType: found.mimeType,
      base64: buf.toString('base64'),
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    };
  }

  // 2. Static assets under src/assets/images/
  if (imageUrl.startsWith('/src/assets/images/')) {
    const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const relName = path.basename(imageUrl);
    if (!/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(relName)) return null;
    const resolved = path.resolve(assetsDir, relName);
    if (!resolved.startsWith(assetsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const buf = fs.readFileSync(resolved);
    return {
      mimeType: relName.endsWith('.png') ? 'image/png' : 'image/jpeg',
      base64: buf.toString('base64'),
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    };
  }

  return null;
}

const MAX_ROOM_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB strict cap

const ROOM_MIME_TO_EXT: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'audio/webm': ['.webm'],
  'audio/ogg': ['.ogg'],
};

function verifyRoomAttachmentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType.startsWith('image/')) {
    return verifyMagicBytes(buffer, mimeType);
  }
  if (mimeType === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'audio/webm') {
    // EBML header: 1A 45 DF A3
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }
  if (mimeType === 'audio/ogg') {
    return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
  }
  return false;
}

export function saveValidatedRoomAttachment(params: {
  roomId: string;
  attachmentId: string;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}): SavedUploadResult {
  const allowedExts = ROOM_MIME_TO_EXT[params.mimeType];
  if (!allowedExts) {
    throw new Error('Unsupported attachment type. Allowed: JPEG, PNG, WebP, PDF, WebM/OGG audio.');
  }
  const ext = path.extname(params.fileName).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw new Error(`File extension "${ext}" does not match MIME type ${params.mimeType}.`);
  }

  const cleanedBase64 = params.dataBase64.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '');
  const buffer = decodeStrictBase64(cleanedBase64);

  if (buffer.length === 0 || buffer.length > MAX_ROOM_ATTACHMENT_BYTES) {
    throw new Error(`Attachment size must be between 1 byte and ${MAX_ROOM_ATTACHMENT_BYTES} bytes (8 MB).`);
  }

  if (!verifyRoomAttachmentMagicBytes(buffer, params.mimeType)) {
    throw new Error('Attachment binary header does not match declared MIME type.');
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeFileName = `${params.attachmentId}${ext}`;
  const { uploadDir } = getServerConfig();
  const roomDir = path.resolve(uploadDir, 'rooms');
  if (!fs.existsSync(roomDir)) {
    fs.mkdirSync(roomDir, { recursive: true });
  }

  const resolvedPath = path.resolve(roomDir, safeFileName);
  if (!resolvedPath.startsWith(roomDir + path.sep)) {
    throw new Error('Invalid attachment destination path.');
  }

  fs.writeFileSync(resolvedPath, buffer);

  return {
    id: params.attachmentId,
    url: `/api/recovery-rooms/${encodeURIComponent(params.roomId)}/attachments/${encodeURIComponent(params.attachmentId)}/file`,
    mimeType: params.mimeType,
    sizeBytes: buffer.length,
    sha256,
    fileName: safeFileName,
    visibility: 'private',
  };
}

export function resolveSafeRoomAttachmentFile(
  attachmentId: string,
  mimeType: string
): { path: string; mimeType: string } | null {
  if (!/^RATT-[a-zA-Z0-9-]+$/.test(attachmentId)) {
    return null;
  }
  const exts = ROOM_MIME_TO_EXT[mimeType];
  if (!exts) return null;

  const { uploadDir } = getServerConfig();
  const roomDir = path.resolve(uploadDir, 'rooms');
  for (const ext of exts) {
    const candidate = path.resolve(roomDir, `${attachmentId}${ext}`);
    if (candidate.startsWith(roomDir + path.sep) && fs.existsSync(candidate)) {
      return { path: candidate, mimeType };
    }
  }
  return null;
}

export function readRoomAttachmentAsBase64(
  attachmentId: string,
  mimeType: string
): { mimeType: string; base64: string } | null {
  const found = resolveSafeRoomAttachmentFile(attachmentId, mimeType);
  if (!found) return null;
  const buf = fs.readFileSync(found.path);
  return {
    mimeType: found.mimeType,
    base64: buf.toString('base64'),
  };
}

