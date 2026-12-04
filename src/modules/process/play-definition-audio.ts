export type DefinitionAudioPlayback = {
  stop: () => Promise<void>;
};

export type DefinitionAudioStatus = {
  isLoaded: boolean;
  didJustFinish: boolean;
};

/** Minimal player surface used by the controller (expo-audio AudioPlayer). */
export type DefinitionAudioPlayer = {
  play: () => void;
  pause: () => void;
  release: () => void;
  addListener: (
    event: 'playbackStatusUpdate',
    listener: (status: DefinitionAudioStatus) => void,
  ) => void;
};

/** Injectable expo-audio seam so tests can fake playback without loading natives. */
export type DefinitionAudioSurface = {
  setAudioModeAsync: (mode: {
    allowsRecording: boolean;
    playsInSilentMode: boolean;
  }) => Promise<void>;
  createAudioPlayer: (source: { uri: string }) => DefinitionAudioPlayer;
};

async function defaultAudio(): Promise<DefinitionAudioSurface> {
  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  return {
    setAudioModeAsync,
    createAudioPlayer: (source) => createAudioPlayer(source) as DefinitionAudioPlayer,
  };
}

/** Thin expo-audio wrapper for run-screen definition audio. */
export async function playDefinitionAudio(
  uri: string,
  options?: { onFinished?: () => void; audio?: DefinitionAudioSurface },
): Promise<DefinitionAudioPlayback> {
  const audio = options?.audio ?? (await defaultAudio());
  await audio.setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: true,
  });
  const player = audio.createAudioPlayer({ uri });
  let stopped = false;

  async function stop() {
    if (stopped) return;
    stopped = true;
    try {
      player.pause();
    } catch {
      // Already stopped / released.
    }
    try {
      player.release();
    } catch {
      // Best-effort cleanup.
    }
  }

  player.addListener('playbackStatusUpdate', (status) => {
    if (!status.isLoaded || !status.didJustFinish || stopped) return;
    void stop().then(() => options?.onFinished?.());
  });

  player.play();

  return { stop };
}
