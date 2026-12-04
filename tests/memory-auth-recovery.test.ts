import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAuthAdapter } from '../src/adapters/memory/auth';
import type { AuthEvent, AuthSession } from '../src/ports/auth';

describe('Memory AuthPort password recovery', () => {
  it('adopts a recovery session from a type=recovery callback URL', async () => {
    const auth = createMemoryAuthAdapter();
    const events: { session: AuthSession | null; event: AuthEvent }[] = [];
    auth.onAuthStateChange((session, event) => {
      events.push({ session, event });
    });
    events.length = 0;

    const result = await auth.consumeAuthCallback(
      'http://127.0.0.1:8081/reset-password?type=recovery',
    );

    assert.equal(result.recovery, true);
    assert.equal(result.error, null);
    assert.ok(result.session);
    assert.equal(result.session.user.email, 'recovery@example.com');
    assert.deepEqual(await auth.getSession(), result.session);
    assert.equal(events.at(-1)?.event, 'password-recovery');
  });

  it('adopts recovery from a hash fragment as well', async () => {
    const auth = createMemoryAuthAdapter();

    const result = await auth.consumeAuthCallback(
      'http://127.0.0.1:8081/reset-password#type=recovery&access_token=x',
    );

    assert.equal(result.recovery, true);
    assert.ok(result.session);
  });

  it('leaves a non-recovery callback alone', async () => {
    const auth = createMemoryAuthAdapter();

    const result = await auth.consumeAuthCallback('http://127.0.0.1:8081/sign-in');

    assert.deepEqual(result, { session: null, recovery: false, error: null });
    assert.equal(await auth.getSession(), null);
  });
});
