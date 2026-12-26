/**
 * Opens the .eth name card (components/common/EnsCardHost) from anywhere.
 * Kept apart from the sheet so a line of text can open it without loading it.
 */
type Listener = (name: string) => void;
const listeners = new Set<Listener>();

export function openEnsCard(name: string): void {
  listeners.forEach((listener) => listener(name.toLowerCase()));
}

export function onEnsCardOpen(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
