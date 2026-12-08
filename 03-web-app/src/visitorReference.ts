export function visitorReference(): string {
  if (typeof sessionStorage === 'undefined') return 'visitor-server-render';
  try {
    let id = sessionStorage.getItem('nli-visitor');
    if (!id) {
      id = `visitor-${crypto.randomUUID()}`;
      sessionStorage.setItem('nli-visitor', id);
    }
    return id;
  } catch {
    return `visitor-${crypto.randomUUID()}`;
  }
}
