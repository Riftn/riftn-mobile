import { bindRoomEvents } from "../../libs/live-overlay/roomEvents";

describe("people announced as they come in", () => {
  const listen = () => {
    const handlers = new Map<string, (payload: any) => void>();
    const heard: any[] = [];
    bindRoomEvents((event, handler) => (handlers.set(event, handler), () => handlers.delete(event)), "s1", (e) => heard.push(e));
    return { send: (payload: any) => handlers.get("stream.arrivals")!(payload), heard };
  };

  it("passes on who they are to this creator, and nothing else the server might add", () => {
    const { send, heard } = listen();
    send({ streamId: "s1", people: [{ user: { address: "0xA", username: "mira", email: "x" }, subscriber: true, level: 3.7, spent: 900 }], more: 2 });
    expect(heard).toEqual([{ type: "arrivals", people: [{ user: { address: "0xa", username: "mira", displayName: undefined, avatarImageUrl: undefined }, subscriber: true, supporter: false, level: 3 }], more: 2 }]);
  });

  it("ignores another stream, nobody, and nonsense", () => {
    const { send, heard } = listen();
    send({ streamId: "s2", people: [{ user: { address: "0xA" } }] });
    send({ streamId: "s1", people: [] });
    send({ streamId: "s1", people: "x" });
    send({ streamId: "s1", people: [null, {}, { user: {} }] });
    expect(heard).toEqual([]);
  });

  it("never takes more than a screenful at once", () => {
    const { send, heard } = listen();
    send({ streamId: "s1", people: Array.from({ length: 500 }, (_, i) => ({ user: { address: `0x${i}` } })) });
    expect(heard[0].people).toHaveLength(40);
  });
});
