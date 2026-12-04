import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MediaAsset } from '../src/domain/types';
import { definitionAudioPlaybackUri } from '../src/modules/process/definition-audio-playback';
import {
  playDefinitionAudio,
  type DefinitionAudioPlayer,
  type DefinitionAudioStatus,
  type DefinitionAudioSurface,
} from '../src/modules/process/play-definition-audio';
import { definitionAudio } from '../src/modules/process/split-definition-media';

function asset(partial: Partial<MediaAsset> & Pick<MediaAsset, 'id' | 'processId'>): MediaAsset {
  return {
    ownerId: 'user_1',
    createdBy: 'user_1',
    updatedBy: 'user_1',
    stepId: null,
    kind: 'audio',
    storagePath: `file:///${partial.id}.m4a`,
    contentType: 'audio/mp4',
    byteSize: 10,
    caption: '',
    position: partial.id,
    isCover: false,
    deletedAt: null,
    createdAt: '2026-10-02T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    ...partial,
  };
}

describe('definitionAudioPlaybackUri', () => {
  it('returns storagePath for playable definition audio', () => {
    const audio = asset({
      id: 'a1',
      processId: 'p1',
      storagePath: 'file:///local/intro.m4a',
    });
    assert.equal(definitionAudioPlaybackUri(audio), 'file:///local/intro.m4a');
  });

  it('rejects images, soft-deleted rows, and blank paths', () => {
    assert.equal(
      definitionAudioPlaybackUri(
        asset({
          id: 'img',
          processId: 'p1',
          kind: 'image',
          storagePath: 'file:///x.jpg',
          contentType: 'image/jpeg',
        }),
      ),
      null,
    );
    assert.equal(
      definitionAudioPlaybackUri(
        asset({
          id: 'gone',
          processId: 'p1',
          deletedAt: '2026-10-02T01:00:00.000Z',
        }),
      ),
      null,
    );
    assert.equal(
      definitionAudioPlaybackUri(asset({ id: 'blank', processId: 'p1', storagePath: '   ' })),
      null,
    );
  });

  it('pairs with definitionAudio so run screen only gets playable rows', () => {
    const mixed = [
      asset({
        id: 'img',
        processId: 'p1',
        kind: 'image',
        storagePath: 'file:///x.jpg',
        contentType: 'image/jpeg',
      }),
      asset({ id: 'ok', processId: 'p1', storagePath: 'file:///ok.m4a', caption: 'Hear me' }),
      asset({
        id: 'dead',
        processId: 'p1',
        storagePath: 'file:///dead.m4a',
        deletedAt: '2026-10-02T01:00:00.000Z',
      }),
    ];
    const playable = definitionAudio(mixed)
      .map((row) => ({ id: row.id, uri: definitionAudioPlaybackUri(row) }))
      .filter((row) => row.uri !== null);
    assert.deepEqual(playable, [{ id: 'ok', uri: 'file:///ok.m4a' }]);
  });
});

function fakeAudioSurface(options?: {
  pauseError?: Error;
  releaseError?: Error;
}): {
  audio: DefinitionAudioSurface;
  modes: Array<{ allowsRecording: boolean; playsInSilentMode: boolean }>;
  player: DefinitionAudioPlayer & {
    pauseCalls: number;
    releaseCalls: number;
    playCalls: number;
    emit: (status: DefinitionAudioStatus) => void;
  };
} {
  const modes: Array<{ allowsRecording: boolean; playsInSilentMode: boolean }> = [];
  let listener: ((status: DefinitionAudioStatus) => void) | null = null;
  const player = {
    pauseCalls: 0,
    releaseCalls: 0,
    playCalls: 0,
    play() {
      this.playCalls += 1;
    },
    pause() {
      this.pauseCalls += 1;
      if (options?.pauseError) throw options.pauseError;
    },
    release() {
      this.releaseCalls += 1;
      if (options?.releaseError) throw options.releaseError;
    },
    addListener(_event: 'playbackStatusUpdate', next: (status: DefinitionAudioStatus) => void) {
      listener = next;
    },
    emit(status: DefinitionAudioStatus) {
      listener?.(status);
    },
  };

  return {
    modes,
    player,
    audio: {
      setAudioModeAsync: async (mode) => {
        modes.push(mode);
      },
      createAudioPlayer: () => player,
    },
  };
}

describe('playDefinitionAudio', () => {
  it('disables recording before creating and starting the player', async () => {
    const { audio, modes, player } = fakeAudioSurface();
    await playDefinitionAudio('file:///intro.m4a', { audio });
    assert.deepEqual(modes, [{ allowsRecording: false, playsInSilentMode: true }]);
    assert.equal(player.playCalls, 1);
  });

  it('makes stop idempotent so a second call is a no-op', async () => {
    const { audio, player } = fakeAudioSurface();
    const playback = await playDefinitionAudio('file:///intro.m4a', { audio });
    await playback.stop();
    await playback.stop();
    assert.equal(player.pauseCalls, 1);
    assert.equal(player.releaseCalls, 1);
  });

  it('auto-stops and fires onFinished once on didJustFinish', async () => {
    const { audio, player } = fakeAudioSurface();
    let finished = 0;
    await playDefinitionAudio('file:///intro.m4a', {
      audio,
      onFinished: () => {
        finished += 1;
      },
    });

    player.emit({ isLoaded: false, didJustFinish: true });
    player.emit({ isLoaded: true, didJustFinish: false });
    player.emit({ isLoaded: true, didJustFinish: true });
    await Promise.resolve();
    player.emit({ isLoaded: true, didJustFinish: true });
    await Promise.resolve();

    assert.equal(finished, 1);
    assert.equal(player.pauseCalls, 1);
    assert.equal(player.releaseCalls, 1);
  });

  it('swallows pause and release errors during stop', async () => {
    const { audio } = fakeAudioSurface({
      pauseError: new Error('already paused'),
      releaseError: new Error('already released'),
    });
    const playback = await playDefinitionAudio('file:///intro.m4a', { audio });
    await assert.doesNotReject(() => playback.stop());
  });
});
