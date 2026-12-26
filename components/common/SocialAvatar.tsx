import React from "react";
import Avatar from "./Avatar";
import { useSocialAvatar } from "../../hooks/useSocialAvatar";

export default function SocialAvatar({ address, uri, ...props }: React.ComponentProps<typeof Avatar> & { address: string }) {
  const picture = useSocialAvatar(address, uri ?? undefined);
  return <Avatar {...props} uri={picture} />;
}
