/* Imagem da Mesa → arquivo temporário → `files:[{uri:'file://…'}]`.
 * Sem arquivo não há anexo: o aviso é explícito, o modelo não vê o anexo. */

import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {message} from '../i18n.mjs';

type ImageDeps = {tempDir: () => string; warn: (code: string, text: string) => void};

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MIME_EXTENSIONS = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
});

function writeTempImage(base64: string, extension: string, tempDir: string): string {
  try {
    const buffer = Buffer.from(base64, 'base64');
    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) return '';
    const file = path.join(tempDir, `${randomUUID()}.${extension}`);
    fs.writeFileSync(file, buffer);
    return file;
  } catch {
    return '';
  }
}

/**
 * Grava cada imagem num temporário e devolve os anexos `file://` do prompt.
 * @param images lista `{type:'image', mimeType, data: base64}` da Mesa
 * @example materializeImages([{mimeType: 'image/png', data}], {tempDir, warn}) // [{uri: 'file:///…png'}]
 */
export function materializeImages(images: unknown, {tempDir, warn}: ImageDeps): {uri: string}[] {
  const files: {uri: string}[] = [];
  const list: unknown[] = Array.isArray(images) ? images : [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const image = item as {data?: unknown; mimeType?: unknown};
    const data = typeof image.data === 'string' ? image.data : '';
    const extension = MIME_EXTENSIONS[image.mimeType as keyof typeof MIME_EXTENSIONS];
    if (!data || !extension) {
      warn('OPENCODE_IMAGE_UNSUPPORTED', message('opencode.image.unsupported', {mime: String(image.mimeType || '')}));
      continue;
    }
    const file = writeTempImage(data, extension, tempDir());
    if (!file) {
      warn('OPENCODE_IMAGE_FAILED', message('opencode.image.failed'));
      continue;
    }
    files.push({uri: pathToFileURL(file).href});
  }
  return files;
}
