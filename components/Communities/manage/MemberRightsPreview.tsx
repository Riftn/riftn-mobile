import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Community, CommunityMember } from '../../../types/community';
import { MEMBER_RIGHTS, resolvePermission } from '../../../libs/community-permissions';
import { previewAvailable, rightSource, rightsCopy, rosterCopy } from '../../../libs/community-rights-reason';

const labels: Record<string, string> = {
  sendMessages: 'Send messages', sendMedia: 'Send media', embedLinks: 'Embed links', addMembers: 'Add members',
  createEvents: 'Create events', pinMessages: 'Pin messages', changeInfo: 'Change info', startCalls: 'Start group calls',
};

export function MemberRightsPreview({ community, member, canRestrict }: {
  community: Community; member: CommunityMember; canRestrict: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (!previewAvailable(canRestrict, community.id, member)) return null;
  const copy = rightsCopy(i18n?.language);
  const notice = community.kind === 'channel' && member.role === 'member'
    ? rosterCopy(i18n?.language).channel : copy.note;
  return (
    <View className="rounded-xl border border-white/10 bg-white/5 mb-2">
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }}
        className="flex-row items-center justify-between px-3 py-3" onPress={() => setExpanded(value => !value)}>
        <Text className="text-white font-semibold text-sm">{copy.title}</Text>
        <Text className="text-zinc-300 text-lg">{expanded ? '−' : '+'}</Text>
      </TouchableOpacity>
      {expanded && (
        <View className="px-3 pb-2">
          <Text className="text-zinc-400 text-xs mb-2">{notice}</Text>
          {MEMBER_RIGHTS.map(right => (
            <View key={right.key} className="flex-row items-center gap-2 py-2 border-t border-white/10">
              <Text className="flex-1 text-zinc-200 text-sm">
                {t(`communities.manage.rights.${right.labelKey}`, { defaultValue: labels[right.labelKey] ?? right.labelKey })}
              </Text>
              <View className="flex-1 items-end">
                <Text className="text-white text-sm font-medium">{resolvePermission(community, member, right.key) ? copy.yes : copy.no}</Text>
                <Text className="text-zinc-400 text-xs">{copy[rightSource(member, right.key)]}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
