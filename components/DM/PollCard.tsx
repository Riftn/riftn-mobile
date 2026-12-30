import { pollHasEnded, pollVotePercent, pollOptionWins } from '../../libs/pollResults';
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
import { formatPostDate, parsePostTimestamp } from "../../i18n/post-timestamp";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { usePoll, useVoteOnPoll, useRemovePollVote, useClosePoll } from "../../hooks/usePolls";
import { useUser } from "../../context/AuthContext";
import { usePollTranslation } from "../../hooks/usePollTranslation";
import { ConfirmTick } from "../ui/ConfirmTick";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { LookGlow } from "../Home/ImmersiveLooks";
import { haptic } from "../../libs/haptics";

interface PollCardProps {
  tokenId: number;
  pollOwnerAddress?: string;
  /** Translate the question and options into the reader's language. Off for private (direct message) polls. */
  autoTranslate?: boolean;
  /** Whether the post around the poll is showing its translation; the poll follows it. */
  postTranslated?: boolean;
  /**
   * 'shorts' is the full-screen Shorts slide: no box, a big question and one
   * full-width vote button per answer that fills with its share once results show.
   */
  variant?: "card" | "shorts";
  /** Told once the lookup knows whether the post has a poll. */
  onPollState?: (hasPoll: boolean, question?: string) => void;
  /** Immersive: one big question over this picture's glow, edge to edge or in its column. */
  glow?: { uri?: string; edge: boolean };
}

const PollCard: React.FC<PollCardProps> = (props) => {
  const user = useUser();
  const myAddress = (user?.walletAddress || user?.address || "").toLowerCase();
  return <PollCardForViewer key={`${myAddress}:${props.tokenId}`} {...props} myAddress={myAddress} />;
};

const PollCardForViewer: React.FC<PollCardProps & { myAddress: string }> = ({ tokenId, pollOwnerAddress, autoTranslate = true, postTranslated, myAddress, variant = "card", onPollState, glow }) => {
  const { t, i18n } = useTranslation();
  const { poll, loading, refetch } = usePoll(tokenId);
  const { vote, loading: voting } = useVoteOnPoll();
  const { removeVote, loading: removing } = useRemovePollVote();
  const { closePoll, loading: closing } = useClosePoll();
  const translatedPoll = usePollTranslation(tokenId, poll?.question, poll?.options, autoTranslate && !!poll, postTranslated);

  const [cheer, setCheer] = useState(0);
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([]);
  const [localVotedIndexes, setLocalVotedIndexes] = useState<number[] | null>(null);
  const [localVoteCounts, setLocalVoteCounts] = useState<Record<number, number> | null>(null);

  const isOwner = !!(myAddress && pollOwnerAddress?.toLowerCase() === myAddress);
  const hasPoll = loading ? null : !!poll;
  useEffect(() => {
    if (hasPoll !== null) onPollState?.(hasPoll, poll?.question);
  }, [hasPoll, poll?.question, onPollState]);
  const shorts = variant === "shorts";

  // No skeleton while loading. Most posts have no poll, and a 120px block that
  // collapses to nothing once the lookup answers moved every card below it —
  // one scroll correction per card, mid-fling. A real poll grows the card once.
  if (loading || !poll) return null;

  // A poll whose end time has passed is over even while the stored isActive
  // flag still says true — only "Close" flips that flag. Treating it as open
  // showed a vote option the server then rejected as expired.
  const isEnded = pollHasEnded(poll);
  const isOpen = !isEnded;
  const hasVoted = localVotedIndexes !== null || !!poll.userVote;
  // The poll's creator always sees how it is going (a creator asking their
  // audience often doesn't vote). Everyone else sees results once they've
  // voted, and everyone once the poll is over.
  const showResults = hasVoted || isEnded || isOwner;
  const votedIndexes = localVotedIndexes ?? poll.userVote?.optionIndexes ?? [];

  const getCount = (index: number) => {
    if (localVoteCounts !== null) return localVoteCounts[index] ?? 0;
    return poll.options.find((o) => o.index === index)?.voteCount ?? 0;
  };
  const totalVotes =
    localVoteCounts !== null
      ? Object.values(localVoteCounts).reduce((a, b) => a + b, 0)
      : poll.totalVotes;

  const getBarWidth = (index: number) => {
    return pollVotePercent(getCount(index), totalVotes);
  };

  const topCount = Math.max(0, ...poll.options.map((o) => getCount(o.index)));
  const isWinner = (index: number) => pollOptionWins(getCount(index), topCount, isEnded);

  const applyOptimisticVote = (indexes: number[]) => {
    haptic.tap();
    setCheer((taps) => taps + 1);
    const counts: Record<number, number> = {};
    poll.options.forEach((o) => {
      counts[o.index] = o.voteCount ?? 0;
    });
    indexes.forEach((idx) => {
      counts[idx] = (counts[idx] ?? 0) + 1;
    });
    setLocalVotedIndexes(indexes);
    setLocalVoteCounts(counts);
  };

  const handleOptionClick = (idx: number) => {
    if (hasVoted || isEnded || voting) return;
    if (poll.isMultipleChoice) {
      setSelectedIndexes((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
      );
    } else {
      applyOptimisticVote([idx]);
      vote(tokenId, [idx]).catch(() => {
        refetch();
        setLocalVotedIndexes(null);
        setLocalVoteCounts(null);
      });
    }
  };

  const handleMultipleChoiceVote = () => {
    if (selectedIndexes.length === 0) return;
    applyOptimisticVote(selectedIndexes);
    vote(tokenId, selectedIndexes).catch(() => {
      refetch();
      setLocalVotedIndexes(null);
      setLocalVoteCounts(null);
    });
    setSelectedIndexes([]);
  };

  const handleRemoveVote = () => {
    removeVote(tokenId).then(async () => {
      await refetch();
      setLocalVotedIndexes(null);
      setLocalVoteCounts(null);
    }).catch(() => {});
  };

  const expiresAt = parsePostTimestamp(poll.expiresAt);
  const endedByTime = expiresAt != null && expiresAt.getTime() <= Date.now();
  const expiresLabel = expiresAt
    ? t(isOpen ? "dm.pollEnds" : "dm.pollEnded", {
        time: formatPostDate(expiresAt, i18n.language, { dateStyle: "medium", timeStyle: "short" }),
      })
    : null;

  const big = !shorts && !!glow;
  // Before you vote the answers are the buttons.
  const keys = big && !showResults;

  const card = (
    <View className={shorts || big ? "" : "mx-2 my-1.5 rounded-xl bg-white/5 border border-white/10 p-3"} style={big ? [BIG.card, glow!.edge ? BIG.edge : BIG.column] : undefined}>
      {big && <LookGlow uri={glow!.uri} />}
      {shorts && <Text style={SHORTS.kicker}>{t("shorts.pollKicker", { defaultValue: "Poll" })}</Text>}
      {/* Header */}
      <View className="flex-row items-start justify-between mb-2" style={shorts ? { marginBottom: 14 } : big ? BIG.head : undefined}>
        <Text className="text-white font-medium text-sm flex-1 mr-2" style={shorts ? SHORTS.question : big ? BIG.question : undefined}>
          {translatedPoll?.question ?? poll.question}
          {/* The footer already says "Ended 1 day ago"; say it once. Kept
              when the poll was closed early or has no end time. */}
          {isEnded && !endedByTime && (
            <Text className="text-zinc-500 text-xs"> {t("dm.pollClosed")}</Text>
          )}
        </Text>
        {isOwner && isOpen && (
          <TouchableOpacity
            onPress={() => closePoll(tokenId)}
            disabled={closing}
            hitSlop={10}
            className="px-2 py-1.5 rounded-lg bg-white/10"
            style={big ? { alignSelf: "center" } : undefined}
          >
            <Text className="text-zinc-400 text-[12px]">{t("common.close")}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Options */}
      <View className="space-y-1.5">
        {poll.options.map((option) => {
          const pct = getBarWidth(option.index);
          const isVoted = votedIndexes.includes(option.index);
          const isSelected = selectedIndexes.includes(option.index);
          const won = isWinner(option.index);
          const canClick = !hasVoted && isOpen && !voting;

          return (
            <TouchableOpacity
              key={option.index}
              onPress={() => handleOptionClick(option.index)}
              disabled={!canClick}
              activeOpacity={canClick ? 0.7 : 1}
              className="relative rounded-lg overflow-hidden py-2.5 mb-2"
              style={shorts ? SHORTS.option : big ? BIG.option : undefined}
            >
              {/* Background bar */}
              <View className="absolute inset-0 rounded-lg bg-white/10" style={shorts ? SHORTS.optionWash : big ? { borderRadius: 10, backgroundColor: keys ? "hsla(0,0%,100%,1)" : "rgba(255,255,255,0.13)" } : undefined} />
              {showResults && (
                <View
                  className="absolute inset-y-0 left-0 rounded-lg"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: isVoted || won
                      ? (shorts ? "rgba(255,255,255,0.26)" : big ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.4)")
                      : (shorts ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.15)"),
                    ...(shorts ? { borderRadius: 0 } : null),
                  }}
                />
              )}

              <View className="relative z-10 flex-row items-center justify-between px-3" style={shorts || big ? { paddingHorizontal: 14 } : undefined}>
                <View className="flex-row items-center gap-2 flex-1 min-w-0" style={keys ? { justifyContent: "center" } : undefined}>
                  {poll.isMultipleChoice && !hasVoted && isOpen && (
                    <View
                      className={`w-4 h-4 rounded border items-center justify-center ${
                        isSelected
                          ? "bg-white border-white"
                          : "border-white/30"
                      }`}
                      style={keys ? { borderColor: "hsla(240,8%,5%,0.45)", backgroundColor: isSelected ? "hsla(240,8%,5%,0.2)" : undefined } : undefined}
                    >
                      {isSelected && (
                        <View className="w-2 h-2 rounded-sm dark-surface bg-black" />
                      )}
                    </View>
                  )}
                  {!poll.isMultipleChoice && !hasVoted && isOpen && !shorts && !big && (
                    <View className="w-4 h-4 rounded-full border border-white/30 items-center justify-center">
                      <View className="w-2 h-2 rounded-full bg-transparent" />
                    </View>
                  )}
                  <Text
                    className={`text-sm flex-shrink ${isVoted || won ? "text-white font-medium" : "text-zinc-300"}`}
                    style={shorts ? SHORTS.optionText : big ? [BIG.optionText, keys && BIG.keyText] : undefined}
                  >
                    {translatedPoll ? translatedPoll.option(option.index, option.text) : option.text}
                  </Text>
                  {won && <Icon name="Check" size={14} color="#F4F4F5" />}
                  {isVoted && !won && <ConfirmTick cheer={cheer} sparks={false} color="#F4F4F5" size={14} />}
                </View>
                {showResults && (
                  <Text className={`text-xs ml-3 shrink-0 font-medium ${won ? "text-white" : "text-zinc-300"}`} style={[{ fontVariant: ["tabular-nums"] }, shorts ? SHORTS.optionText : big && BIG.optionText]}>{pct}%</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Multi-choice vote button */}
      {poll.isMultipleChoice && !hasVoted && isOpen && selectedIndexes.length > 0 && (
        <TouchableOpacity
          onPress={handleMultipleChoiceVote}
          disabled={voting}
          className="mt-2 py-2 rounded-lg bg-white/10 items-center"
        >
          {voting ? (
            <ActivityIndicator size="small" color="#F4F4F5" />
          ) : (
            <Text className="text-white text-sm font-medium">{t("dm.pollSubmitVote")}</Text>
          )}
        </TouchableOpacity>
      )}

      {/* Footer */}
      <View className="flex-row items-center justify-between mt-2">
        <Text className="text-zinc-400 text-[12px]" style={shorts ? SHORTS.foot : big ? { color: "rgba(255,255,255,0.78)" } : undefined}>
          {t("dm.pollVotes", { count: totalVotes })}
        </Text>
        <View className="flex-row items-center gap-2">
          {expiresLabel && (
            <Text className="text-zinc-400 text-[12px]" style={shorts ? SHORTS.foot : big ? { color: "rgba(255,255,255,0.78)" } : undefined}>{expiresLabel}</Text>
          )}
          {hasVoted && isOpen && (
            <TouchableOpacity
              onPress={handleRemoveVote}
              disabled={removing}
              hitSlop={10}
              className="flex-row items-center gap-0.5 py-1.5"
            >
              <Icon name="X" size={12} color="#A6A9AC" />
              <Text className="text-zinc-400 text-[12px]">{t("follow.remove")}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
  return big ? <KeepDarkScope>{card}</KeepDarkScope> : card;
};

// Immersive: one question, set large in the middle of the author's own colours.
const BIG = {
  card: { marginTop: 12, paddingTop: 34, paddingBottom: 14, paddingHorizontal: 18, overflow: "hidden" },
  edge: { marginHorizontal: -14 },
  column: { borderRadius: 14 },
  head: { flexDirection: "column", alignItems: "stretch", gap: 8, marginBottom: 22 },
  question: { flex: 0, marginRight: 0, fontSize: 30, lineHeight: 35, fontWeight: "700", letterSpacing: -0.3, textAlign: "center", color: "#fff" },
  option: { minHeight: 48, justifyContent: "center", borderRadius: 10 },
  optionText: { fontSize: 15, fontWeight: "600", color: "#fff" },
  keyText: { color: "hsla(240,8%,5%,1)", fontWeight: "700", textAlign: "center" },
} as const;

// The Shorts slide look: big question, 52pt vote buttons, quiet footer.
const SHORTS = {
  kicker: { color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "700", marginBottom: 10 },
  question: { fontSize: 26, lineHeight: 31, fontWeight: "800", letterSpacing: -0.4, color: "#fff", marginRight: 8 },
  option: { minHeight: 52, justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", marginBottom: 10 },
  optionWash: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 0 },
  optionText: { fontSize: 15, fontWeight: "600", color: "#fff" },
  foot: { fontSize: 13, color: "rgba(255,255,255,0.65)" },
} as const;

export default React.memo(PollCard);
