import {
  IMAGE_MODELS, VIDEO_MODELS, indicativeDhb, videoBaseCostUsd, videoCostUsd, withMarkup,
} from '../../config/ai-models.constants';

describe('AI prices keep a 25% margin', () => {
  it('adds it to every model shown in the paywall', () => {
    for (const model of [...Object.values(IMAGE_MODELS), ...Object.values(VIDEO_MODELS)]) {
      expect(1 - model.baseCostUsd / withMarkup(model.baseCostUsd)).toBeCloseTo(0.25);
    }
  });

  it('prices Veo by the clip it renders', () => {
    const veo = VIDEO_MODELS['veo-3.1'];
    expect(videoBaseCostUsd(veo, 5)).toBeCloseTo(1.6);
    expect(videoCostUsd(veo, 8)).toBeCloseTo(4.267, 2);
  });

  it('rounds up to whole Tokens without adding one for floating point noise', () => {
    expect(indicativeDhb(0.15)).toBe(200);
    expect(indicativeDhb(0.067)).toBe(90);
  });
});
