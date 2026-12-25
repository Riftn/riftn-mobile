import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import Icon from '../ui/Icon';
import SmartImage from '../common/SmartImage';
import { KitButton } from '../page/PageKit';
import { useThemeRootStyle } from '../../context/ThemeContext';
import { KeepDarkScope } from '../../libs/jsx/tone';
import { prepareImageForUpload } from '../../libs/assets.util';
import { runWithPermissions } from '../../libs/permissions.util';
import { toastError, toastSuccess } from '../../libs/toast';
import { MAX_CHARACTER_IMAGES, saveCharacter, uploadCharacterImage, type UserCharacter } from '../../services/characters.service';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Create or edit a character: name, looks, photos and who can use it. */
export function CharacterFormSheet({ visible, onClose, editing, wallet, username }: {
  visible: boolean;
  onClose: () => void;
  editing: UserCharacter | null;
  wallet: string;
  username: string | null;
}) {
  const { t } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<UserCharacter['visibility']>('private');
  const [images, setImages] = useState<string[]>([]);
  const [primary, setPrimary] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
    setVisibility(editing?.visibility ?? 'private');
    setImages(editing?.reference_image_urls ?? []);
    setPrimary(editing?.primary_image_url ?? null);
  }, [visible, editing]);

  const cover = primary && images.includes(primary) ? primary : images[0] ?? null;

  const pick = () => runWithPermissions(['photos'], async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_CHARACTER_IMAGES - images.length, quality: 0.9,
    });
    if (result.canceled) return;
    setUploading(true);
    try {
      const ready = await Promise.all(result.assets.slice(0, MAX_CHARACTER_IMAGES - images.length).map(asset => prepareImageForUpload(asset)));
      if (ready.some(asset => (asset.fileSize ?? 0) > MAX_IMAGE_BYTES)) {
        toastError(t('copy.e128de648a98', { defaultValue: 'Each image must be under 8MB' }));
        return;
      }
      const urls = await Promise.all(ready.map(asset => uploadCharacterImage(asset, name || 'draft')));
      setImages(previous => [...previous, ...urls].slice(0, MAX_CHARACTER_IMAGES));
    } catch {
      toastError(t('copy.6efc5d27f30b', { defaultValue: 'Upload failed' }));
    } finally {
      setUploading(false);
    }
  });

  const save = useMutation({
    mutationFn: () => saveCharacter(wallet, username, {
      name: name.trim(), description: description.trim(), reference_image_urls: images, primary_image_url: cover, visibility,
    }, editing?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user-characters'] });
      toastSuccess(editing
        ? t('copy.9b28eeeae8c9', { defaultValue: 'Character updated' })
        : t('copy.2b81be13f577', { defaultValue: 'Character created' }));
      onClose();
    },
    onError: () => toastError(t('copy.2c07997249ab', { defaultValue: 'Failed to save' })),
  });
  const busy = uploading || save.isPending;

  const submit = () => {
    if (!name.trim()) { toastError(t('copy.6a99a6232864', { defaultValue: 'Give your character a name' })); return; }
    if (!images.length) { toastError(t('copy.7b72c9f162cc', { defaultValue: 'Add at least one reference image' })); return; }
    save.mutate();
  };

  const label = (text: string) => <Text style={styles.label}>{text}</Text>;
  const nameLabel = t('copy.dcd1d5223f73', { defaultValue: 'Name' });
  const looksLabel = t('copy.6a5f3874d8ec', { defaultValue: 'Description / persona' });

  return (
    <GlassModal visible={visible} onClose={() => { if (!busy) onClose(); }} presentation="bottom" dragFromContent maxHeight="92%">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SheetScrollView style={rootStyle} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>{editing
            ? t('copy.c2e08169f2db', { defaultValue: 'Edit Character' })
            : t('copy.fd8c3b1965fd', { defaultValue: 'Create Character' })}</Text>

          <View>
            {label(nameLabel)}
            <TextInput value={name} onChangeText={setName} maxLength={60} accessibilityLabel={nameLabel} style={styles.input} />
          </View>

          <View>
            {label(looksLabel)}
            <TextInput value={description} onChangeText={setDescription} multiline maxLength={1000} accessibilityLabel={looksLabel}
              placeholder={t('copy.4437ae0544b7', { defaultValue: '28yo, silver hair, leather jacket, cinematic noir lighting' })}
              placeholderTextColor="#A1A1AA" style={[styles.input, { minHeight: 88, textAlignVertical: 'top' }]} />
          </View>

          <View>
            {label(t('copy.a428fbbe6ad2', { defaultValue: 'Upload 1–6 clear photos: front view, side view, different expressions. More angles = better consistency.' }))}
            <View style={styles.photos}>
              {images.map(url => (
                <View key={url} style={styles.photo}>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: url === cover }}
                    accessibilityLabel={t('copy.f3268949fdec', { defaultValue: 'Set as primary' })} onPress={() => setPrimary(url)}>
                    <SmartImage source={{ uri: url }} recyclingKey={url} contentFit="cover" style={[styles.photo, url === cover && styles.photoPrimary]} />
                  </Pressable>
                  <KeepDarkScope>
                    <Pressable accessibilityRole="button" accessibilityLabel={t('common.delete')} hitSlop={8} disabled={busy}
                      onPress={() => setImages(previous => previous.filter(item => item !== url))} style={styles.photoRemove}>
                      <Icon name="X" size={14} color="#FFFFFF" />
                    </Pressable>
                  </KeepDarkScope>
                </View>
              ))}
              {images.length < MAX_CHARACTER_IMAGES && (
                <Pressable accessibilityRole="button" accessibilityLabel={t('copy.7b72c9f162cc', { defaultValue: 'Add at least one reference image' })} disabled={busy} onPress={() => void pick()} style={[styles.photo, styles.photoAdd]}>
                  {uploading ? <ActivityIndicator color="#A1A1AA" /> : <Icon name="ImagePlus" size={22} color="#A1A1AA" />}
                </Pressable>
              )}
            </View>
          </View>

          <View>
            {label(t('copy.7448611d5f93', { defaultValue: 'Visibility' }))}
            <View style={styles.row}>
              {(['private', 'public'] as const).map(value => (
                <KitButton key={value} style={{ flex: 1 }} variant={visibility === value ? 'primary' : 'quiet'} label={t(`settings.${value}`)} onPress={() => setVisibility(value)} />
              ))}
            </View>
            {visibility === 'private' && <Text style={styles.hint}>{t('copy.f9e5b8d2da95', { defaultValue: 'Only you can reference this character.' })}</Text>}
          </View>

          <View style={styles.row}>
            <KitButton style={{ flex: 1 }} variant="quiet" fit label={t('common.cancel')} disabled={busy} onPress={onClose} />
            <KitButton style={{ flex: 1 }} fit disabled={busy} onPress={submit} label={editing
              ? t('copy.dd0ae7a5cbcf', { defaultValue: 'Save changes' })
              : t('copy.a367a9cea7fc', { defaultValue: 'Create character' })} />
          </View>
        </SheetScrollView>
      </KeyboardAvoidingView>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  body: { padding: 18, gap: 16, paddingBottom: 30 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  label: { color: '#D4D4D8', fontSize: 13, lineHeight: 18, marginBottom: 6 },
  hint: { color: '#A1A1AA', fontSize: 12, marginTop: 6 },
  input: { color: '#FFFFFF', fontSize: 15, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.06)' },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { width: 88, height: 88, borderRadius: 10 },
  photoPrimary: { borderWidth: 2, borderColor: '#FFFFFF' },
  photoAdd: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.24)' },
  photoRemove: { position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)' },
  row: { flexDirection: 'row', gap: 8 },
});
