export const santaDashTitle = 'Santa Dash';
export const santaDashUrl = 'https://riftn.com/arcade/santa-dash?native=1';

type SantaEvent =
  | { type: 'santa:ready' | 'santa:exit' }
  | { type: 'santa:score'; score: number };

export function readSantaEvent(url: string, data: string): SantaEvent | null {
  if (url !== santaDashUrl || data.length > 128) return null;
  try {
    const event = JSON.parse(data);
    if (event?.type === 'santa:ready' || event?.type === 'santa:exit') return { type: event.type };
    if (event?.type === 'santa:score' && Number.isInteger(event.score) && event.score > 0 && event.score <= 1_000_000) {
      return { type: event.type, score: event.score };
    }
  } catch { /* Another event from the WebView. */ }
  return null;
}
