import React from 'react';
import type { RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Focusable } from '../components/Focusable';
import { ErrorState, Loading } from '../components/States';
import { ThemeBackdrop } from '../components/ThemeBackdrop';
import { Txt } from '../components/Txt';
import env from '../config/env';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { getLanguage, t } from '../lib/i18n';
import { parsePolicy, policySections, type PolicyBlock } from '../lib/policy';

/** The policy as riftn.com shows it, so the TV never keeps an old copy. */
async function getPolicy(document: 'privacy' | 'guidelines', lang: string): Promise<PolicyBlock[][]> {
  const res = await fetch(`${env.APP_ORIGIN}/docs/${document}${lang === 'en' ? '' : `?hl=${lang}`}`);
  const sections = res.ok ? policySections(parsePolicy(await res.text())) : [];
  if (!sections.length) throw new Error();
  return sections;
}

export function PrivacyScreen({ route }: { route: RouteProp<RootStackParamList, 'Privacy'> }) {
  const document = route.params?.document === 'guidelines' ? 'guidelines' : 'privacy';
  const lang = getLanguage();
  const policy = useQuery({ queryKey: [document, lang], queryFn: () => getPolicy(document, lang), staleTime: 60 * 60 * 1000 });

  return (
    <View style={styles.root}>
      <ThemeBackdrop />
      {policy.isLoading ? (
        <Loading />
      ) : !policy.data ? (
        <ErrorState
          detail={document === 'guidelines'
            ? t('Read them at riftn.com/docs/guidelines')
            : policy.error?.message || t('Read it at riftn.com/docs/privacy')}
          onRetry={() => void policy.refetch()}
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.page}>
          {policy.data.map((section, index) => (
            <Focusable key={index} autoFocus={index === 0} alignContent scaleOnFocus={false} borderRadius={radius.md}>
              <View style={styles.section}>
                {section.map((block, i) => (
                  <Block key={i} {...block} />
                ))}
              </View>
            </Focusable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function Block({ kind, text }: PolicyBlock) {
  if (kind === 'title') return <Txt variant="title">{text}</Txt>;
  if (kind === 'heading') return <Txt variant="rail">{text}</Txt>;
  if (kind === 'text') return <Txt variant="body" color={colors.neutrals[300]}>{text}</Txt>;
  return (
    <View style={styles.item}>
      <Txt variant="body" color={colors.neutrals[300]}>•</Txt>
      <Txt variant="body" color={colors.neutrals[300]} style={styles.itemText}>{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  page: {
    width: '100%',
    maxWidth: s(860),
    alignSelf: 'center',
    paddingVertical: OVERSCAN.y,
    gap: spacing.sm,
  },
  section: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  item: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  itemText: {
    flex: 1,
  },
});
