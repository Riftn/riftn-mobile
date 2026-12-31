import { VIDEO_MODELS } from '../../config/ai-models.constants';
import { CREATOR_VIDEO_RULES } from '../../config/creator-video-rules';
import { PAUSED_VIDEO_MODELS } from '../../config/creator-fal-catalog';
import { CREATOR_DEFAULTS, creatorDurations, creatorInputIssue, creatorVideoOptions, creatorVideoQuoteHints, normalizeCreatorSettings, prepareCreatorPrompt, creatorSettingsForEditorDraft } from '../../libs/creatorStudio';
import { getTemplate } from '../../libs/creatorTemplates';

describe('native Creator jobs', () => {
  it('opens a setup saved with a switched-off model on one that still runs', () => {
    expect(normalizeCreatorSettings({ ...CREATOR_DEFAULTS['3d'], model: 'tripo-2.5' }).model).toBe('tripo-3.1');
    for (const model of ['luma-ray2', 'luma-ray2-flash']) expect(VIDEO_MODELS).toHaveProperty([normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model }).model]);
    for (const model of ['hidream-i1-dev', 'sd-3.5-medium', 'lumina-2', 'qwen-image-max']) expect(normalizeCreatorSettings({ ...CREATOR_DEFAULTS.image, model }).model).toBe(CREATOR_DEFAULTS.image.model);
  });
  it('hides a model that is down at its maker, and opens a setup saved with it on the default', () => {
    for (const model of PAUSED_VIDEO_MODELS) {
      expect(VIDEO_MODELS).not.toHaveProperty([model]);
      expect(CREATOR_VIDEO_RULES).not.toHaveProperty([model]);
      expect(normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model }).model).toBe(CREATOR_DEFAULTS.video.model);
    }
  });
  it('submits zero seeds and end frames, and clears incompatible options on model switches', () => {
    const endFrame = { uri: 'https://example.com/end.jpg', label: 'Finish', kind: 'image' as const };
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model: 'seedance-2.5', seed: '0', endFrame });
    expect(creatorVideoOptions(settings)).toMatchObject({ seed: 0, endFrameUrl: endFrame.uri });
    expect(creatorVideoOptions({ ...CREATOR_DEFAULTS.video, model: 'kling-2.6-pro', negativePrompt: 'blur' }).negativePrompt).toBe('blur');
    expect(creatorInputIssue(settings, false)).toBe('creator.endFrameNeedsStart');
    expect(creatorInputIssue(settings, true)).toBeNull();
    const switched = normalizeCreatorSettings({ ...settings, model: 'minimax-video' });
    expect(switched.seed).toBeUndefined();
    expect(switched.negativePrompt).toBeUndefined();
    expect(switched.endFrame).toBeUndefined();
    for (const seed of ['-1', '1.2', '12abc', '2147483648']) {
      expect(creatorInputIssue({ ...settings, seed }, true)).toBe('creator.invalidSeed');
    }
  });
  it('clears cached seed and negative prompt values for verified Seedance 2.0 routes', () => {
    for (const model of ['seedance-2.0', 'seedance-2.0-fast']) {
      const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model, seed: '0', negativePrompt: 'blur' });
      expect(creatorVideoOptions(settings).seed).toBeUndefined();
      expect(creatorVideoOptions(settings).negativePrompt).toBeUndefined();
      expect(VIDEO_MODELS[model].supportsEndFrame).toBe(true);
    }
  });
  it('normalizes batches and applies direction once without modifying the stored brief', () => {
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.image, imageBatch: 99, cinemaDirection: { era: '1980s' } });
    expect(settings.imageBatch).toBe(4);
    const brief = 'A person carrying a red umbrella';
    const resolved = prepareCreatorPrompt(brief, undefined, settings);
    expect(resolved).toContain('Era: 1980s.');
    expect(prepareCreatorPrompt(resolved, undefined, settings)).toBe(resolved);
    expect(brief).toBe('A person carrying a red umbrella');
    expect(normalizeCreatorSettings({ ...settings, mode: 'audio', model: CREATOR_DEFAULTS.audio.model }).imageBatch).toBe(1);
  });
  it('opens editor voice drafts with speech rather than the default music model', () => {
    const prepared = creatorSettingsForEditorDraft({ kind: 'voice', prompt: 'Hello. Keep this last sentence.' });
    expect(prepared).toMatchObject({ settings: { mode: 'audio', model: 'dia-tts' }, draft: { prompt: 'Hello. Keep this last sentence.' } });
    expect(creatorSettingsForEditorDraft({ kind: 'video', prompt: 'Sky', aspect: '9:16' })?.settings).toMatchObject({ mode: 'video', aspect: '9:16' });
    expect(creatorSettingsForEditorDraft({ kind: 'music', prompt: 'ambient' })).toBeNull();
  });
  it('preserves a reference clip duration and forwards every named image', () => {
    const referenceAssets = [{ uri: 'character.png', label: 'Character', kind: 'image' as const }, { uri: 'outfit.png', label: 'Outfit', kind: 'image' as const }, { uri: 'clip.mp4', label: 'Clip', kind: 'video' as const, seconds: 8.25 }];
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model: 'kling-o3-edit', referenceAssets });
    expect(settings.durationSeconds).toBe(9);
    expect(creatorVideoOptions(settings)).toMatchObject({ duration: '9s', referenceImageUrls: ['character.png', 'outfit.png'], videoUrls: ['clip.mp4'] });
    expect(creatorInputIssue(settings, true)).toBeNull();
    expect(creatorInputIssue({ ...settings, model: 'kling-3-motion' }, true)).toBe('creator.referenceTooMany');
    expect(creatorInputIssue({ ...settings, referenceAssets: [] }, true)).toBe('creator.referenceNeedsClip');
    expect(creatorInputIssue({ ...settings, model: 'flux-3-video' }, true)).toBe('creator.referenceVideoModel');
  });

  it('validates multiple references before preparing an image payment', () => {
    const referenceAssets = ['character.png', 'setting.png'].map(uri => ({ uri, label: uri, kind: 'image' as const }));
    expect(creatorInputIssue({ ...CREATOR_DEFAULTS.image, referenceAssets }, true)).toBe('creator.referenceMultiModel');
    expect(creatorInputIssue({ ...CREATOR_DEFAULTS.image, model: 'flux-3-image', referenceAssets }, true)).toBeNull();
    expect(getTemplate('reference-character-swap')?.model).toBe('kling-o3-edit');
  });
  it('prices and submits the same chosen clip length and framing', () => {
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, durationSeconds: 10, aspect: '9:16' });
    expect(settings.durationSeconds).toBe(10);
    expect(creatorVideoOptions(settings)).toEqual({ duration: '10s', aspectRatio: '9:16', resolution: '720p' });
    const fixed = normalizeCreatorSettings({ ...settings, model: 'minimax-video', durationSeconds: 10 });
    expect(fixed.durationSeconds).toBe(6);
    expect(creatorVideoOptions(fixed).duration).toBe('6s');
  });

  it('has provider limits for every selectable video model', () => {
    for (const model of Object.keys(VIDEO_MODELS)) {
      expect(CREATOR_VIDEO_RULES[model]).toBeDefined();
      expect(creatorDurations(model).every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    }
  });
  it('quotes the exact hosted or inline media forwarded by video options', () => {
    const settings = { ...CREATOR_DEFAULTS.video, model: 'seedance-2.0',
      endFrame: { uri: 'https://media/end.jpg', label: 'End', kind: 'image' as const },
      referenceAssets: [{ uri: 'https://media/clip.mp4', label: 'Clip', kind: 'video' as const }] };
    expect(creatorVideoQuoteHints(settings, 'https://media/start.jpg')).toMatchObject({ hasEndFrame: true, hasVideoReferences: true, hasInlineMedia: false });
    expect(creatorVideoQuoteHints(settings, 'data:image/png;base64,abc').hasInlineMedia).toBe(true);
    expect(creatorVideoQuoteHints({ ...settings, referenceAssets: [{ ...settings.referenceAssets[0], uri: 'file:///clip.mp4' }] }).hasInlineMedia).toBe(true);
    expect(creatorVideoQuoteHints(null, 'http://media/start.jpg').hasInlineMedia).toBe(false);
  });
  it('normalizes stale Seedance1080p drafts to a priced resolution', () => {
    for (const model of ['seedance-2.0', 'seedance-2.0-fast']) {
      expect(CREATOR_VIDEO_RULES[model].resolutions).toEqual(['480p', '720p']);
      const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.video, model, resolution: '1080p' });
      expect(['480p', '720p']).toContain(settings.resolution);
      expect(creatorVideoOptions(settings).resolution).toBe(settings.resolution);
    }
  });

  it('validates direction before presenting a payment', () => {
    expect(creatorInputIssue({ ...CREATOR_DEFAULTS.image, model: 'gemini-3.1-flash-image' }, true)).toBeNull();
    // Every model on offer can animate a picture today, so stand in one that cannot.
    VIDEO_MODELS['text-only'] = { ...VIDEO_MODELS[CREATOR_DEFAULTS.video.model], id: 'text-only', supports: ['text-to-video'] };
    expect(creatorInputIssue({ ...CREATOR_DEFAULTS.video, model: 'text-only' }, true)).toBe('creator.studioCannotAnimate');
    delete VIDEO_MODELS['text-only'];
    expect(creatorInputIssue({ ...CREATOR_DEFAULTS['3d'], model: 'trellis' }, false)).toBe('creator.studioNeedsImage');
  });
  it('exposes image expansion with its required source and optional English prompt', () => {
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.image, model: 'bria-expand', aspect: '21:9' });
    expect(settings.model).toBe('bria-expand');
    expect(settings.aspect).toBe('1:1');
    expect(creatorInputIssue(settings, false)).toBe('creator.studioNeedsImage');
    expect(creatorInputIssue(settings, true, undefined, '')).toBeNull();
    expect(creatorInputIssue(settings, true, undefined, '新背景')).toBe('creator.expandEnglishOnly');
    expect(creatorInputIssue(settings, true, undefined, 'A sunny garden')).toBeNull();
    const preset = { ...getTemplate('open-record-whip-pan')!, template: 'A scene — expanded detail' };
    const resolved = prepareCreatorPrompt('A scene', preset, settings);
    expect(resolved).toContain('—');
    expect(creatorInputIssue(settings, true, preset, resolved)).toBe('creator.expandEnglishOnly');
  });
  it('requires a single photo for the specialist relighting model', () => {
    const settings = normalizeCreatorSettings({ ...CREATOR_DEFAULTS.image, model: 'iclight-v2' });
    expect(settings.model).toBe('iclight-v2');
    expect(creatorInputIssue(settings, false)).toBe('creator.studioNeedsImage');
    expect(creatorInputIssue(settings, true)).toBeNull();
    expect(creatorInputIssue({ ...settings, referenceAssets: [
      { uri: 'one.png', label: 'One', kind: 'image' }, { uri: 'two.png', label: 'Two', kind: 'image' },
    ] }, true)).toBe('creator.referenceTooMany');
  });

  it('keeps the selected medium and stored settings independent of prompt keywords', () => {
    const settings = normalizeCreatorSettings(CREATOR_DEFAULTS.image);
    expect(prepareCreatorPrompt('a video camera on a desk')).toBe('a video camera on a desk');
    expect(settings.mode).toBe('image');
    const preset = getTemplate('open-record-whip-pan')!;
    expect(prepareCreatorPrompt('', preset)).toBe('Whip pan from a spinning record to a dancer mid-turn, tungsten glow, heavy motion blur');
  });
});
