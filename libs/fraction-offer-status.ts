// Only explicit offer identifiers are evidence of which bid prompted the tap.
// A notification id, buyer, price or position in the book is not unique to a bid.
export function offerIdFrom(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  const meta = row.metadata as Record<string, unknown> | undefined;
  const id = row.offerId ?? row.offer_id ?? meta?.offerId ?? meta?.offer_id;
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id);
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : undefined;
}

// A failed refresh can still have last visit's data in the query cache.
export function verifiedRows<T>(query: {
  data?: T[];
  isFetchedAfterMount: boolean;
  isPlaceholderData: boolean;
  isError: boolean;
}) {
  return query.isFetchedAfterMount && !query.isError && !query.isPlaceholderData ? query.data : undefined;
}

type Bid = {
  id: string;
  token_id: string;
  buyer_address: string;
  target_seller: string | null;
  status: string;
  expires_at?: string | null;
};

function bidState(bid: Bid) {
  if (['cancelled', 'canceled', 'withdrawn'].includes(bid.status)) return 'withdrawn';
  if (bid.status === 'expired') return 'expired';
  if (bid.status !== 'pending') return 'unavailable';
  if (bid.expires_at) {
    const end = Date.parse(bid.expires_at);
    if (!Number.isFinite(end)) return 'unavailable';
    if (end <= Date.now()) return 'expired';
  }
  return 'open';
}

export function incomingBook<T extends Bid>(
  rows: T[], tokenId: string, viewer: string, offerId?: string,
) {
  const visible = rows.filter(row => String(row.token_id) === tokenId &&
    row.buyer_address.toLowerCase() !== viewer &&
    (!row.target_seller || row.target_seller.toLowerCase() === viewer));
  const original = offerId && visible.find(row => String(row.id) === offerId);
  const state = !offerId ? 'unknown' : original ? bidState(original) : 'unavailable';
  return { state, offers: visible.filter(row => bidState(row) === 'open') };
}

export function offerNotice(state: string, t: (key: string, options?: any) => string) {
  switch (state) {
    case 'open': return null;
    case 'expired': return t('fractions.noticeExpired', { defaultValue: 'This offer expired.' });
    case 'withdrawn': return t('fractions.noticeWithdrawn', { defaultValue: 'This offer was withdrawn.' });
    case 'unavailable': return t('fractions.noticeUnavailable', { defaultValue: 'The original offer is no longer available.' });
    case 'unknown': return t('fractions.noticeUnknown', { defaultValue: 'This notification does not identify a specific offer. Only current offers are shown.' });
    default: return t('fractions.noticeFailed', { defaultValue: 'Could not verify the offer. Try again later.' });
  }
}
