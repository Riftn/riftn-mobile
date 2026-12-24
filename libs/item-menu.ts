/**
 * Press and hold on a person, community, event, stage, book, shop or live.
 *
 * A row says what it is with `holdPerson` or `holdPage`, and the sheet itself
 * lives in ItemMenuHost. iOS will not present a sheet from the app root over
 * another native Modal, so a sheet that lists people mounts its own host while
 * it is open. The newest open sheet answers, then the root.
 */
export type HeldPerson = {
  kind: "person";
  address?: string | null;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
  /** What a tap on the row does. */
  open: () => void;
};

export type HeldPage = {
  kind: "page";
  title: string;
  sub?: string | null;
  image?: string | null;
  url: string;
  open: () => void;
};

export type HeldItem = HeldPerson | HeldPage;

type Host = (item: HeldItem) => void;
const hosts: Host[] = [];

export function addItemMenuHost(host: Host, nested = false): () => void {
  // The app root always comes last, whichever of them mounted first.
  if (nested) hosts.push(host);
  else hosts.unshift(host);
  return () => {
    const at = hosts.lastIndexOf(host);
    if (at >= 0) hosts.splice(at, 1);
  };
}

function hold(item: HeldItem): void {
  const host = hosts[hosts.length - 1];
  host?.(item);
}

type PersonFields = {
  address?: string | null;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
};

export function holdPerson(person: PersonFields | null | undefined, open: () => void): void {
  if (!person?.address && !person?.username) return;
  hold({
    kind: "person",
    address: person.address,
    username: person.username,
    displayName: person.displayName,
    avatarImageUrl: person.avatarImageUrl,
    open,
  });
}

export function holdPage(page: Omit<HeldPage, "kind">): void {
  hold({ kind: "page", ...page });
}
