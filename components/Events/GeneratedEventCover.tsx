/** The banner an event gets when nobody added a picture (covers/GeneratedCover). */
import React, { useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { buildEventCover, type EventCoverSource } from "../../libs/event-cover";
import { appLocale } from "../../libs/date.util";
import GeneratedCover, { type CoverVariant } from "../covers/GeneratedCover";

const GeneratedEventCover: React.FC<{ event: EventCoverSource; variant?: CoverVariant; style?: StyleProp<ViewStyle> }> = ({ event, variant, style }) => {
  const { t } = useTranslation();
  const cover = useMemo(
    () => buildEventCover(event, appLocale()),
    // Only the fields the banner reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event.id, event.title, event.location, event.starts_at, event.creator_username],
  );
  return <GeneratedCover cover={cover} tag={t("profile.gridCard.event", { defaultValue: "Event" })} variant={variant} style={style} />;
};

export default React.memo(GeneratedEventCover);
