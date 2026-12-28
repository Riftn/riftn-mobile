import { useTranslation as _useCopy } from 'react-i18next';
/**
 * New Member Chip (mobile)
 * ========================
 * The temporary "New" marker beside a name, for the first
 * NEW_MEMBER_WINDOW_DAYS after an account is created. Twin of web's
 * `components/app/NewMemberChip.tsx`.
 *
 * Renders nothing when the person is not new, or has opted out — the two cases
 * are indistinguishable here on purpose, because RLS never returns the row.
 */
import React, { FC } from "react";
import { Text } from "react-native";
import { useIsNewMember } from "../../hooks/useNewMembers";

interface NewMemberChipProps {
  address?: string | null;
  /** Laid straight over a photo or video frame: white with a shadow, so it
   *  reads on a bright picture. */
  overMedia?: boolean;
}

const WORD = {
  color: "#A1A1AA",
  fontSize: 12,
  lineHeight: 16,
  fontWeight: "600",
  flexShrink: 0,
} as const;

const WORD_OVER_MEDIA = {
  ...WORD,
  color: "rgba(255,255,255,0.85)",
  textShadowColor: "rgba(0,0,0,0.75)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
} as const;

// The drawn word is its own component: this sits beside every name in the
// feed, comments and Messages, and almost none of them are new, so only the
// few that show it pay for the copy lookup and its language subscription.
const Chip: FC<{ overMedia: boolean }> = ({ overMedia }) => {
  const { t: _copy } = _useCopy();
  return (
    <Text style={overMedia ? WORD_OVER_MEDIA : WORD} numberOfLines={1}>{_copy("copy.18fdd549b2ed", { defaultValue: "New" })}</Text>
  );
};

const NewMemberChip: FC<NewMemberChipProps> = ({ address, overMedia = false }) => {
  const { isNew } = useIsNewMember(address);

  if (!isNew) return null;

  return <Chip overMedia={overMedia} />;
};

export default React.memo(NewMemberChip);
