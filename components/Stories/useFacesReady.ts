import { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { getAvatarUrl } from "../../libs/misc";
import type { ActivityRow } from "../../libs/activity-first-paint";
import { avatarOf } from "./story-utils";

/** A slow picture does not hold the others back for longer than this. */
const WAIT_MS = 800;

/** The pictures at the front of a row, by the same addresses its tiles use. */
function facesOf(row: ActivityRow) {
  return [
    ...[row.square?.faces, ...row.rooms.map((room) => room.faces)].flatMap((faces) => (faces ?? []).slice(0, 3)).map((face) => face.avatar && getAvatarUrl(face.avatar, 96)),
    ...row.live.map((item) => item.kind === "stream" ? item.avatar : null),
    ...row.rooms.map((room) => room.hostAvatar && getAvatarUrl(room.hostAvatar, 96)),
    ...(row.data?.shelf ?? []).map((entry) => avatarOf(entry.author, 96)),
    ...row.extras.map((one) => one.avatar && getAvatarUrl(one.avatar, 96)),
  ].filter((uri): uri is string => !!uri).slice(0, 12);
}

/** True once the row's first faces are downloaded, so they all show in one go. */
export function useFacesReady(row: ActivityRow, listsReady: boolean) {
  const [ready, setReady] = useState(false);
  const latest = useRef(row);
  latest.current = row;
  useEffect(() => {
    if (!listsReady || ready) return;
    let current = true;
    const show = () => { if (current) setReady(true); };
    const id = setTimeout(show, WAIT_MS);
    void Promise.all(facesOf(latest.current).map((uri) => Image.prefetch(uri, { cachePolicy: "memory-disk" }).catch(() => false))).then(show);
    return () => { current = false; clearTimeout(id); };
  }, [listsReady, ready]);
  return ready;
}

/** Downloads pictures someone may open next. */
export function warmPictures(uris: string[]) {
  void Image.prefetch(uris, { cachePolicy: "memory-disk" }).catch(() => {});
}
