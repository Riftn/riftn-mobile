import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { isNewYear } from '../../libs/newYear';

/** Starts and ends at local midnight, also after the app was asleep. */
export function useNewYear(): boolean {
  const [active, setActive] = useState(() => isNewYear());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const sync = () => {
      clearTimeout(timer);
      const now = new Date();
      setActive(isNewYear(now));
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
