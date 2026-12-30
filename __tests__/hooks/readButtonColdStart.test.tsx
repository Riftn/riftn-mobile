import { renderHook } from "@testing-library/react-native";
import { storage } from "../../libs/storage";
import { readButtonCustoms, setReadButtonPlace } from "../../libs/readButton";
import { useFeedDefaultsSync } from "../../hooks/useFeedDefaultsSync";

let mockUser: any;
jest.mock("../../context/AuthContext", () => ({
  useUser: () => mockUser,
  useAuthState: () => ({ isSignedIn: true }),
  useAuthActions: () => ({ patchUser: jest.fn().mockResolvedValue(null) }),
}));
jest.mock("../../services/user.service", () => ({ getAccount: jest.fn().mockResolvedValue({}) }));
jest.mock("../../services/auth.service", () => ({ AuthService: { updateProfile: jest.fn() } }));

describe("mark all read button after a cold start", () => {
  beforeEach(() => storage.clearAll());

  it("comes back once the account arrives, though the profile saved on the phone has no customs", () => {
    mockUser = { address: "0xa", username: "sam" };
    const { rerender, unmount } = renderHook(() => useFeedDefaultsSync(() => {}));
    expect(readButtonCustoms()).toEqual({});
    mockUser = { ...mockUser, customs: { readButton: "left" } };
    rerender({});
    expect(readButtonCustoms()).toEqual({ readButton: "left" });
    unmount();
  });

  it("leaves a place picked on this phone alone", () => {
    setReadButtonPlace("right");
    mockUser = { address: "0xa", customs: { readButton: "left" } };
    const { unmount } = renderHook(() => useFeedDefaultsSync(() => {}));
    expect(readButtonCustoms()).toEqual({ readButton: "right" });
    unmount();
  });
});
