/**
 * Messages panel — mirrors web's `MessagesSettings`
 * (dehubweb src/pages/app/SettingsPage.tsx).
 *
 * DM access control + per-message fee + Do Not Disturb already live in
 * `DMSettingsSection`; this adds the rest of web's tab: the Free DM access
 * list and the message preferences.
 */
import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import ChatBubbleColorSheet from '../DM/ChatBubbleColorSheet';
import DMSettingsSection from './DMSettingsSection';
import { SettingsAnchor, SettingsScrollView } from './SettingsAnchor';
import {
  SettingsSection,
  SettingsLinkRow,
  SettingsInfoRow,
  SettingsToggleRow,
  Divider,
} from './SettingsPrimitives';
import { setAppPref, useAppPrefs } from '../../hooks/useAppPrefs';
import { setActivityBarHidden, useActivityShelfPreferences } from '../../libs/activity-shelf-preferences';
import { ALL_CHATS_BUBBLE, useOwnChatBubbleColor } from '../../libs/chat-bubble-color';
import { ensureAiConsent } from '../../libs/ai-consent';

const MessagesPanel: React.FC<{ onOpenFreeAccessList: () => void }> = ({
  onOpenFreeAccessList,
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  // The x on the suggestion tray switches this off, which is the only way
  // most people will ever meet this row - so it has to be findable after.
  const { statusesHidden } = useActivityShelfPreferences();
  const { smartReplies } = useAppPrefs();
  const bubble = useOwnChatBubbleColor(ALL_CHATS_BUBBLE);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const bubbleNames: Record<string, string> = {
    violet: t('chatBubble.violet'),
    blue: t('chatBubble.blue'),
    teal: t('chatBubble.teal'),
    green: t('chatBubble.green'),
    pink: t('chatBubble.pink'),
    orange: t('chatBubble.orange'),
  };

  return (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      <SettingsAnchor id="dm-access">
        <View className="mt-4">
          <DMSettingsSection />
        </View>
      </SettingsAnchor>

      <SettingsSection label={t('chatMedia.title', 'Chat media')} icon="Images" anchor="chat-media">
        <SettingsLinkRow
          icon="Images"
          label={t('chatMedia.title', 'Chat media')}
          onPress={() => navigation.navigate(ScreenNames.ChatMedia)}
        />
      </SettingsSection>

      <SettingsSection
        label={t('settings.freeAccessList')}
        icon="Gift"
        anchor="free-dm-access"
      >
        <SettingsLinkRow
          icon="Gift"
          label={t('screens.freeDmAccessList')}
          onPress={onOpenFreeAccessList}
        />
      </SettingsSection>

      <SettingsSection label={t('settings.preferences')} icon="Settings" anchor="message-preferences">
        <SettingsToggleRow
          icon="Eye"
          label={t('notes.showStatusBar', 'Show status bar')}
          value={!statusesHidden}
          onValueChange={show => setActivityBarHidden(!show, 'status')}
        />
        <Divider />
        {/* Your bubble in every private chat (the Messages menu opens the same sheet). */}
        <SettingsLinkRow
          icon="Palette"
          label={t('chatBubble.allTitle')}
          value={bubble ? bubbleNames[bubble.replace('-light', '')] : t('chatBubble.resetTheme')}
          onPress={() => setBubbleOpen(true)}
        />
        <Divider />
        <SettingsToggleRow
          icon="WandSparkles"
          label={t('settings.smartReplies', 'Suggested replies')}
          value={smartReplies}
          onValueChange={async (v) => {
            // Suggestions send the chat to third-party AI, so turning them on
            // asks for that permission first (App Store build).
            if (v && !(await ensureAiConsent())) return;
            setAppPref('smartReplies', v);
          }}
        />
        <Divider />
        <SettingsInfoRow
          icon="Lock"
          label={t('settings.e2eEncryption')}
          right={
            <Text className="text-theme-neutrals-300 text-xs font-medium">
              {t('settings.e2eAutomatic')}
            </Text>
          }
        />
      </SettingsSection>
      {bubbleOpen ? <ChatBubbleColorSheet chatId={ALL_CHATS_BUBBLE} visible onClose={() => setBubbleOpen(false)} /> : null}
    </SettingsScrollView>
  );
};

export default MessagesPanel;
