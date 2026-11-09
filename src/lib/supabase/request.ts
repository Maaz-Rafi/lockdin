/** Auth and approval reads must be fresh and must fail closed on network outages. */
export const authFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, cache: 'no-store',
  signal: AbortSignal.any([...(init?.signal ? [init.signal] : []), AbortSignal.timeout(10000)]),
});
