import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * MakeOfferSheet
 * ==============
 * Name a price for a handle somebody else is wearing.
 *
 * Reached from the "somebody holds this" banner in Browse, which is the exact
 * moment the want exists: you searched for a name, it is taken, and its owner
 * never listed it. Before this there was nothing to do at that point but close
 * the app.
 *
 * The amount is **dollars**, not tokens. The marketplace prices everything in
 * fixed dollars and converts at checkout, and an offer denominated in DHB
 * would quietly be worth something different by the time it was answered.
 * The token equivalent is shown underneath, as information.
 *
 * The line this sheet must not lose is the one about nothing being spent. An
 * offer moves no money and locks no balance, and a reader who thinks otherwise
 * will not make one.
 */
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
} from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { useUsernameMarketConfig } from "../../hooks/useUsernameMarket";
import { useCreateUsernameOffer } from "../../hooks/useUsernameOffers";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { KitButton } from "../page/PageKit";
import { ButtonLoader } from "../DeHubLoader";

interface Props {
  /** The handle being bid for, without the @. */
  username: string | null;
  visible: boolean;
  onClose: () => void;
  isAuthed: boolean;
  onSignIn: () => void;
}

const MakeOfferSheet: React.FC<Props> = ({ username, visible, onClose, isAuthed, onSignIn }) => {
  const { t } = useTranslation();
  const { data: config } = useUsernameMarketConfig();
  const createOffer = useCreateUsernameOffer();

  const [amount, setAmount] = useSurfaceDraft("components/Usernames/MakeOfferSheet.tsx:amount", "");
  const [message, setMessage] = useSurfaceDraft("components/Usernames/MakeOfferSheet.tsx:message", "");

  const priceUsd = Number(amount);
  const valid =
    Number.isFinite(priceUsd) &&
    priceUsd >= (config?.minPriceUsd ?? 1) &&
    priceUsd <= (config?.maxPriceUsd ?? Number.MAX_SAFE_INTEGER) &&
    Math.abs(priceUsd * 100 - Math.round(priceUsd * 100)) < 0.000001;

  // What the typed figure is worth in tokens right now. Shown, never sent.
  const offerDhb = valid && config?.dhbUsdPeg ? Math.ceil(priceUsd / config.dhbUsdPeg) : null;

  const submit = () => {
    if (!username || !valid) return;
    // The sheet closes on success only. A refusal — a price out of bounds, a
    // handle whose owner has since renamed — leaves the amount where it was
    // typed, next to the toast saying why.
    createOffer.mutate(
      { username, priceUsd, message: message.trim() || undefined },
      {
        onSuccess: () => {
          setAmount.complete(amount, "");
          setMessage.complete(message, "");
          onClose();
        },
      },
    );
  };

  return (
    // GlassModal lifts the sheet over the keyboard on Android too (the old
    // KeyboardAvoidingView only did so on iOS) and lets it be swiped away.
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
        <View style={styles.sheet}>
          <View style={styles.grabber} />

          <View style={styles.head}>
            <Text style={styles.title}>
              {t("profile.makeOffer", { handle: username ? `@${username}` : "" })}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
              <Icon name="X" size={18} color="#A1A1AA" />
            </Pressable>
          </View>

          <View style={styles.inputRow}>
            <Text style={styles.inputPrefix}>$</Text>
            <TextInput
              value={amount}
              onChangeText={(v) => setAmount(sanitizeAmountInput(v, 2))}
              placeholder="0"
              placeholderTextColor="#8B8D90"
              keyboardType="decimal-pad"
              style={styles.inputInline}
            />
            <Text style={styles.inputSuffix}>USD</Text>
          </View>

          {offerDhb !== null && (
            <View style={styles.equivalent}>
              <DhbCoin size={12} />
              <Text style={styles.hint}>
                {t("profile.offerWorthNow", {
                  amount: offerDhb.toLocaleString(undefined, { maximumFractionDigits: 0 }),
                })}
              </Text>
            </View>
          )}

          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder={t("profile.offerNotePlaceholder")}
            placeholderTextColor="#8B8D90"
            maxLength={280}
            style={styles.input}
          />

          {/* The most important line in the sheet. Nothing is spent here. */}
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{t("profile.offerCommitsNothing")}</Text>
          </View>

          {isAuthed ? (
            <KitButton
              label={t("profile.submitOffer")}
              icon={createOffer.isPending ? <ButtonLoader /> : undefined}
              onPress={submit}
              disabled={!valid || createOffer.isPending}
            />
          ) : (
            <KitButton label={t("usernames.signIn")} onPress={onSignIn} />
          )}
        </View>
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 12,
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.18)",
    marginBottom: 6,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 18, fontWeight: "700" },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  inputPrefix: { color: "#A1A1AA", fontSize: 15 },
  inputSuffix: { color: "#808089", fontSize: 12, fontWeight: "600" },
  inputInline: { flex: 1, color: "#FFFFFF", fontSize: 15, paddingVertical: 12, paddingHorizontal: 6 },
  input: {
    color: "#FFFFFF",
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  equivalent: { flexDirection: "row", alignItems: "center", gap: 6 },
  hint: { color: "#808089", fontSize: 11.5 },

  notice: {  },
  noticeText: { color: "#D4D4D8", fontSize: 11.5, lineHeight: 17 },

  // The accent is near-white; its foreground has to be the near-black.
});

export default MakeOfferSheet;
