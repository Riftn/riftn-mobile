/**
 * Riftn Poker, the app half of riftn.com/arcade/poker: the rooms and, with
 * `table`, one table. Free chips only: nothing here is bought, sold or won, and
 * nothing touches Tokens. The server deals (riftn-backend src/games/poker); the
 * hand ranks and the shuffle everyone can check are in libs/poker, under MIT.
 */
import React, { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import ScreenHeader from '../components/ScreenHeader';
import PokerLobby from '../components/games/poker/PokerLobby';
import PokerTableView from '../components/games/poker/PokerTableView';
import { useUser } from '../context/AuthContext';
import { TAB_BAR_CONTENT_INSET } from '../navigation/tabBarLayout';
import { ScreenNames } from '../navigation/ScreenNames';

export default function PokerScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const tableId: string | undefined = useRoute<any>().params?.table;
  const insets = useSafeAreaInsets();
  const user = useUser();
  const wallet = user?.walletAddress?.toLowerCase() ?? null;
  const open = useCallback((id: string) => navigation.push(ScreenNames.Poker, { table: id }), [navigation]);

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      {tableId ? <PokerTableView key={tableId} id={tableId} wallet={wallet} /> : (
        <>
          <ScreenHeader title={t('games.poker.title')} subtitle={t('games.poker.intro')} icon="arcade" />
          <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}>
            <PokerLobby wallet={wallet} onOpen={open} />
          </ScrollView>
        </>
      )}
    </View>
  );
}
