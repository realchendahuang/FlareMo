import {
  getAudioCompressionEnabled,
  getImageCompressionEnabled,
} from "../upload-settings";
import { supportsWebpEncode } from "./capabilities";

export const MIN_COMPRESSIBLE_IMAGE_BYTES = 100 * 1024;

/**
 * The Worker's own attachment cap (apps/worker/src/attachment-http.ts
 * MAX_ATTACHMENT_BYTES). Duplicated rather than imported: this module is
 * client code and the Worker constant drags the whole server module in.
 */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/**
 * Largest input we will try to transcode. The cap is about memory, not
 * policy: past this the original is uploaded untouched and the server's own
 * cap produces the error.
 */
export const MAX_COMPRESSION_INPUT_BYTES = 64 * 1024 * 1024;

export const SKIP_IMAGE_TYPES = new Set([
  "image/gif", // canvas drops animation frames
  "image/svg+xml", // rasterizing destroys the vector
  "image/webp", // already the target format
  "image/avif", // already more efficient than WebP
]);

/** Uncompressed/lossless audio is worth transcoding; lossy sources are not. */
const LOSSLESS_AUDIO_TYPES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/flac",
  "audio/x-flac",
  "audio/aiff",
  "audio/x-aiff",
]);

const LOSSLESS_AUDIO_EXTENSIONS = /\.(wav|wave|aif|aiff|aifc|flac)$/;

export function shouldCompressImage(
  file: File,
  minBytes = MIN_COMPRESSIBLE_IMAGE_BYTES,
): boolean {
  const type = file.type.toLowerCase();
  if (!type.startsWith("image/")) return false;
  if (SKIP_IMAGE_TYPES.has(type)) return false;
  if (file.size < minBytes) return false;
  return true;
}

export function shouldCompressAudio(file: File): boolean {
  const type = file.type.toLowerCase();
  if (type === "") {
    // Some pickers hand over extension-only files.
    return LOSSLESS_AUDIO_EXTENSIONS.test(file.name.toLowerCase());
  }
  return LOSSLESS_AUDIO_TYPES.has(type);
}

/**
 * Whether an upload would actually be handed to a transcoder, judging by the
 * user's switches and the engine's capabilities. Kept free of heavy canvas/audio
 * compression code so memo validation stays lightweight on `/`.
 */
export function willCompressOnUpload(file: File): boolean {
  if (file.size > MAX_COMPRESSION_INPUT_BYTES) return false;
  if (getImageCompressionEnabled() && shouldCompressImage(file)) {
    return supportsWebpEncode();
  }
  return getAudioCompressionEnabled() && shouldCompressAudio(file);
}
