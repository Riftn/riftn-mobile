import { tokenExamples } from '../../libs/aiPlanOffers';

describe('what Tokens buy in Creator Studio', () => {
  it('uses the shared example prices and never rounds up', () => {
    expect(tokenExamples(5_000)).toEqual({ videos: 3, videoModel: 'Veo 3.1 Fast', images: '25', imageModel: 'Nano Banana Pro' });
    expect(tokenExamples(100_000)).toMatchObject({ videos: 62, images: '500' });
    expect(tokenExamples(100)).toMatchObject({ videos: 0, images: '0' });
  });
});
