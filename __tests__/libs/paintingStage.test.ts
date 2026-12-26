import { promptPalette } from '../../libs/paintPalette';
import { newTurnId, turnStartedAt } from '../../libs/turnId';
import { rememberTime, usualSeconds } from '../../libs/usualTime';

describe('the dots a creation waits on', () => {
  it('are painted in the colours web picks', () => {
    expect(promptPalette('Neon alley in Osaka')).toBe(promptPalette('a cyberpunk club'));
    expect(promptPalette('my dog Bruno')).toBe(promptPalette('my dog Bruno'));
  });
});

describe('how long it usually takes', () => {
  it('says nothing until there is something to go by, then goes by the middle one', () => {
    expect(usualSeconds('image:nano')).toBeNull();
    rememberTime('image:nano', 18);
    expect(usualSeconds('image:nano')).toBeNull();
    rememberTime('image:nano', 400);
    rememberTime('image:nano', 22);
    rememberTime('image:nano', 7200);
    expect(usualSeconds('image:nano')).toBe(22);
    expect(usualSeconds('video:kling')).toBeNull();
  });
});

describe('a turn knows when it was made', () => {
  it('from its own id', () => {
    expect(Math.abs(turnStartedAt(newTurnId())! - Date.now())).toBeLessThan(1000);
    expect(turnStartedAt('abc')).toBeNull();
    expect(turnStartedAt(undefined)).toBeNull();
  });
});
