import React from 'react';
import { Image, ImageBackground, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import PrimaryButton from '../components/ui/PrimaryButton';
import { KeepDarkScope } from '../libs/jsx/tone';
import { useMaintenanceStatus } from '../hooks/useMaintenanceStatus';
import { ScreenNames } from '../navigation/ScreenNames';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type Props = { checking?: boolean; failed?: boolean; onRetry: () => void };

export function MaintenanceScreen({ checking = false, failed = false, onRetry }: Props) {
  const { t } = useTranslation();
  return <ImageBackground source={require('../assets/maintenance/background.jpg')} style={styles.page} imageStyle={styles.fill} resizeMode="cover">
    <StatusBar barStyle="light-content" backgroundColor="#050505" />
    <KeepDarkScope>
    <SafeAreaView style={styles.shade}>
      <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <View style={styles.header}>
          <Image source={require('../assets/login-stack/wordmark.png')} style={styles.logo} resizeMode="contain" accessibilityLabel={t('maintenance.brand')} />
        </View>
        <View style={styles.main}>
          <Image source={require('../assets/maintenance/clock.png')} style={styles.clock} resizeMode="contain" accessible={false} />
          <Text accessibilityRole="header" style={styles.title}>{t('maintenance.title')}</Text>
          <Text style={styles.description}>{t('maintenance.description')}</Text>
          <PrimaryButton neutral="fixed" title={t(checking ? 'maintenance.checking' : 'maintenance.retry')} disabled={checking} onPress={onRetry} style={styles.button} />
          <Text accessibilityLiveRegion="polite" style={styles.feedback}>{failed ? t('maintenance.checkFailed') : ''}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
    </KeepDarkScope>
  </ImageBackground>;
}

/** Reachable at /maintenance without changing the platform-wide switch. */
export default function MaintenancePreviewScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { checking, failed, check } = useMaintenanceStatus();
  return <MaintenanceScreen checking={checking} failed={failed} onRetry={() => {
    void check().then(status => { if (status && !status.enabled) navigation.navigate(ScreenNames.App); });
  }} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050505' },
  fill: { width: '100%', height: '100%' },
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' },
  content: { flexGrow: 1, padding: 24, width: '100%', maxWidth: 700, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 18 },
  logo: { width: 92, height: 27 },
  main: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 36 },
  clock: { width: 155, height: 164, marginBottom: 28 },
  title: { color: '#FFFFFF', fontSize: 44, lineHeight: 48, fontFamily: 'Manrope_600SemiBold', letterSpacing: -1.8, textAlign: 'center', maxWidth: 330, marginBottom: 24 },
  description: { color: '#AAAAAA', fontSize: 15, lineHeight: 26, textAlign: 'center', maxWidth: 350, marginBottom: 28 },
  button: { minWidth: 140, minHeight: 44, justifyContent: 'center', borderRadius: 10 },
  feedback: { color: '#BBBBBB', fontSize: 12, textAlign: 'center', minHeight: 18, marginTop: 16 },
});
