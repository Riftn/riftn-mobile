import { useEffect, useRef } from 'react';
import { closeApp } from './samsung';
import { onBack, setRootBack } from './remote.web';

/** The Samsung build's side of remoteKeys.ts. */
export const BackHandler = {
  addEventListener: (_event: 'hardwareBackPress', handler: () => boolean | null | undefined) => onBack(handler),
  exitApp: closeApp,
};

export function preferredFocus(on: boolean | undefined): object {
  return on ? { dataSet: { tvFocus: '1' } } : {};
}

export const asideProps: object = { dataSet: { tvAside: '1' } };

export function useRootBack(goBack: () => boolean): void {
  const latest = useRef(goBack);
  latest.current = goBack;
  useEffect(() => {
    setRootBack(() => latest.current());
    return () => setRootBack(null);
  }, []);
}
