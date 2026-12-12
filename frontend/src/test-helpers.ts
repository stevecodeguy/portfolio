// Finds one element, and fails the test with a clear message if it isn't there.
export function find(inside: ParentNode, selector: string): HTMLElement {
  const el = inside.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`nothing on the page matches ${selector}`);
  return el;
}

// What the pages pass to fetch, written simply so the pretend servers in the
// tests can read it.
export type FetchOptions = {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
};
