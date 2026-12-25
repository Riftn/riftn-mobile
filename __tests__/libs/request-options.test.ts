import { ASSISTANT_WALLET, offersOptions, waitingOptionsSince } from "../../libs/request-options";

const at = (minute: number, wallet: string, content: string) => ({
  wallet_address: wallet, content, created_at: new Date(Date.UTC(2026, 11, 22, 1, minute)).toISOString(),
});
const options = 'Three ways:\nA) Tabs\nB) Chips\nC) Both\nWhich one?';

describe('Build options', () => {
  it('spots lettered choices in a list or a sentence', () => {
    expect(offersOptions(options)).toBe(true);
    expect(offersOptions('Options: A) a chip; B) A, plus a badge. Which one?')).toBe(true);
    expect(offersOptions('Got it, option A it is.')).toBe(false);
    expect(offersOptions('Which one? A big one.')).toBe(false);
  });

  it('waits until someone other than the assistant replies', () => {
    const offered = at(1, ASSISTANT_WALLET.toUpperCase().replace('0X', '0x'), options);
    expect(waitingOptionsSince([offered])).toBe(offered.created_at);
    expect(waitingOptionsSince([at(5, ASSISTANT_WALLET, 'A picture is coming.'), offered])).toBe(offered.created_at);
    expect(waitingOptionsSince([at(5, '0x1', '@assistant A'), offered])).toBeNull();
  });

  it('waits again when new options follow a reply', () => {
    const second = at(9, ASSISTANT_WALLET, options);
    expect(waitingOptionsSince([at(1, ASSISTANT_WALLET, options), at(5, '0x1', 'None of these'), second])).toBe(second.created_at);
  });
});
