import { QueryClient } from "@tanstack/react-query";
import { showRsvp } from "../libs/rsvp-cache";

const event = { id: "one", going_count: 1, interested_count: 5 };
const other = { id: "a", event_id: "one", wallet_address: "0xother", status: "going", created_at: "2026-01-01" };
const guests = ["event-rsvps", "one"];
const list = ["events", "upcoming", "0xMe"];
const mine = ["my-rsvps", "0xMe"];
let client: QueryClient;

beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(guests, [other]);
  client.setQueryData(list, [event, { ...event, id: "two" }]);
  client.setQueryData(mine, {});
});
afterEach(() => client.clear());

it("counts the reader in everywhere at once, and puts it back if the save fails", async () => {
  const putBack = await showRsvp(client, { eventId: "one", status: "going", wallet: "0xme" });
  expect(client.getQueryData(guests)).toHaveLength(2);
  expect(client.getQueryData(mine)).toEqual({ one: "going" });
  expect(client.getQueryData<any[]>(list)!.map((row) => row.going_count)).toEqual([2, 1]);
  putBack();
  expect(client.getQueryData(guests)).toEqual([other]);
  expect(client.getQueryData(mine)).toEqual({});
  expect(client.getQueryData<any[]>(list)![0]).toEqual(event);
});

it("moves from Interested to Going, and back down when it is taken back", async () => {
  client.setQueryData(mine, { one: "interested" });
  await showRsvp(client, { eventId: "one", status: "going", wallet: "0xme" });
  expect(client.getQueryData<any[]>(list)![0]).toMatchObject({ going_count: 2, interested_count: 4 });
  await showRsvp(client, { eventId: "one", status: "remove", wallet: "0xme" });
  expect(client.getQueryData<any[]>(list)![0]).toMatchObject({ going_count: 1, interested_count: 4 });
  expect(client.getQueryData(guests)).toEqual([other]);
});

it("leaves the numbers alone when the old answer is not known", async () => {
  client.removeQueries({ queryKey: guests });
  client.removeQueries({ queryKey: mine });
  await showRsvp(client, { eventId: "one", status: "going", wallet: "0xme" });
  expect(client.getQueryData<any[]>(list)![0]).toEqual(event);
});
