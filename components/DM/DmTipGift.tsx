import React, { useEffect, useRef, useState } from "react";
import { Dimensions, View } from "react-native";
import { tierFromAmount } from "../../config/gift-tiers";
import { dmTipGem, dmTipSize, flyGiftToPost, measureGem, postGiftComing, takeDmTipFlight } from "../../libs/post-gifts";
import { TipGemIcon } from "../Home/TipGemIcon";

interface DmTipGiftProps {
  messageId: string;
  conversationId: string;
  amount: number;
  symbol?: string | null;
  createdAt: string;
  mine: boolean;
  pending?: boolean;
  size: number;
}

/**
 * The gift a private tip bought, beside its amount. The sender's own flies in
 * the way it does in Public Chat, the other person's takes the landing bounce,
 * and older tips simply show it.
 */
export function DmTipGift({ messageId, conversationId, amount, symbol, createdAt, mine, pending = false, size }: DmTipGiftProps) {
  const gift = tierFromAmount(dmTipSize(amount, symbol)).key;
  const gemId = dmTipGem(messageId);
  const gem = useRef<View | null>(null);
  const here = useRef(true);
  const [flying, setFlying] = useState(false);
  const [burst, setBurst] = useState(() => (!mine && Date.now() - new Date(createdAt).getTime() < 15_000 ? 1 : 0));
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  // The flight's layer gets itself ready while the tip is being paid.
  useEffect(() => { if (mine && pending) postGiftComing(); }, [mine, pending]);

  useEffect(() => {
    if (!mine || pending || !takeDmTipFlight(conversationId, amount, createdAt)) return;
    const land = () => {
      if (!here.current) return;
      setFlying(false);
      setBurst(1);
    };
    setFlying(true);
    const measure = measureGem(() => gem.current);
    void measure().then((box) => {
      // Scrolled out of sight: nothing to fly to.
      if (!box || box.y < 0 || box.y + box.height > Dimensions.get("window").height) return land();
      flyGiftToPost(gemId, gift, { measure, light: false }, land);
    });
  }, [mine, pending, conversationId, amount, createdAt, gemId, gift]);

  return (
    <View ref={gem} collapsable={false}>
      <TipGemIcon tipped burstKey={burst} gift={flying || pending ? undefined : gift} size={size} color="#F4F4F5" />
    </View>
  );
}
