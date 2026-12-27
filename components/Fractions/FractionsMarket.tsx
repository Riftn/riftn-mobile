/**
 * The Market's Fractions tab, with its sections on one row like the NFTs tab
 * next to it: Browse, Create, Sell, My orders and Activity (`view` in the
 * link). Twin of riftn-web components/app/fractions/FractionsMarket.tsx.
 */
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ScenePane } from "../page/PageKit";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlowTabs } from "../ui/GlowTabs";
import CreateNftPanel from "../NftMarket/CreateNftPanel";
import type { FractionListing, MarketSort } from "../../hooks/useFractionMarket";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";
import type { NftTarget } from "../../services/nft-market.service";
import ActivityTab from "./ActivityTab";
import BrowseFractionsTab from "./BrowseFractionsTab";
import PortfolioTab from "./PortfolioTab";

type View_ = "browse" | "create" | "sell" | "mine" | "activity";
const VIEWS: View_[] = ["browse", "create", "sell", "mine", "activity"];
const asView = (v: unknown): View_ => ((VIEWS as unknown[]).includes(v) ? (v as View_) : "browse");

interface Props {
  initialView?: unknown;
  onOpenListing: (listing: FractionListing) => void;
  onOpenNft: (n: NftTarget) => void;
  onOpenPost: (tokenId: string) => void;
  onSignIn: () => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
}

export default function FractionsMarket({ initialView, onOpenListing, onOpenNft, onOpenPost, onSignIn, onSell, onSend }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<View_>(() => asView(initialView));
  const [sort, setSort] = useState<MarketSort>("newest");
  const [chains, setChains] = useState<number[]>([]);
  return (
    <View style={styles.root} testID={`fractions-market-${view}`}>
      <ScenePane pinned style={styles.tabs}>
        <GlowTabs<View_>
          ownPane
          value={view}
          onChange={setView}
          tabs={[
            { id: "browse", label: t("nftMarket.tabBrowse", { defaultValue: "Browse" }) },
            { id: "create", label: t("nftMarket.tabCreate", { defaultValue: "Create" }) },
            { id: "sell", label: t("fractions.marketTabSell", { defaultValue: "Sell" }) },
            { id: "mine", label: t("fractions.marketTabOrders", { defaultValue: "My orders" }) },
            { id: "activity", label: t("fractions.tabActivity", { defaultValue: "Activity" }) },
          ]}
        />
      </ScenePane>
      {view === "browse" ? <BrowseFractionsTab sort={sort} onSort={setSort} chains={chains} onChains={setChains} onOpenListing={onOpenListing} /> : null}
      {view === "create" ? <CreateNftPanel start="fraction" onOpen={onOpenNft} onSignIn={onSignIn} bottomInset={insets.bottom + 120} /> : null}
      {view === "sell" || view === "mine" ? (
        <PortfolioTab key={view} part={view === "sell" ? "sell" : "orders"} onSignIn={onSignIn} onOpenPost={onOpenPost} onSell={onSell} onSend={onSend} />
      ) : null}
      {view === "activity" ? <ActivityTab only="fractions" includePayments={false} onOpenPost={onOpenPost} onOpenNft={onOpenNft} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabs: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
});
