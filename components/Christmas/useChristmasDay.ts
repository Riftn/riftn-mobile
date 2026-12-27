import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { isChristmasDay } from '../../libs/christmasIntro';

/** Switch in place at local midnight and recheck after a suspended session. */
export function useChristmasDay(): boolean {
  const [active, setActive] = useState(() => isChristmasDay());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = new Date();
      setActive(isChristmasDay(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(sync, midnight.getTime() - now.getTime());
    };
    sync();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') sync();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  return active;
}
