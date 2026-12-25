import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo } from 'react';
import { KitButton, PageEmpty } from '../page/PageKit';

export interface EmptyFeedStateProps {
  message?: string;
  onClear?: () => void;
  clearLabel?: string;
}

const EmptyFeedState: React.FC<EmptyFeedStateProps> = ({ message, onClear, clearLabel }) => {
  const { t: _copy } = _useCopy();
  return (
    <PageEmpty
      icon={onClear ? "search" : "posts"}
      title={message ?? _copy("copy.15e0c82b52ff", { defaultValue: "No videos found" })}
      action={onClear ? (
        <KitButton fit variant="quiet" label={clearLabel ?? _copy("copy.5776503c1a52", { defaultValue: "Clear filters" })} onPress={onClear} />
      ) : undefined}
    />
  );
};

export default memo(EmptyFeedState);
