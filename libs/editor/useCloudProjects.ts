import { translateCopy as _translateCopy } from '../../i18n/copy';
import { useEffect, useMemo, useRef, useState } from "react";
import type { cloudProjectApi } from "./cloudProjectApi";
import type { cloudProjectSession } from "./cloudProjectSession";
import type { CloudProjectSummary } from "./cloudProjectFormat";
import type { ProjectSnapshot } from "./types";
import { projectReviewDraft, projectReviewSnapshotKey, projectReviewWallet, type ProjectReviewComment, type ProjectReviewDraft, type ProjectReviewInvitation, type ProjectReviewMember, type ProjectReviewRole, type ProjectReviewTarget } from "./cloudProjectReview";

interface Context { current(): ProjectSnapshot | null; open(snapshot: ProjectSnapshot): Promise<void> | void; preserve(): Promise<void>; seek?(seconds: number): void; receive?(snapshot: ProjectSnapshot, expectedKey: string): number | void }
type Device = { api: ReturnType<typeof cloudProjectApi>; session: ReturnType<typeof cloudProjectSession>; uuid(): string };

/** Transfers run only after an explicit action, pinned to the active account. */
export function useCloudProjects(address: string | null | undefined, factory: (address: string, check: () => void) => Device, context: Context) {
  const wallet = address?.toLowerCase() || "", scope = useRef({ wallet, context }); scope.current = { wallet, context };
  const mounted = useRef(true), busyRef = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const device = useMemo(() => /^0x[a-f0-9]{40}$/.test(wallet) ? factory(wallet, () => {
    if (!mounted.current || scope.current.wallet !== wallet) throw new Error(_translateCopy("copy.a61859af3755", { defaultValue: "Cloud project account changed" }));
  }) : null, [wallet, factory]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const currentId = context.current()?.id || "";
  const [received, setReceived] = useState<{ wallet: string; localId: string; revision: number; changed: boolean; protectedUndo: number } | null>(null);
  const currentReceived = received?.wallet === wallet && received.localId === currentId ? received : null;
  const [mergeCopy, setMergeCopy] = useState<{wallet:string;localId:string;owner:string|null;snapshot:ProjectSnapshot;revision:number}|null>(null);
  const availableMergeCopy = mergeCopy?.wallet === wallet && mergeCopy.localId === currentId ? mergeCopy : null;
  const [sharedLink, setSharedLink] = useState<{id:string;wallet:string;owner:string|null}|null>(null);
  const sharedOwner = sharedLink?.id === currentId && sharedLink.wallet === wallet ? sharedLink.owner : null;
  const linkPending = !!currentId && !!device && (sharedLink?.id !== currentId || sharedLink.wallet !== wallet);
  useEffect(() => {
    let alive = true;
    setSharedLink(null);
    if (device && currentId) void device.session.sharedOwner(currentId).then(owner => {
      if (alive && mounted.current && scope.current.wallet === wallet) setSharedLink({id:currentId,wallet,owner});
    }).catch(() => {
      if (alive && mounted.current && scope.current.wallet === wallet) setError(_translateCopy("copy.f060b05629b5", { defaultValue: "Could not read this project's cloud link" }));
    });
    return () => { alive = false; };
  }, [wallet, device, currentId]);

  const [projects, setProjects] = useState<CloudProjectSummary[]>([]), [history, setHistory] = useState<CloudProjectSummary[]>([]);
  const [viewTrash, setViewTrash] = useState(false);
  const [selected, setSelected] = useState<CloudProjectSummary | null>(null);
  const [viewShared, setViewShared] = useState(false), [sharedProjects, setSharedProjects] = useState<ProjectReviewInvitation[]>([]);
  const [review, setReview] = useState<ProjectReviewTarget | null>(null), [members, setMembers] = useState<ProjectReviewMember[]>([]), [comments, setComments] = useState<ProjectReviewComment[]>([]);
  const pendingComment = useRef<{fingerprint: string; id: string} | null>(null);
  const openedReview = useRef<{localId: string; owner: string; projectId: string; revision: number; snapshotKey: string} | null>(null);
  const clearReview = () => { setReview(null); setMembers([]); setComments([]); };
  useEffect(() => { setProjects([]); setHistory([]); setSelected(null); setViewTrash(false); setViewShared(false); setSharedProjects([]); clearReview(); setError(""); setSaved(false); setReceived(null); setMergeCopy(null); pendingComment.current=null; openedReview.current=null; }, [wallet]);
  async function run(action: (device: Device, check: () => void) => Promise<void>) {
    if (busyRef.current || !device) return;
    const selectedWallet = wallet;
    const check = () => { if (!mounted.current || scope.current.wallet !== selectedWallet) throw new Error(_translateCopy("copy.a61859af3755", { defaultValue: "Cloud project account changed" })); };
    busyRef.current = true; setBusy(true); setError(""); setSaved(false);
    try { await action(device, check); check(); }
    catch (cause) { if (mounted.current && scope.current.wallet === selectedWallet) setError(cause instanceof Error ? cause.message : _translateCopy("copy.d271097f29d8", { defaultValue: "Cloud project operation failed" })); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  return { available: !!device, busy, error, saved, received: currentReceived, canReceive: !!device && !!context.receive && !!currentId && !linkPending, sharedOwner, linkPending, mergeCopy: availableMergeCopy, projects, history, selected, viewTrash, viewShared, sharedProjects, review, members, comments, clearReview,
    clearHistory: () => { setSelected(null); setHistory([]); },
    refresh: () => run(async ({ api }, check) => {
      if (viewShared) { const rows=await api.review.inbox(); check(); setSharedProjects(rows); }
      else { const rows = await api.list(viewTrash); check(); setProjects(rows); }
    }),
    switchView: (trashed: boolean) => run(async ({ api }, check) => {
      const rows = await api.list(trashed); check(); setProjects(rows); setViewTrash(trashed); setViewShared(false); setSelected(null); setHistory([]); clearReview();
    }),
    switchShared: () => run(async ({ api }, check) => { const rows=await api.review.inbox(); check(); setSharedProjects(rows); setViewShared(true); setViewTrash(false); setSelected(null); setHistory([]); clearReview(); }),
    acceptReview: (project: ProjectReviewInvitation) => run(async ({api},check) => { await api.review.accept(project); check(); const rows=await api.review.inbox(); check(); setSharedProjects(rows); }),
    leaveReview: (project: ProjectReviewInvitation) => run(async ({api},check) => {
      await api.review.leave(project); check();
      setSharedProjects(rows=>rows.filter(row=>row.ownerWallet!==project.ownerWallet || row.projectId!==project.projectId));
      if (review?.ownerWallet===project.ownerWallet && review.projectId===project.projectId) { clearReview(); pendingComment.current=null; }
      if (openedReview.current?.owner===project.ownerWallet && openedReview.current.projectId===project.projectId) openedReview.current=null;
      const rows=await api.review.inbox(); check(); setSharedProjects(rows);
    }),
    showReview: (target: ProjectReviewTarget) => run(async ({api},check) => {
      if (target.ownerWallet!==wallet) {
        const invitations=await api.review.inbox(); check();
        const live=invitations.find(row=>row.ownerWallet===target.ownerWallet && row.projectId===target.projectId && row.accepted);
        if (!live) { clearReview(); throw new Error(_translateCopy("copy.a24c4be46c63", { defaultValue: "Project review is unavailable" })); }
        target={...target,role:live.role};
      }
      // Two independent reads: both go out now, and are still answered in the old order.
      const rowsPending=api.review.comments(target.ownerWallet,target.projectId), peoplePending=target.ownerWallet===wallet ? api.review.members(target.projectId) : null;
      peoplePending?.catch(() => {});
      const rows=await rowsPending; check();
      const people=peoplePending ? await peoplePending : []; check();
      setReview(target); setComments(rows); setMembers(people); setSelected(null); setHistory([]);
    }),
    refreshReview: () => run(async ({api},check) => {
      if (!review) return;
      if (review.ownerWallet!==wallet) {
        const invitations=await api.review.inbox(); check();
        const live=invitations.find(row=>row.ownerWallet===review.ownerWallet && row.projectId===review.projectId && row.accepted);
        if (!live) { clearReview(); throw new Error(_translateCopy("copy.a24c4be46c63", { defaultValue: "Project review is unavailable" })); }
        setReview({...review,role:live.role});
      }
      const rowsPending=api.review.comments(review.ownerWallet,review.projectId), peoplePending=review.ownerWallet===wallet ? api.review.members(review.projectId) : null;
      peoplePending?.catch(() => {});
      const rows=await rowsPending; check();
      const people=peoplePending ? await peoplePending : []; check();
      setComments(rows); setMembers(people);
    }),
    shareReview: (member: string, role: ProjectReviewRole | "none", success?: () => void) => run(async ({api},check) => {
      if (!review || review.ownerWallet!==wallet) throw new Error(_translateCopy("copy.aa3f9ad37ecc", { defaultValue: "Only the project owner can manage review access" }));
      const recipient=projectReviewWallet(member), existing=members.find(person=>person.memberWallet===recipient);
      await api.review.share(review.projectId,recipient,role,existing?.stateVersion ?? 0); check();
      const people=await api.review.members(review.projectId); check(); setMembers(people); success?.();
    }),
    addReviewComment: (draft: ProjectReviewDraft, success?: () => void) => run(async ({api,uuid},check) => {
      if (!review || review.role==='viewer') throw new Error(_translateCopy("copy.bba6b5124dbd", { defaultValue: "Comment access is unavailable" }));
      const value=projectReviewDraft(draft), fingerprint=JSON.stringify({wallet,owner:review.ownerWallet,id:review.projectId,value});
      if (pendingComment.current?.fingerprint!==fingerprint) pendingComment.current={fingerprint,id:uuid()};
      await api.review.comment(review.ownerWallet,review.projectId,pendingComment.current.id,value); check();
      pendingComment.current=null; success?.();
      const rows=await api.review.comments(review.ownerWallet,review.projectId); check(); setComments(rows);
    }),
    resolveReviewComment: (comment: ProjectReviewComment) => run(async ({api},check) => {
      if (!review || comment.ownerWallet!==review.ownerWallet || comment.projectId!==review.projectId) throw new Error(_translateCopy("copy.463baec4d48e", { defaultValue: "Project review changed" }));
      await api.review.resolve(comment,!comment.resolved); check(); const rows=await api.review.comments(review.ownerWallet,review.projectId); check(); setComments(rows);
    }),
    openShared: (success?: () => void) => run(async ({session},check) => {
      if (!review || (review.ownerWallet !== wallet && review.role !== "editor")) throw new Error(_translateCopy("copy.63e6bea627d9", { defaultValue: "Project editing access is unavailable" }));
      const previous = scope.current.context.current(), previousKey = previous ? projectReviewSnapshotKey(previous) : "";
      await scope.current.context.preserve(); check();
      const snapshot = await session.openShared(review.ownerWallet, review.projectId); check();
      const now = scope.current.context.current();
      if (now?.id !== previous?.id || (now ? projectReviewSnapshotKey(now) : "") !== previousKey) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      await scope.current.context.open(snapshot); check(); setSharedLink({id:snapshot.id,wallet,owner:review.ownerWallet}); success?.();
    }),
    openReview: (revision?: number, seconds=0, success?: () => void) => run(async ({session},check) => {
      if (!review) return;
      const targetRevision=revision ?? review.revision, opened=openedReview.current, current=scope.current.context.current();
      if (opened && opened.owner===review.ownerWallet && opened.projectId===review.projectId && opened.revision===targetRevision && current?.id===opened.localId && projectReviewSnapshotKey(current)===opened.snapshotKey) {
        scope.current.context.seek?.(seconds); success?.(); return;
      }
      const previous=scope.current.context.current(), previousId=previous?.id, previousKey=previous ? projectReviewSnapshotKey(previous) : "";
      await scope.current.context.preserve(); check();
      const result=await session.openReview(review.ownerWallet,review.projectId,targetRevision); check();
      const afterTransfer=scope.current.context.current();
      if (afterTransfer?.id!==previousId || (afterTransfer ? projectReviewSnapshotKey(afterTransfer) : "")!==previousKey) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      await scope.current.context.open(result.snapshot); check();
      openedReview.current={localId:result.snapshot.id,owner:review.ownerWallet,projectId:review.projectId,revision:result.revision,snapshotKey:projectReviewSnapshotKey(scope.current.context.current() || result.snapshot)};
      scope.current.context.seek?.(seconds);
      success?.();
    }),
    setTrash: (project: CloudProjectSummary, trashed: boolean) => run(async ({ api }, check) => {
      await api.setTrash(project, trashed); check();
      const rows = await api.list(viewTrash); check(); setProjects(rows); setSelected(null); setHistory([]);
    }),
    openMergeCopy: () => run(async (_device, check) => {
      if (!availableMergeCopy) return;
      const before = scope.current.context.current(), key = before ? projectReviewSnapshotKey(before) : "";
      await scope.current.context.preserve(); check();
      const current = scope.current.context.current();
      if (current?.id !== before?.id || (current ? projectReviewSnapshotKey(current) : "") !== key) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      await scope.current.context.open(availableMergeCopy.snapshot); check();
      setSharedLink({id:availableMergeCopy.snapshot.id,wallet,owner:availableMergeCopy.owner}); setMergeCopy(null);
    }),
    receiveChanges: () => run(async ({ session }, check) => {
      const captured = scope.current.context.current();
      if (!captured || !scope.current.context.receive) return;
      const expectedKey = projectReviewSnapshotKey(captured);
      let applied = false, protectedUndo = 0;
      const guard = () => {
        check(); const now = scope.current.context.current();
        if (now?.id !== captured.id || (!applied && projectReviewSnapshotKey(now) !== expectedKey)) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      };
      await scope.current.context.preserve(); guard();
      const result = await session.receiveSaved(captured, snapshot => {
        guard(); const receive = scope.current.context.receive;
        if (!receive) throw new Error(_translateCopy("copy.376263ed51c3", { defaultValue: "Shared timeline updates are unavailable" }));
        protectedUndo = receive(snapshot, expectedKey) || 0; applied = true;
      }, guard);
      guard(); setReceived({wallet,localId:captured.id,revision:result.revision,changed:result.changed,protectedUndo});
    }),
    save: (copy = false) => run(async ({ api, session }, check) => {
      const currentSnapshot = scope.current.context.current(); if (!currentSnapshot) return;
      const snapshot = JSON.parse(JSON.stringify(currentSnapshot, (_key, value) => {
        if (typeof value === "number" && !Number.isFinite(value)) throw new Error(_translateCopy("copy.f6d38e821b59", { defaultValue: "This project can't be read" }));
        return value;
      })) as ProjectSnapshot;
      const capturedKey = projectReviewSnapshotKey(snapshot), sourceOwner = await session.sharedOwner(snapshot.id); check();
      const result = await session.save(snapshot, copy); check();
      if (result?.mergedSnapshot) {
        const current = scope.current.context.current();
        if (current?.id === snapshot.id && projectReviewSnapshotKey(current) === capturedKey) {
          await scope.current.context.open(result.mergedSnapshot); check(); setSharedLink({id:result.mergedSnapshot.id,wallet,owner:sourceOwner}); setMergeCopy(null);
        } else if (current?.id === snapshot.id) {
          setMergeCopy({wallet,localId:snapshot.id,owner:sourceOwner,snapshot:result.mergedSnapshot,revision:result.revision});
        }
      }
      if (copy) { setSharedLink({id:snapshot.id,wallet,owner:null}); setMergeCopy(null); }
      setSaved(true);
      const rows = await api.list(); check(); setViewTrash(false); setViewShared(false); clearReview(); setProjects(rows); setSelected(null); setHistory([]);
    }),
    showHistory: (project: CloudProjectSummary) => run(async ({ api }, check) => {
      const rows = await api.history(project.projectId); check();
      setSelected({ ...project, revision: rows[0]?.revision ?? project.revision }); setHistory(rows);
    }),
    open: (id: string, revision?: number) => run(async ({ session }, check) => {
      const previousId = scope.current.context.current()?.id;
      await scope.current.context.preserve(); check();
      const snapshot = await session.open(id, revision); check();
      if (scope.current.context.current()?.id !== previousId) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      await scope.current.context.open(snapshot); check();
    }),
    restore: (revision: number) => run(async ({ session, api }, check) => {
      if (!selected) return;
      const previousId = scope.current.context.current()?.id;
      await scope.current.context.preserve(); check();
      const snapshot = await session.restore(selected.projectId, revision, selected.revision); check();
      if (scope.current.context.current()?.id !== previousId) throw new Error(_translateCopy("copy.91e28d9a7136", { defaultValue: "The current project changed during transfer" }));
      await scope.current.context.open(snapshot); check();
      const rows = await api.list(); check(); setViewTrash(false); setProjects(rows); setSelected(null); setHistory([]); setSaved(true);
    }),
  };
}
