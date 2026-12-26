import { recoverOrSignIn } from "../../libs/recover-session";

const run = async (retry: () => Promise<boolean>, hasSession: boolean) => {
  const signIn = jest.fn();
  const stillWaiting = jest.fn();
  await recoverOrSignIn({ retry, hasSession: async () => hasSession, signIn, stillWaiting, ms: 20 });
  return [signIn.mock.calls.length, stillWaiting.mock.calls.length];
};

it("carries on once the session is back", async () => {
  expect(await run(async () => true, true)).toEqual([0, 0]);
});

it("never opens the account list on a slow or lost connection", async () => {
  expect(await run(() => new Promise(() => {}), true)).toEqual([0, 1]);
  expect(await run(async () => { throw new Error("offline"); }, true)).toEqual([0, 1]);
});

it("asks for a sign-in when the server ended the session", async () => {
  expect(await run(async () => false, false)).toEqual([1, 0]);
});
