export {};
declare global {
  interface Window {
    lenis?: { scrollTo: (target: unknown, options?: Record<string, unknown>) => void };
  }
}
