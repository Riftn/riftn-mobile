import React, { useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { useTranslation } from 'react-i18next';
import PrimaryButton from '../ui/PrimaryButton';
import CreditPaywallSheet from '../Assistant/CreditPaywallSheet';
import { DEFAULT_IMAGE_MODEL, IMAGE_MODEL_OPTIONS } from '../../config/ai-models.constants';
import { toastError } from '../../libs/toast';

const MODELS = IMAGE_MODEL_OPTIONS.map(m => ({ id: m.id, name: m.name, description: m.description, baseCostUsd: m.baseCostUsd }));

/** The scene the cover shows, from the title and how the story opens. */
export const coverPrompt = (title: string, body: string) =>
  `Wide cover picture for a story, one clear scene, no words or letters in the picture. "${title.trim()}". ${body.replace(/[#*_>`[\]()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)}`;

/** Draws a cover from the article's own words, free pictures first. */
export default function MakeCover({ title, body, me, onCover }: { title: string; body: string; me: string; onCover: (uri: string) => void }) {
  const { t } = useTranslation();
  const [payOpen, setPayOpen] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [model, setModel] = useState<string>(DEFAULT_IMAGE_MODEL);
  const prompt = coverPrompt(title, body);

  const draw = async (pay: { txHash?: string; useFree?: boolean }) => {
    setPayOpen(false);
    setDrawing(true);
    try {
      const { generateImage } = await import('../../services/ai.service');
      const res = await generateImage({ prompt, model, aspectRatio: '16:9', ...(pay.txHash ? { txHash: pay.txHash } : { useFree: true }) }, me);
      if (!res?.imageUrl) throw new Error(res?.error || 'no picture');
      const ext = /\.png(\?|$)/i.test(res.imageUrl) || res.imageUrl.startsWith('data:image/png') ? 'png' : 'jpg';
      const dest = `${FileSystem.cacheDirectory}cover-${Date.now()}.${ext}`;
      if (res.imageUrl.startsWith('data:')) {
        await FileSystem.writeAsStringAsync(dest, res.imageUrl.split(',')[1] ?? '', { encoding: FileSystem.EncodingType.Base64 });
      } else {
        const got = await FileSystem.downloadAsync(res.imageUrl, dest);
        if (got.status >= 400) throw new Error('download failed');
      }
      onCover(dest);
    } catch {
      toastError(t('nftCreate.pictureFailed'));
    } finally {
      setDrawing(false);
    }
  };

  return (
    <>
      <PrimaryButton title={t('shortStory.cover')} icon="Palette" neutral loading={drawing} onPress={() => setPayOpen(true)} hitSlop={2} />
      <CreditPaywallSheet
        visible={payOpen}
        title={t('shortStory.cover')}
        icon="Image"
        models={MODELS}
        selectedModelId={model}
        onSelectModel={setModel}
        quoteKind="image"
        prompt={prompt}
        isBusy={drawing}
        onClose={() => setPayOpen(false)}
        onConfirm={txHash => { void draw({ txHash }); }}
        onConfirmFree={() => { void draw({ useFree: true }); }}
      />
    </>
  );
}
