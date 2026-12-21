# Build Options · proposed read contract

Keep this view unmounted until the server supplies the read below. No new public
route, reminder, write or notification is required. The existing per-request
comment read cannot answer a board-wide question reliably. It can be capped,
and an unloaded thread says nothing about whether a choice is pending.

## Request

Proposed read-only POST /api/build/options/query with the existing authenticated
session or anonymous public access. Never accept a viewer identity from the body.
Use JSON and return Cache-Control: private, no-store.

```json
{
  "search": "",
  "category": "all",
  "sort": "newest",
  "author": null,
  "mine": false,
  "limit": 25,
  "cursor": null
}
```

All fields are required. Search uses the board's trimmed search semantics.
Category uses the existing Build keys and aliases or all. Sort accepts newest
or most_voted. Author is a wallet filter or null. Mine requires authentication.
Author and mine are mutually exclusive. Keep locally saved IDs on device.
For Saved, intersect each page with the current saved IDs locally and retain
the next cursor even when no items match. Limit is an integer from 1 through 25.

## Response

Return HTTP 200 and one item per matching request. This example abbreviates
the existing FeatureRequest projection. Return the complete authorized board
projection for each item, with no comment bodies or other account data.

```json
{
  "items": [{
    "request": {
      "id": "00000000-0000-4000-8000-000000000001",
      "title": "Search saved requests",
      "status": "open",
      "author_wallet_address": "0x0000000000000000000000000000000000000001",
      "is_private": false
    },
    "teamAccess": false,
    "promptId": "00000000-0000-4000-8000-000000000002"
  }],
  "nextCursor": null
}
```

* Enforce current request and comment visibility, private poster/team permissions,
  blocks, moderation and early access before filtering, sorting or paging. Omit
  inaccessible records without counts or per-ID errors. Recheck on every read.
  Return teamAccess true only for a server-authorized team read of a private
  request. Populate privateGrants from these IDs for this session and scope only.
* Include open, under_review, planned and in_progress requests only. Exclude
  resolved, closed, completed, shipped, declined, removed and superseded items.
  Reopening a request must not revive an obsolete decision.
* Only an authenticated server-originated assistant choice qualifies. Persist
  its comment UUID, request UUID, revision, valid keys and pending/resolved
  state. Never derive authority from display names, mentions or text alone.
  For R2 compatibility use the explicit instructions and keys covered by
  build-option-replies tests. A valid answer is a later direct reply to that
  revision by the request author selecting one offered key, optionally prefixed
  by @assistant or Option. Reconcile edits, deletions and explicit resolutions.
  Return the newest still-pending prompt by creation time then UUID descending.
  If one is answered, another pending prompt may still qualify.
* Order by request created_at then id descending. For most_voted prepend
  vote_count descending. Bind the opaque cursor to the authenticated scope,
  normalized query and stable ordering snapshot. Null ends pagination. Return
  400 for invalid filters, 401 for missing required authentication and 409 for
  stale or mismatched cursors. Restart from page one on 409.

## Client integration after server support

Place Options beside Queued and Shipped in both board layouts, keeping the
current default. Use a scrollable strip on narrow screens. Localize the
isolated labels and apply the board theme before release. Open the existing
discussion at the request and comment IDs, rechecking access on navigation.

Capture a local scope key covering session generation, permissions, filters,
sort and saved IDs at fetch start. Attach scope, lowercase viewer (null for
guests) and input cursor to each page. Map each item to requestId and promptId.
Build visible from the same authorized response, applying current board filters
and access checks again. Never join to another viewer's cache. Clear pages,
rows and threads on account or scope change. Ignore late responses. Never
persist this query. Treat a null model as unavailable and retry from page one.

On prompt, reply, status, privacy or access changes invalidate the list and
refresh the first page. For an already open discussion, only supply raw
completeThreads if completeness and freshness are confirmed for this scope.
A local match cannot add a row. A local veto can hide a stale result during
refresh. Never scan other discussions or infer completeness from a page size.
