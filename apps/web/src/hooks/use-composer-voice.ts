import {
  type RefObject,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import type {
  CaptureController,
  CaptureSnapshot,
} from "@/lib/audio-capture/controller";
import { joinFinalSentences } from "@/lib/audio-capture/plain-text";
import type { MemoCaptureInput } from "@/lib/local-memo-capture";

const IDLE_SNAPSHOT: CaptureSnapshot = {
  state: "idle",
  sentences: [],
  sentenceVersion: 0,
  partial: "",
  startedAt: null,
  stoppedAt: null,
  microphoneActive: false,
  error: null,
  gap: false,
  transcribing: null,
};

export type ComposerCaptureControllerHandle = Pick<
  CaptureController,
  "start" | "stop" | "reset" | "dispose" | "subscribe" | "getSnapshot"
>;

class LazyCaptureController implements ComposerCaptureControllerHandle {
  private inner: CaptureController | null = null;
  private loading: Promise<CaptureController> | null = null;
  private innerUnsub: (() => void) | null = null;
  private snapshot: CaptureSnapshot = IDLE_SNAPSHOT;
  private disposed = false;
  private startNonce = 0;
  private readonly listeners = new Set<() => void>();

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private setSnapshot(next: CaptureSnapshot) {
    this.snapshot = next;
    this.emit();
  }

  private async ensureController(): Promise<CaptureController | null> {
    if (this.disposed) return null;
    if (this.inner) return this.inner;
    if (!this.loading) {
      this.loading = import("@/lib/audio-capture/composer-controller")
        .then(({ createComposerCaptureController }) => {
          const controller = createComposerCaptureController();
          if (this.disposed) {
            controller.dispose();
            return controller;
          }
          this.inner = controller;
          this.innerUnsub = controller.subscribe(() => {
            this.setSnapshot(controller.getSnapshot());
          });
          return controller;
        })
        .catch((error) => {
          this.loading = null;
          throw error;
        });
    }
    const controller = await this.loading;
    return this.disposed ? null : controller;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  start = async () => {
    if (this.disposed) return;
    const nonce = ++this.startNonce;
    if (this.inner) {
      await this.inner.start();
      return;
    }
    this.setSnapshot({
      ...IDLE_SNAPSHOT,
      state: "requesting_permission",
    });
    try {
      const controller = await this.ensureController();
      if (!controller || this.disposed || this.startNonce !== nonce) return;
      await controller.start();
    } catch {
      if (!this.disposed && this.startNonce === nonce) {
        this.setSnapshot({
          ...IDLE_SNAPSHOT,
          state: "error",
          error: "unavailable",
        });
      }
    }
  };

  stop = async (error?: CaptureSnapshot["error"]) => {
    this.startNonce += 1;
    if (this.inner) {
      await this.inner.stop(error ?? undefined);
      return;
    }
    this.setSnapshot(IDLE_SNAPSHOT);
  };

  reset = () => {
    this.startNonce += 1;
    if (this.inner) {
      this.inner.reset();
      return;
    }
    this.setSnapshot(IDLE_SNAPSHOT);
  };

  dispose = () => {
    this.disposed = true;
    this.startNonce += 1;
    this.innerUnsub?.();
    this.innerUnsub = null;
    this.inner?.dispose();
    this.inner = null;
    this.listeners.clear();
  };
}

type UseComposerVoiceOptions = {
  /** Live draft; the finished session appends to its content. */
  draftRef: RefObject<MemoCaptureInput>;
  /** Latest draft writer, read through a ref by the merge effect above. */
  updateContentRef: RefObject<(content: string) => void>;
};

export type UseComposerVoiceResult = {
  capture: CaptureSnapshot;
  captureController: ComposerCaptureControllerHandle;
  /** A session owns the composer: recording, transcribing, or lingering review. */
  voiceActive: boolean;
  /** Wall clock for the recording length, refreshed only while recording. */
  now: number;
};

/**
 * Quick voice capture: one streaming/batch ASR session per composer, wired the
 * same way as the capture page. The controller persists with the composer
 * (workspace filters keep it mounted) so a draft survives a visit to the
 * archive or trash, and a finished session flows straight into the draft.
 */
export function useComposerVoice({
  draftRef,
  updateContentRef,
}: UseComposerVoiceOptions): UseComposerVoiceResult {
  const { t } = useI18n();
  const [captureController] = useState(() => new LazyCaptureController());
  const capture = useSyncExternalStore(
    captureController.subscribe,
    captureController.getSnapshot,
  );
  const voiceActive = capture.state !== "idle" && capture.state !== "error";
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!voiceActive) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [voiceActive]);
  useEffect(() => () => captureController.dispose(), [captureController]);

  // A finished session flows straight into the draft: review state carries
  // the final sentences, everything else collapses back to idle. The draft
  // writer goes through a ref so the effect never re-runs on every keystroke.
  useEffect(() => {
    if (capture.state === "error") {
      if (capture.error) toast.error(t(`capture.${capture.error}`));
      captureController.reset();
      return;
    }
    if (capture.state !== "review") return;
    const text = joinFinalSentences(capture.sentences);
    if (text) {
      const base = draftRef.current.content;
      const separator = base && !base.endsWith("\n") ? " " : "";
      const next = `${base}${separator}${text}`;
      updateContentRef.current(next);
    }
    captureController.reset();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- draftRef/updateContentRef are useRef handles owned by the composer and passed in for exactly this reason — re-running on draft keystrokes would clobber the composed text.
  }, [capture.state, capture.sentences, capture.error, captureController, t]);

  return { capture, captureController, voiceActive, now };
}
