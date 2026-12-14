// Streaming music player backed by AudioFileSourceNode (incremental decode),
// ported from Yaniv's musicPlayer. Unlike decodeAudioData it never holds the
// whole song in memory: it reads small chunks from the file while playing.
//
// It follows the app-level volume from soundShim, so it goes silent while the
// app is in the background (useAppLevelAudioMute), the same as Yaniv.

import {Image, Platform} from 'react-native';
import {
  addGlobalVolumeListener,
  getAudioContext,
  getGlobalVolume,
} from '~/utils/soundShim';

// Minimal surface of the native file source node we need.
// IAudioFileSourceNode is not publicly exported from react-native-audio-api.
interface FileSourceNode {
  start(when: number): void;
  pause(): void;
  connect(destination: unknown): void;
  disconnect(destination?: unknown): void;
  volume: number;
  loop: boolean;
}

export type MusicSource = number | string;

// atob exists at runtime in Hermes but isn't in the RN tsconfig's `lib` (no DOM).
declare const atob: (data: string) => string;

// Mirrors react-native-audio-api/src/utils/index.ts (not publicly exported).
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

async function resolveSource(
  source: MusicSource,
): Promise<string | ArrayBuffer> {
  const uri =
    typeof source === 'number' ? Image.resolveAssetSource(source).uri : source;

  if (uri.startsWith('http')) {
    return fetch(uri).then(r => r.arrayBuffer());
  }

  // Android release: assets live inside the APK and are not accessible via a
  // plain file path. The library's NativeAudioAPIModule reads them as base64
  // compressed bytes (not decoded PCM), which createFileSource then streams.
  if (Platform.OS === 'android' && !__DEV__ && !uri.startsWith('file://')) {
    const {NativeAudioAPIModule} =
      require('react-native-audio-api/lib/module/specs') as {
        NativeAudioAPIModule: {
          readAndroidReleaseAssetBytesAsBase64: (
            path: string,
          ) => Promise<string>;
        };
      };
    const b64: string =
      await NativeAudioAPIModule.readAndroidReleaseAssetBytesAsBase64(uri);
    return base64ToArrayBuffer(b64);
  }

  return uri.startsWith('file://') ? uri.replace('file://', '') : uri;
}

export class MusicPlayer {
  private readonly node: FileSourceNode;
  private volumeUnsubscribe: (() => void) | null = null;
  private readonly volume: number;
  private connected = false;
  private released = false;

  private constructor(node: FileSourceNode, volume: number) {
    this.node = node;
    this.volume = volume;
    // Stay in sync with app-level mute (backgrounding).
    this.volumeUnsubscribe = addGlobalVolumeListener(gv => {
      if (!this.released) {
        this.node.volume = this.volume * gv;
      }
    });
  }

  static async create(
    source: MusicSource,
    options: {volume: number; loop: boolean},
  ): Promise<MusicPlayer | null> {
    const ctx = getAudioContext();
    const resolved = await resolveSource(source);

    // createFileSource lives on the underlying native context, not the JS wrapper.
    const nativeCtx = (ctx as any).context as {
      createFileSource: (opts: {
        source: string | ArrayBuffer;
        loop: boolean;
        volume: number;
      }) => FileSourceNode | null;
    };

    const node = nativeCtx.createFileSource({
      source: resolved,
      loop: options.loop,
      volume: options.volume * getGlobalVolume(),
    });
    if (!node) {
      return null;
    }

    return new MusicPlayer(node, options.volume);
  }

  // Starts playback, or continues from where pause() left off.
  play(): void {
    if (this.released) {
      return;
    }
    const ctx = getAudioContext();

    // If the context is suspended (e.g. no sound has played yet this launch),
    // resume it so playback starts.
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this.connected) {
      this.connected = true;
      // Apply the current global volume before connecting (handles a launch
      // that starts muted).
      this.node.volume = this.volume * getGlobalVolume();
      // Connect to the native destination node (mirrors AudioFileSourceNode.ts wrapper).
      const dest = (ctx.destination as any).node;
      this.node.connect(dest);
    }

    this.node.start(ctx.currentTime);
  }

  pause(): void {
    if (this.released) {
      return;
    }
    this.node.pause();
  }

  release(): void {
    if (this.released) {
      return;
    }
    this.released = true;

    this.volumeUnsubscribe?.();
    this.volumeUnsubscribe = null;

    // Do NOT call stop() — calling it on an already-ended node crashes natively.
    // Disconnecting from the graph is enough to stop audio output.
    try {
      this.node.disconnect(undefined);
    } catch {}
  }
}
