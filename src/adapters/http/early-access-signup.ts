import type {
  EarlyAccessSignupInput,
  EarlyAccessSignupPort,
  EarlyAccessSignupRecord,
} from '@/src/ports/early-access-signup';

export type HttpEarlyAccessOptions = {
  submitUrl: string;
  fetchImpl?: typeof fetch;
};

/**
 * Browser/client adapter: POSTs to the in-repo early-access API (or any
 * compatible endpoint). `list` is not available over the public endpoint.
 */
export function createHttpEarlyAccessSignupAdapter(
  options: HttpEarlyAccessOptions,
): EarlyAccessSignupPort {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async submit(input: EarlyAccessSignupInput): Promise<EarlyAccessSignupRecord> {
      const response = await fetchImpl(options.submitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(input),
      });

      if (!response.ok) {
        let message = `Signup failed (${response.status}).`;
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload.error) message = payload.error;
        } catch {
          // keep status message
        }
        throw new Error(message);
      }

      return (await response.json()) as EarlyAccessSignupRecord;
    },

    async list(): Promise<EarlyAccessSignupRecord[]> {
      throw new Error('Listing early-access signups is not available from the client adapter.');
    },
  };
}
