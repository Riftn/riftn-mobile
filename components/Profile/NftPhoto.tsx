import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View, Text, TextInput, TouchableOpacity } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useCollectedNfts } from '../../hooks/useCollectedNfts';
import { type CollectedNft, isSpamNft, holding } from '../../services/nft-market.service';
import { resizeAndCompress, AVATAR_UPLOAD_SIDE } from '../../libs/assets.util';

const label = (n: CollectedNft) => [n.collectionName, n.name, '#' + n.tokenId].filter(Boolean).join(' ');
const key = (n: CollectedNft) => [n.chainId, n.contract, n.tokenId].join(':');

// Pass the selected asset alongside the image only after confirmation.
export function NftPhoto({ address, onSave }: { address: string; onSave: (photo: string, asset: CollectedNft) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, select] = useState<CollectedNft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, [address]);
  const q = useCollectedNfts(address, open);
  const items = q.hidden ? [] : q.items.filter(n => !isSpamNft(n) && Number(n.balance) > 0 &&
    /^https:\/\//i.test(n.image ?? '') && label(n).toLowerCase().includes(search.trim().toLowerCase()));
  const cancel = () => {
    request.current++;
    setBusy(false);
    setError(false);
    setOpen(false);
    setSearch('');
    select(undefined);
  };
  const save = async () => {
    if (!selected?.image || busy || !items.some(n => key(n) === key(selected))) return;
    const id = ++request.current;
    setBusy(true);
    setError(false);
    try {
      if (await holding(address.toLowerCase(), selected) <= 0n || !FileSystem.cacheDirectory) throw new Error();
      if (id !== request.current) return;
      const path = FileSystem.cacheDirectory + 'avatar-' + Date.now() + '.jpg';
      let kept = false;
      try {
        const image = await FileSystem.downloadAsync(selected.image, path);
        if (image.status !== 200 || id !== request.current) throw new Error();
        const info = await FileSystem.getInfoAsync(path);
        if (!info.exists || info.size > 5 * 1024 * 1024) throw new Error();
        const photo = await resizeAndCompress(path, { width: AVATAR_UPLOAD_SIDE, height: AVATAR_UPLOAD_SIDE, compress: 0.9, format: 'jpeg' });
        if (id !== request.current) {
          if (photo !== path) await FileSystem.deleteAsync(photo, { idempotent: true });
          return;
        }
        kept = photo === path;
        onSave(photo, selected);
      } finally {
        if (!kept) void FileSystem.deleteAsync(path, { idempotent: true }).catch(() => undefined);
      }
      cancel();
    } catch {
      if (id === request.current) { setError(true); setBusy(false); }
    }
  };
  const title = t('profileImage.nftPhoto', 'Use NFT as profile picture');
  const message = error || q.isError ? t('settings.avatarUpdateFailed') : q.isFetching ? t('common.loading', 'Loading…') :
    !items.length ? t('profileImage.noArtwork', 'No matching artwork') : '';
  const action = (text: string, press: () => void, disabled = false) => (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={press} className="p-3">
      <Text className="text-white">{text}</Text>
    </TouchableOpacity>
  );
  if (!open) return action(title, () => setOpen(true));
  return <View className="items-center w-full">
    {selected ? <Image source={{ uri: selected.image! }} accessibilityLabel={label(selected)} style={{ width: 112, height: 112, borderRadius: 56 }} /> : <>
      <TextInput value={search} onChangeText={setSearch} accessibilityLabel={title} placeholder={t('common.search', 'Search')} className="text-white w-full p-3" />
      <View className="flex-row flex-wrap w-full">
        {items.map(n => <TouchableOpacity accessibilityRole="button" key={key(n)} onPress={() => select(n)} style={{ width: '33%', padding: 4 }}>
          <Image source={{ uri: n.image! }} style={{ aspectRatio: 1, width: '100%', borderRadius: 8 }} />
          <Text className="text-white text-xs" numberOfLines={1}>{label(n)}</Text>
        </TouchableOpacity>)}
      </View>
      {q.hasNextPage && action(t('common.loadMore', 'Load more'), () => void q.fetchNextPage(), q.isFetching)}
    </>}
    {!!message && <Text className="text-white">{message}</Text>}
    <View className="flex-row flex-wrap">
      {action(t('common.cancel'), cancel)}
      {selected && action(t('common.save'), save, busy)}
    </View>
  </View>;
}
