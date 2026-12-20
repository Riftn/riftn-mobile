import { useFractionListings, useIncomingFractionOffers } from "../../hooks/useFractionMarket";

const mockRead = {
  select: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  or: jest.fn().mockReturnThis(),
  order: jest.fn(),
};
const mockFrom = jest.fn((_table: string) => mockRead);
jest.mock("../../services/supabase", () => ({ supabase: { from: (table: string) => mockFrom(table) } }));
jest.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options }));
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
