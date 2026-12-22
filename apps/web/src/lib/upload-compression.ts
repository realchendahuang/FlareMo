/**
 * Best-effort client-side transcode before upload
 * (docs/image-compression-design.md, docs/audio-compression-research.md).
 * Compression is decoration, never a contract: every failure path returns
 * the original file untouched, and a transcode that does not actually shrink
 * the payload is discarded. Audio additionally refuses to transcode when the
 * browser cannot play Ogg Opus back, or when the decoded PCM would exceed the
 * memory budget — an unplayable or tab-killing attachment is worse than a
 * large one.
 *
 * This module is the single hook-in for uploads; the two pipelines behind it
 * live in ./upload/{image-compression,audio-compression}, with the container
 * parsing in ./upload/audio-format and the engine probes in
 * ./upload/capabilities. Everything they export is re-exported here under the
 * same name, so importers keep seeing one module.
 */

import { compressAudio } from "./upload/audio-compression";
import { compressImage } from "./upload/image-compression";
import {
  getAudioCompressionEnabled,
  getImageCompressionEnabled,
} from "./upload-settings";

export { compressAudio } from "./upload/audio-compression";
export {
  MAX_COMPRESSION_INPUT_BYTES,
  MAX_UPLOAD_BYTES,
  shouldCompressAudio,
  shouldCompressImage,
  willCompressOnUpload,
} from "./upload/eligibility";
export {
  compressImage,
  createThumbnail,
  type ImageCompressionOptions,
  prepareAvatarFile,
} from "./upload/image-compression";

/**
 * The single hook-in for uploadAttachment: consults the settings switches
 * and returns the file to actually upload. Never throws; every branch
 * degrades to the input file.
 */
export async function prepareUploadFile(file: File): Promise<File> {
  let current = file;
  if (getImageCompressionEnabled()) {
    current = (await compressImage(current)) ?? current;
  }
  if (getAudioCompressionEnabled()) {
    current = (await compressAudio(current)) ?? current;
  }
  return current;
}
