import { oneChainSwitch } from "../../libs/one-chain-switch";

const job = () => {
  let land = () => {};
  let fail = (_: Error) => {};
  const done = new Promise<void>((resolve, reject) => { land = resolve; fail = reject; });
  return { start: jest.fn(() => done), land: () => land(), fail: (e: Error) => fail(e) };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

it("joins a switch to the same chain", async () => {
  const run = oneChainSwitch();
  const first = job();
  const again = job();
  const a = run(1, first.start);
  const b = run(1, again.start);
  first.land();
  await Promise.all([a, b]);
  expect(again.start).not.toHaveBeenCalled();
});

it("starts a switch to another chain only after the first has landed", async () => {
  const run = oneChainSwitch();
  const first = job();
  const second = job();
  const waiting = jest.fn();
  void run(1, first.start);
  const b = run(2, second.start, waiting);
  await tick();
  expect(second.start).not.toHaveBeenCalled();
  expect(waiting).toHaveBeenCalled();
  first.land();
  await tick();
  expect(second.start).toHaveBeenCalledTimes(1);
  second.land();
  await b;
});

it("a failed switch is told to everyone waiting for it and does not block the next", async () => {
  const run = oneChainSwitch();
  const first = job();
  const a = run(1, first.start);
  const b = run(1, job().start);
  const c = job();
  const next = run(2, c.start);
  first.fail(new Error("no"));
  await expect(a).rejects.toThrow("no");
  await expect(b).rejects.toThrow("no");
  await tick();
  expect(c.start).toHaveBeenCalledTimes(1);
  c.land();
  await next;
});
