import React from 'react';
import { useTranslation } from 'react-i18next';
import { PageTabs } from '../page/PageKit';

export type BringPart = 'link' | 'podcast' | 'all';

/** The tabs of the one page for bringing content over (same as the website's). */
export function BringTabs({ value, onChange }: { value: BringPart; onChange: (part: BringPart) => void }) {
  const { t } = useTranslation();
  return (
    <PageTabs
      value={value}
      onChange={onChange}
      tabs={[
        { id: 'link', label: t('bringContent.quick', { defaultValue: 'Quick import' }) },
        { id: 'podcast', label: t('converter.podcast.tab') },
        { id: 'all', label: t('bringContent.all', { defaultValue: 'Full migration' }) },
      ]}
      style={{ paddingHorizontal: 16, paddingVertical: 0 }}
    />
  );
}
