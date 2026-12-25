/**
 * The file under a post: what it is, and one button. The price until it is
 * yours, Download after. The server is asked again on every download, so what
 * this row believes never opens anything by itself.
 */
import React, { useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { CoinAmount, TokenText } from "../common/TokenAmount";
import { FilesSheet } from "../files/FilesParts";
import { KitButton, useKitColors } from "../page/PageKit";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useAuthState, useUser } from "../../context/AuthContext";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { saveWithCare } from "../../libs/file-safety";
import { formatCount } from "../../libs/format-count";
import { toastError, toastSuccess } from "../../libs/toast";
import { tokenSlot } from "../../libs/token-label";
import { ScreenNames } from "../../navigation/ScreenNames";
import { postFileKey, postFilesApi, type PostFile, type PostFileState } from "../../services/post-files.service";
import { FileButton, FileFace } from "./FileParts";

const statusOf = (err: unknown) => (err as { status?: number } | null)?.status;

export default function PostFileCard({ tokenId, file, isOwnPost }: { tokenId?: number | string | null; file: PostFile; isOwnPost?: boolean }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const viewer = user?.walletAddress || user?.address;
  const openSignIn = useOpenSignIn();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const id = String(tokenId ?? "");
  // A preview, or a post still on its way, has no number yet.
  const real = Number(id) > 0;
  const key = postFileKey(id, viewer);
  const { data } = useQuery({ queryKey: key, queryFn: () => postFilesApi.state(id), enabled: real, staleTime: 5 * 60_000, retry: false, refetchInterval: (q) => (q.state.data?.safety?.state === "checking" ? 15_000 : false) });
  const price = file.price || 0;
  const owned = data?.owned ?? (!price || (real && !!isOwnPost));
  const blocked = data?.safety?.state === "blocked";
  const gone = data?.available === false;

  const save = async () => {
    if (!isSignedIn) { openSignIn(); return; }
    if (busy || !real) return;
    setBusy(true);
    try {
      const { url } = await postFilesApi.download(id);
      await Linking.openURL(url);
    } catch (err) {
      const status = statusOf(err);
      if (status === 410) queryClient.setQueryData<PostFileState>(key, (old) => old && { ...old, available: false });
      // Not bought after all (another account, say): show the price again.
      else if (status === 402 || status === 423) void queryClient.invalidateQueries({ queryKey: key });
      toastError(t(status === 410 ? "postFile.gone" : status === 423 ? "safety.fileBlocked" : status === 425 ? "safety.fileStillChecking" : "postFile.downloadFailed"));
    } finally {
      setBusy(false);
    }
  };

  /** Somebody else's file: say what we know about it first. */
  const download = () => {
    if (data?.mine || isOwnPost) { void save(); return; }
    if (!isSignedIn) { openSignIn(); return; }
    if (busy || !real) return;
    saveWithCare({ name: file.name, check: data?.safety ?? null, reportTarget: `post:${id}`, postId: id, save: () => void save() });
  };

  const bought = () => {
    queryClient.setQueryData<PostFileState>(key, { price, mine: false, available: true, ...data, owned: true });
    setBuying(false);
    // The buying sheet leaves first; iOS shows no sheet over one that is closing.
    setTimeout(download, 450);
  };

  const note = data?.mine
    ? data.sold ? t("postFile.sold", { n: formatCount(data.sold) }) : undefined
    : blocked ? t("safety.fileBlocked")
    : gone && owned ? t("postFile.gone") : undefined;

  return (
    <View style={[styles.row, { borderColor: c.hairline }]} testID="post-file">
      <FileFace name={file.name} size={file.size} kind={file.kind} note={note} />
      {blocked && !data?.mine ? (
        <FileButton label={t("safety.fileWhy")} onPress={download}>
          {(ink) => <Text style={[styles.buttonText, { color: ink }]}>{t("safety.fileWhy")}</Text>}
        </FileButton>
      ) : gone && !owned ? (
        <Text style={styles.gone}>{t("postFile.gone")}</Text>
      ) : owned ? (
        <FileButton label={t("postFile.downloadName", { name: file.name })} disabled={busy || gone} onPress={download}>
          {(ink) => (
            <>
              {busy ? <ActivityIndicator size="small" color={ink} /> : <Icon name="Download" size={16} color={ink} />}
              {price > 0 && data?.mine
                ? <CoinAmount amount={price.toLocaleString()} size={14} style={[styles.buttonText, { color: ink }] as never} />
                : <Text style={[styles.buttonText, { color: ink }]}>{t("postFile.download")}</Text>}
            </>
          )}
        </FileButton>
      ) : TOKEN_SPENDING_ENABLED ? (
        <FileButton primary label={t("postFile.buyName", { name: file.name })} onPress={() => { if (real) setBuying(true); }}>
          {(ink) => <CoinAmount amount={price.toLocaleString()} size={15} style={[styles.buttonText, { color: ink }] as never} />}
        </FileButton>
      ) : null}
      {buying ? <BuyFileSheet tokenId={id} file={file} onClose={() => setBuying(false)} onBought={bought} /> : null}
    </View>
  );
}

/** Pay for a file with tokens. One tap pays; the server keys the payment by person and post, so a second tap never pays twice. */
function BuyFileSheet({ tokenId, file, onClose, onBought }: { tokenId: string; file: PostFile; onClose: () => void; onBought: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const { data: tokens } = useAppTokens();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const balance = tokens ? Number(tokens.balance) : null;
  const short = refused || (balance !== null && balance < file.price);

  const pay = async () => {
    if (!isSignedIn) { onClose(); openSignIn(); return; }
    if (busy) return;
    setBusy(true);
    try {
      await postFilesApi.buy(tokenId);
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      onBought();
      toastSuccess(t("postFile.bought"));
    } catch (err) {
      const status = statusOf(err);
      if (status === 402) setRefused(true);
      else if (status === 410) toastError(t("postFile.gone"));
      else if (status === 423) toastError(t("safety.fileBlocked"));
      else if (status === 425) toastError(t("safety.fileStillChecking"));
      // An answer that got lost may still have paid; trying again is safe and says so.
      else toastError(t("postFile.buyFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FilesSheet visible onClose={() => { if (!busy) onClose(); }} title={t("postFile.buyTitle")} subtitle={t("postFile.buyBody")}>
      <View style={styles.face}><FileFace name={file.name} size={file.size} kind={file.kind} /></View>
      {isSignedIn && balance !== null ? (
        <View style={styles.balance}>
          <Text style={styles.gone}>{t("postFile.balance")}</Text>
          <CoinAmount amount={balance.toLocaleString(undefined, { maximumFractionDigits: 2 })} size={13} style={styles.balanceText} />
        </View>
      ) : null}
      {isSignedIn && short ? (
        <>
          <Text style={styles.short}>{t("postFile.short")}</Text>
          <KitButton label={t("postFile.getTokens")} style={{ marginTop: 12 }} onPress={() => { onClose(); navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" }); }} />
        </>
      ) : (
        <FileButton primary disabled={busy} style={{ marginTop: 16 }} label={isSignedIn ? t("postFile.buyName", { name: file.name }) : t("postFile.signIn")} onPress={() => void pay()}>
          {(ink) => (
            <>
              {busy ? <ActivityIndicator size="small" color={ink} /> : null}
              <Text style={[styles.buttonText, { color: ink }]}>
                {isSignedIn
                  ? <TokenText size={15} text={t("postFile.buyFor", { price: file.price.toLocaleString(), coin: tokenSlot() })} />
                  : t("postFile.signIn")}
              </Text>
            </>
          )}
        </FileButton>
      )}
    </FilesSheet>
  );
}

const styles = StyleSheet.create({
  row: { marginTop: 12, minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 11 },
  gone: { color: "rgba(255,255,255,0.7)", fontSize: 13 },
  buttonText: { fontSize: 14, fontWeight: "600" },
  face: { flexDirection: "row", alignItems: "center", gap: 12 },
  balance: { marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  balanceText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  short: { marginTop: 12, color: "#FFFFFF", fontSize: 13, lineHeight: 18 },
});
