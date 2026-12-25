import React from "react";
import { usePersonHandle, usePersonName } from "../../hooks/usePersonName";
import type { PersonLike } from "../../libs/person-name";

interface Props {
  address?: string | null;
  person?: PersonLike | null;
  /** Show "@username" instead of the display name. */
  handle?: boolean;
  fallback?: string;
}

/**
 * A person's name (or @handle) from whatever the row has, looked up by address
 * when the row has no name. Renders bare text: place it inside a <Text>.
 */
export function PersonName({ address, person, handle, fallback }: Props) {
  return handle ? <HandleText address={address} person={person} /> : <NameText address={address} person={person} fallback={fallback} />;
}

function NameText({ address, person, fallback }: Props) {
  return <>{usePersonName(address, person, fallback)}</>;
}

function HandleText({ address, person }: Props) {
  return <>{usePersonHandle(address, person)}</>;
}
