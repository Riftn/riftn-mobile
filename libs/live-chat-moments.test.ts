import { StreamActivityType } from "../services/enums/livestream.enum";
import { appendReaction, capChatRows } from "./live-chat-moments";

const like = { reactionType: "heart", user: { address: "0xBob" }, taps: 1 };
type R = { status: string; address?: string; createdAt?: number; meta?: Record<string, any> };

describe("live chat moments", () => {
  it("grows a like burst in place so the join lines around it stay put", () => {
    let rows: R[] = [{ status: StreamActivityType.JOINED, address: "0xbob", createdAt: 0 }];
    rows = appendReaction(rows, like, 1000);
    rows = [...rows, { status: StreamActivityType.JOINED, address: "0xamy", createdAt: 2000 }];
    rows = appendReaction(rows, like, 3000);
    expect(rows.map(r => r.status)).toEqual([
      StreamActivityType.JOINED, StreamActivityType.REACTION, StreamActivityType.JOINED,
    ]);
    expect(rows[1].meta?.taps).toBe(2);
    expect(rows[1].createdAt).toBe(1000);
  });

  it("trims likes before arrivals", () => {
    const rows: R[] = [
      { status: StreamActivityType.JOINED, address: "0xamy" },
      ...[1, 2, 3, 4, 5].map(i => ({ status: StreamActivityType.REACTION, address: `0x${i}` })),
    ];
    const kept = capChatRows(rows, 3);
    expect(kept).toHaveLength(3);
    expect(kept[0].status).toBe(StreamActivityType.JOINED);
  });
});
