import { storage } from "../storage";
import { adoptAccountReadButton, readButtonCustoms, setReadButtonPlace } from "../readButton";

describe("mark all read button", () => {
  beforeEach(() => storage.clearAll());

  it("comes back from the account when the phone lost its copy", () => {
    setReadButtonPlace("left");
    const account = readButtonCustoms();
    storage.clearAll();
    expect(readButtonCustoms()).toEqual({});
    expect(adoptAccountReadButton(account)).toBe(false);
    expect(readButtonCustoms()).toEqual({ readButton: "left" });
  });

  it("keeps the phone's own pick, Off included, and sends up one the account never had", () => {
    setReadButtonPlace("off");
    adoptAccountReadButton({ readButton: "right" });
    expect(readButtonCustoms()).toEqual({ readButton: "off" });
    expect(adoptAccountReadButton({})).toBe(true);
  });
});
