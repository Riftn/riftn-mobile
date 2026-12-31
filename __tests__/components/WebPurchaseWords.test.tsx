import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

let mockAllowed = true;
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Text: 'Text', StyleSheet: { flatten: (style: unknown) => Object.assign({}, ...[style].flat(9).filter(Boolean)) }, Linking: { openURL: jest.fn(async () => true) } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/page/PageKit', () => ({ KitButton: 'KitButton' }));
jest.mock('../../config/storefront', () => ({
  IS_APP_STORE_BUILD: true,
  iosWebPurchaseLinkAllowed: () => mockAllowed,
  usePurchaseOfferVisible: () => mockAllowed,
  useWebPurchaseLinkAllowed: () => mockAllowed,
}));

import { WebPurchaseWords } from '../../components/common/WebPurchaseLink';

it('opens the same page in the browser where Apple allows it', () => {
  mockAllowed = true;
  const view = render(<WebPurchaseWords path="/app/post/9" />);
  fireEvent.press(view.getByText('storefront.continueOnWeb'));
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/\/app\/post\/9$/));
});

it('draws nothing anywhere else', () => {
  mockAllowed = false;
  expect(render(<WebPurchaseWords path="/app/post/9" />).toJSON()).toBeNull();
});
