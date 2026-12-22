import { getCaptureStatus } from "@/api";
import { transcribeCapturedAudio } from "@/lib/audio-capture/batch";
import { CaptureController } from "@/lib/audio-capture/controller";
import { createCaptureAudioSink } from "@/lib/audio-capture/encoder";
import { openMicrophone } from "@/lib/audio-capture/microphone";

/**
 * Lazy-loaded factory for the composer's voice capture controller. Kept in its
 * own dynamic entry so the audio pipeline (Worklet, Opus/WAV encoder, WS
 * transport) and its Zod message schemas stay completely off the `/` first
 * paint until the user actually clicks the microphone button.
 */
export function createComposerCaptureController(): CaptureController {
  return new CaptureController({
    microphone: openMicrophone,
    status: getCaptureStatus,
    socket: () =>
      new WebSocket(
        `${location.origin.replace(/^http/, "ws")}/api/app/capture/ws`,
      ),
    batch: {
      createSink: () => createCaptureAudioSink(),
      transcribe: (audio, input) =>
        transcribeCapturedAudio(audio, {
          language: input.language,
          startedAtMs: input.startedAtMs,
          onProgress: input.onProgress,
          signal: input.signal,
        }),
    },
  });
}
