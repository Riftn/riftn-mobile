import React, { useState, type ComponentProps } from "react";
import { useNavigation } from "@react-navigation/native";
import BuyFractionSheet from "../Fractions/BuyFractionSheet";
import MakeOfferSheet from "../Fractions/MakeOfferSheet";
import { ScreenNames } from "../../navigation/ScreenNames";
import { DEFAULT_FRACTION_CHAIN, type FractionListing } from "../../hooks/useFractionMarket";

/** What the trolley opens: buy, or make an offer instead. */
export default function PostShopSheets({ buying, onClose }: { buying: FractionListing | null; onClose: () => void }) {
  const navigation = useNavigation<any>();
  const [offering, setOffering] = useState<ComponentProps<typeof MakeOfferSheet>["target"]>(null);
  return (
    <>
      <BuyFractionSheet
        listing={buying}
        onClose={onClose}
        onSignIn={() => { onClose(); navigation.navigate(ScreenNames.SignIn); }}
        onMakeOffer={(l) => {
          onClose();
          setOffering({
            tokenId: l.token_id,
            chainId: l.chain_id || DEFAULT_FRACTION_CHAIN,
            targetSeller: l.seller_address,
            listingId: l.id,
            title: l.post_title,
          });
        }}
      />
      <MakeOfferSheet target={offering} onClose={() => setOffering(null)} />
    </>
  );
}
