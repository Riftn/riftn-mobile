import { incomingBook, offerIdFrom, verifiedRows, offerNotice } from "../../libs/fraction-offer-status";
import { useFractionListings, useIncomingFractionOffers } from "../../hooks/useFractionMarket";

const mockRead = {
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  or: jest.fn().mockReturnThis(),
  order: jest.fn(),
};
const mockFrom = jest.fn((_table: string) => mockRead);
jest.mock("../../services/supabase", () => ({ supabase: { from: (table: string) => mockFrom(table) } }));
jest.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options, useQueryClient: () => ({}) }));
jest.mock("react", () => ({ useEffect: jest.fn(), useRef: (current: unknown) => ({ current }) }));
jest.mock("../../context/AuthContext", () => ({}));
jest.mock("../../libs/supabase-wallet-client", () => ({}));
jest.mock("../../services/user.service", () => ({}));
jest.mock("../../services/nft-market.service", () => ({}));
jest.mock("../../config/storefront", () => ({}));
jest.mock("../../services/app-tokens.service", () => ({}));

const viewer = "0x" + "a".repeat(40);

it("reads pending open and directed bids for this post and omits the viewer's bids", async () => {
  const bid = { id: "bid", buyer_address: "0xb" };
  mockRead.order.mockResolvedValueOnce({ data: [bid, { buyer_address: viewer }] });
  const query = useIncomingFractionOffers("42", viewer) as any;
  expect(query.enabled).toBe(true);
  expect(await query.queryFn()).toEqual([bid]);
  expect(mockFrom).toHaveBeenCalledWith("fraction_offers");
  expect(mockRead.eq).toHaveBeenCalledWith("token_id", "42");
  expect(mockRead.eq).toHaveBeenCalledWith("status", "pending");
  expect(mockRead.or).toHaveBeenCalledWith(`target_seller.is.null,target_seller.ilike.${viewer}`);
  expect((useIncomingFractionOffers(undefined, viewer) as any).enabled).toBe(false);
  expect((useIncomingFractionOffers("42", "") as any).enabled).toBe(false);
});

it("shows only active sell listings with remaining quantity on the same post", async () => {
  jest.clearAllMocks();
  const sale = { quantity: 3, filled_quantity: 1 };
  mockRead.order.mockResolvedValueOnce({ data: [sale, { quantity: 2, filled_quantity: 2 }] });
  expect(await (useFractionListings("42") as any).queryFn()).toEqual([sale]);
  expect(mockFrom).toHaveBeenCalledWith("fraction_listings");
  expect(mockRead.eq).toHaveBeenCalledWith("token_id", "42");
  expect(mockRead.eq).toHaveBeenCalledWith("status", "active");
});

it("rechecks the original status and current sell listings on entry", async () => {
  const query = useIncomingFractionOffers("42", viewer, "original") as any;
  expect(query.refetchOnMount).toBe("always");
  const purchase = useFractionListings("42", false, true) as any;
  expect(purchase.staleTime).toBe(0);
  expect(purchase.refetchOnMount).toBeUndefined();
  expect((useFractionListings("42") as any).staleTime).toBe(30_000);
  expect((useFractionListings("42", true) as any).refetchOnMount).toBe("always");
  mockRead.order.mockResolvedValueOnce({ data: [] });
  await query.queryFn();
  expect(mockRead.or).toHaveBeenCalledWith("status.eq.pending,id.eq.original");
  mockRead.order.mockResolvedValueOnce({ error: new Error("offline") });
  await expect(query.queryFn()).rejects.toThrow("offline");
});

describe("the offer named in a notification", () => {
  const bid = { id: "original", token_id: "42", buyer_address: "buyer", target_seller: null, status: "pending" };
  const newer = { ...bid, id: "replacement" };

  it("keeps cached bids out until a fresh read succeeds", () => {
    const query = { data: [bid], isFetchedAfterMount: true, isError: false, isPlaceholderData: false };
    expect(verifiedRows({ ...query, isFetchedAfterMount: false })).toBeUndefined();
    expect(verifiedRows({ ...query, isError: true })).toBeUndefined();
    expect(verifiedRows({ ...query, isPlaceholderData: true })).toBeUndefined();
    expect(verifiedRows(query)).toEqual([bid]);
  });

  it("distinguishes withdrawal, expiration and an unsuccessful check", () => {
    const translate = (_key: string, options: { defaultValue: string }) => options.defaultValue;
    expect(offerNotice("withdrawn", translate)).toBe("This offer was withdrawn.");
    expect(offerNotice("expired", translate)).toBe("This offer expired.");
    expect(offerNotice("error", translate)).toContain("Could not verify");
  });

  it("never substitutes a current bid for an unidentified or missing one", () => {
    expect(incomingBook([newer], "42", viewer).state).toBe("unknown");
    expect(incomingBook([newer], "42", viewer, bid.id).state).toBe("unavailable");
    expect(incomingBook([newer, bid], "42", viewer, bid.id).state).toBe("open");
    expect(offerIdFrom({ id: bid.id, notificationId: bid.id, tokenId: 42 })).toBeUndefined();
    expect(offerIdFrom({ offerId: "bid&buy=1" })).toBeUndefined();
  });

  it("excludes closed bids while explaining an expired or withdrawn offer", () => {
    for (const [status, state] of [["expired", "expired"], ["withdrawn", "withdrawn"], ["cancelled", "withdrawn"], ["accepted", "unavailable"]]) {
      expect(incomingBook([newer, { ...bid, status }], "42", viewer, bid.id)).toEqual({ state, offers: [newer] });
    }
    const elapsed = { ...bid, expires_at: "2020-01-01T00:00:00Z" };
    expect(incomingBook([elapsed], "42", viewer, bid.id)).toEqual({ state: "expired", offers: [] });
  });

  it("does not reveal a different post, another recipient or a bid by the viewer", () => {
    for (const change of [{ token_id: "43" }, { target_seller: "someone-else" }, { buyer_address: viewer }]) {
      expect(incomingBook([{ ...bid, status: "withdrawn", ...change }], "42", viewer, bid.id))
        .toEqual({ state: "unavailable", offers: [] });
    }
  });
});
