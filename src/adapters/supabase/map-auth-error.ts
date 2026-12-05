/**
 * Map supabase-js auth failures to user-facing Errors.
 * Keep vendor error names out of UI copy where we can recognize them.
 */
export function mapAuthError(error: { name?: string; message: string }): Error {
  if (
    error.name === 'AuthRetryableFetchError' ||
    /hostname could not be found/i.test(error.message) ||
    /network request failed/i.test(error.message) ||
    /failed to fetch/i.test(error.message)
  ) {
    return new Error('Cannot reach the auth server. Check your network.');
  }
  if (/invalid login credentials/i.test(error.message)) {
    return new Error('That password does not match this account.');
  }
  return error instanceof Error ? error : new Error(error.message);
}

/** True when the failure is a transient/unreachable backend, not bad credentials. */
export function isUnreachableAuthError(error: { name?: string; message: string }): boolean {
  return (
    error.name === 'AuthRetryableFetchError' ||
    /hostname could not be found/i.test(error.message) ||
    /network request failed/i.test(error.message) ||
    /failed to fetch/i.test(error.message)
  );
}
