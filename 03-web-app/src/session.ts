// Firebase supplies fresh ID tokens on demand. Tokens never enter URLs or application storage.
let tokenProvider: (() => Promise<string>) | undefined;
export function setTokenProvider(provider?: () => Promise<string>) {
  tokenProvider = provider;
}
let demoVisitor: string | undefined;
export function setDemoVisitor(id: string) {
  demoVisitor = id;
}
export async function requestHeaders(initial?: HeadersInit) {
  const headers = new Headers(initial);
  if (tokenProvider) {
    headers.delete('x-staff-id');
    headers.set('Authorization', 'Bearer ' + (await tokenProvider()));
  } else if (demoVisitor) headers.set('x-demo-user', demoVisitor);
  return headers;
}
