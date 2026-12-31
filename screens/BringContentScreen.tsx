/**
 * One page for bringing content to Riftn: a single link, a podcast feed, or a
 * whole channel (web: /converter and /migrate-youtube, same tabs). Both routes
 * open here, each on its own tab.
 */
import React, { useState } from 'react';
import type { BringPart } from '../components/Converter/BringTabs';
import { DIGITAL_PURCHASES_ENABLED } from '../config/storefront';
import ConverterScreen from './ConverterScreen';
import MigrateScreen from './MigrateScreen';

function BringContent({ start }: { start: BringPart }) {
  const [part, setPart] = useState(start);
  if (part === 'all') {
    // Where single imports are web only, the whole-channel move stands alone.
    return <MigrateScreen onPart={DIGITAL_PURCHASES_ENABLED ? setPart : undefined} />;
  }
  return <ConverterScreen part={part} onPart={setPart} />;
}

export const QuickImport = () => <BringContent start="link" />;
export const FullMigration = () => <BringContent start="all" />;
