/** The large picture on the Stores screen: the newest product from each store. */
import React, { useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { storageImageSource } from "../../libs/cdnImage";
import { featuredListings, listingPhoto } from "../../libs/store-front";
import type { StoreListing } from "../../hooks/useStores";
import { ShowArtwork, ShowHero, ShowHeroButton, ShowHeroText, ShowHeroTitle } from "../page/Showroom";
import { listingPrice } from "./ListingTile";

type Props = {
  listings: StoreListing[];
  width: number;
  onOpen: (listing: StoreListing) => void;
  buttonLabel: string;
  /** Left out where people can only look around. */
  onOpenStore?: () => void;
};

export default function StoreFront({ listings, width, onOpen, buttonLabel, onOpenStore }: Props) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<readonly string[]>([]);
  const featured = featuredListings(listings).filter((listing) => !broken.includes(listing.id));
  if (!featured.length && !onOpenStore) return null;
  const slides = featured.map((listing) => ({
    id: listing.id,
    picture: storageImageSource(listingPhoto(listing) as string, width),
    content: (
      <>
        {listing.stores?.name ? <ShowHeroText lines={1}>{t("stores.newFrom", { store: listing.stores.name })}</ShowHeroText> : null}
        <ShowHeroTitle>{listing.title}</ShowHeroTitle>
        <Text style={{ color: "#FFFFFF", fontSize: 20, lineHeight: 26, fontWeight: "700" }}>{listingPrice(listing, t("stores.fromPrice", "From"))}</Text>
        <ShowHeroButton label={buttonLabel} onPress={() => onOpen(listing)} />
      </>
    ),
  }));
  return (
    <ShowHero
      label={t("screens.stores")}
      onBroken={(id) => setBroken((ids) => [...ids, id])}
      slides={slides.length || !onOpenStore ? slides : [{
        id: "open-a-store",
        cover: <ShowArtwork art="16" />,
        content: (
          <>
            <ShowHeroTitle>{t("stores.openStore")}</ShowHeroTitle>
            <ShowHeroText>{t("stores.openStoreHint")}</ShowHeroText>
            <ShowHeroButton label={t("stores.openStore")} onPress={onOpenStore} />
          </>
        ),
      }]}
    />
  );
}
