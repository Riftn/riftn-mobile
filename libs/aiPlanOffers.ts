import catalog from '../config/ai-plan-offers.json';

/** What an amount of Tokens makes in Creator Studio, at today's prices. Same as web src/lib/ai-plan-offers.ts. */
export function tokenExamples(tokens: number): Record<'videos' | 'videoModel' | 'images' | 'imageModel', string | number> {
  const { veoFast, nanoBananaPro } = catalog.examplePricesDhb;
  return {
    videos: Math.floor(tokens / veoFast),
    videoModel: 'Veo 3.1 Fast',
    images: Math.floor(tokens / nanoBananaPro).toLocaleString('en-US'),
    imageModel: 'Nano Banana Pro',
  };
}
