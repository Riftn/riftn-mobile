/** Tells whoever keeps a copy of your own name or picture that a new one was just saved. */
const listeners = new Set<() => void>();

export function onProfileSaved(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const profileSaved = () => listeners.forEach((listener) => listener());
