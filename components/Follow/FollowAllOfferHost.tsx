import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "../../context/AuthContext";
import { toastSuccess } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { DONE_SNOOZE_MS, NOT_NOW_SNOOZE_MS, snoozeFollowAllOffer, subscribeFollowAllOffer } from "../../libs/follow-all-streak";
import { getBulkFollowOptions, getBulkFollowStatus, startBulkFollow, type BulkFollowAudience } from "../../services/user.service";
import FollowAllOfferSheet, { type FollowAllOfferStage } from "./FollowAllOfferSheet";

const POLL_MS = 1500;

/**
 * After ten follows in a row (or a tap on "Follow all" on the suggestions),
 * offers to follow a whole group at once. The server follows them in the
 * background, quietly; this polls progress and shows the result (as a toast if
 * the sheet was closed). Mounted in App.tsx next to NonFollowerOfferHost.
 */
export default function FollowAllOfferHost() {
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(false);
  const [stage, setStage] = useState<FollowAllOfferStage>("loading");
  const [options, setOptions] = useState<Record<BulkFollowAudience, number> | null>(null);
  const [audience, setAudience] = useState<BulkFollowAudience | null>(null);
  const [total, setTotal] = useState(0);
  const [progress, setProgress] = useState({ done: 0, failed: 0 });
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const stopPolling = () => {
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = null;
  };
  useEffect(() => stopPolling, []);

  const finish = useCallback((done: number, failed: number) => {
    stopPolling();
    setProgress({ done, failed });
    setStage("done");
    snoozeFollowAllOffer(DONE_SNOOZE_MS);
    if (!visibleRef.current) {
      toastSuccess(t("follow.followAll.doneToast", { defaultValue: "Followed {{done}} people", done: formatCount(done) }));
    }
    void queryClient.invalidateQueries({
      predicate: (q) => /follow|profile|account|suggest/i.test(String(q.queryKey[0] ?? "")),
    });
  }, [queryClient, t]);

  const poll = useCallback(async () => {
    try {
      const job = await getBulkFollowStatus();
      if (!job) { finish(0, 0); return; }
      if (job.total) setTotal(job.total);
      setProgress({ done: job.done, failed: job.failed });
      if (!job.running) { finish(job.done, job.failed); return; }
    } catch { /* keep polling; a blip should not end the job on screen */ }
    pollRef.current = setTimeout(() => void poll(), POLL_MS);
  }, [finish]);

  useEffect(() => {
    if (!isSignedIn) return;
    return subscribeFollowAllOffer(async (manual) => {
      if (stageRef.current === "working") { setVisible(true); return; }
      if (manual) {
        setStage("loading");
        setOptions(null);
        setVisible(true);
      }
      try {
        const { options: o, job } = await getBulkFollowOptions();
        if (job?.running) {
          setAudience(job.audience);
          setTotal(job.total);
          setProgress({ done: job.done, failed: job.failed });
          setStage("working");
          setVisible(true);
          pollRef.current = setTimeout(() => void poll(), POLL_MS);
          return;
        }
        // Raised by a run of follows: only worth showing when there is someone left to follow.
        if (!manual && o.everyone < 2) return;
        setOptions(o);
        setStage("offer");
        setProgress({ done: 0, failed: 0 });
        setVisible(true);
      } catch {
        if (manual) setStage("error");
      }
    });
  }, [isSignedIn, poll]);

  const pick = (a: BulkFollowAudience) => {
    setAudience(a);
    setTotal(options?.[a] ?? 0);
    setStage("confirm");
  };

  const confirm = async () => {
    if (!audience) return;
    setStage("working");
    setProgress({ done: 0, failed: 0 });
    try {
      const job = await startBulkFollow(audience);
      if (job.total) setTotal(job.total);
      if (!job.running) { finish(job.done, job.failed); return; }
      pollRef.current = setTimeout(() => void poll(), POLL_MS);
    } catch {
      setStage("error");
    }
  };

  const close = () => {
    // Dismissing the offer counts as Not now.
    if (stage === "offer" || stage === "confirm") snoozeFollowAllOffer(NOT_NOW_SNOOZE_MS);
    setVisible(false);
  };

  return (
    <FollowAllOfferSheet
      visible={visible}
      onClose={close}
      stage={stage}
      options={options}
      audience={audience}
      total={total}
      done={progress.done}
      failed={progress.failed}
      onPick={pick}
      onConfirm={() => void confirm()}
      onBack={() => setStage("offer")}
      onNotNow={close}
    />
  );
}
