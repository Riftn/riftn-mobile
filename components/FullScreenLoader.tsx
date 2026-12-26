import React from 'react';
import { View, Text } from 'react-native';
import { ButtonLoader } from './DeHubLoader';

interface FullScreenLoaderProps {
  message?: string;
}

/**
 * Full-screen loading overlay with optional message.
 * Renders centered spinner and optional text below.
 */
export const FullScreenLoader: React.FC<FullScreenLoaderProps> = ({ message }) => {
  return (
    <View className="absolute inset-0 z-20 items-center justify-center dark-surface bg-black/70">
      {/* The mark itself: the page under it is already there, so no page shapes. */}
      <ButtonLoader size={36} />
      {message ? <Text className="text-white mt-4">{message}</Text> : null}
    </View>
  );
};

export default FullScreenLoader;
