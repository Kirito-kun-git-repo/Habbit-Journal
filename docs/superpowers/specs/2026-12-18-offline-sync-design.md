# Offline logging and sync — design

Date: 2026-12-18
Branch: `feature/offline-sync`
Piece 3 of 5 of the phone-app roadmap:

1. Mobile website (shipped)
2. PWA (shipped)
3. Offline logging and sync (this piece)
4. Daily reminders
5. Google Play, through a Trusted Web Activity

## Problem

Gyms often have a weak signal or none. Today every save needs the network. With no network, the
app shows "Offline — changes won't save until you're back online.", and a tick, a workout or a
photo is lost. A weak signal is worse: the app waits on each request, and the opening session
check can block the screen.

Piece 2 made the app open offline, but only to a "You're offline" screen. This piece lets you log
offline. The phone keeps a copy of the journal and a queue of changes, and it sends the queue when
the network comes back.

## Decisions (from the brainstorm)

| Question | Decision |
|---|---|
| Scope | Logging and photos work offline: ticks, amounts, notes, workouts (with a new exercise) and entry photos. Habit setup needs the network. |
| Conflicts | The newest edit wins, per habit and day. The phone reads the server row before it writes, and drops its own change when the server row is newer. A toast says so. No database migration. |
| Sync status | A header badge (☁ N, a spinner while it syncs, "!" when something failed). Tapping it opens a sheet with the waiting list, the failures and Sync now. |
| Approach | A local-first layer inside the app: an IndexedDB copy of the journal, an outbox, and a sync engine behind the existing `HabitStore` interface. |

## 1. What you see

- **Opening.** The app opens from the phone's copy at once, then refreshes in the background. A
  weak signal no longer blocks the first screen.
- **No network, signed in.** The journal opens from the copy. The "You're offline" screen shows only
  when this phone has never loaded this user's journal.
- **Logging offline.** Ticks, amounts, notes, workouts and new exercises save at once, as they do
  online.
- **Photos offline.** A new photo shows from the phone and uploads later. An older photo that the
  phone has not stored shows a grey box: "Photo shows when you're online".
- **Setup offline.** The controls that change habits, subtasks, icons, order and exercise names are
  greyed out with "Needs a connection".
- **Banner.** While the network is gone: "Offline — changes save on this phone and sync when you're
  back online."
- **Badge.** In the header, next to the existing controls:
  - nothing when the queue is empty and nothing failed
  - ☁ N when N changes wait
  - a spinner while the engine sends
  - "!" when an op failed, or when the session ended.
- **Sync sheet.** Tapping the badge opens a sheet with:
  - the waiting list, one line per change, for example "Gym · Dec 18 — tick", "Photo · Gym ·
    Dec 18", "New exercise · Bench press"
  - the failures, each with Retry and Discard
  - "Sign in again to sync" when the session ended
  - a Sync now button.
- **Conflict toast.** "Gym · Dec 18: kept a newer change from another device."
- **Habit deleted elsewhere toast.** "Gym was deleted on another device. Its Dec 18 change was
  dropped."
- **Sign out with waiting changes.** A dialog asks first: "N changes haven't synced yet." The
  buttons are **Sync first** and **Sign out anyway**. Sign out anyway keeps the waiting changes on
  this phone under that user. They sync the next time that user signs in here. Sign-out deletes
  that user's journal copy.
- **Session ended.** The server answers that the session is no longer valid. With waiting changes,
  the journal stays open from the copy, and the badge says "Sign in again to sync". Tapping it opens
  the sign-in form. With no waiting changes, the app shows the sign-in form, as today. Each user's
  queue is stored apart from the others.

## 2. How the parts fit together

```
 Screens (Today, Grid, Entry, Lifts)       ☁ badge + sheet
        │  same calls as now                    ▲
 useHabitData                               syncStatus (zustand)
   opens from the snapshot, then refreshes      ▲
        │                                       │ events
 offlineStore ── logging writes ──► IndexedDB ◄─┤
   │   (snapshot · outbox · photos)             │
   │ setup writes (online only)                 │
   ▼                                            │
 remote: supabaseStore (prod) ◄──── sync engine ┘
         or demo remote (demo mode)   sends the outbox in order
```

### New units — `src/lib/offline/`

| File | Job |
|---|---|
| `idb.ts` | A small IndexedDB wrapper, with no new runtime dependency. Database `habit-journal-offline`, version 1, stores: `snapshots` (key: user ID), `outbox` (auto-increment key, index on user ID) and `photos` (blobs, key: storage path). The demo store's own database, `habit-journal-photos`, stays as it is. |
| `ops.ts` | Pure functions. The op types, merging ops for one key, showing pending ops over server data, and copying a returned stamp into later ops. No IndexedDB and no network, so Vitest tests it directly. |
| `sync.ts` | The sync engine. It sends one op at a time, runs the conflict check, sorts errors by type, retries with backoff, and emits events. It takes a `SyncRemote` and the `idb` functions as inputs, so tests give it fakes. |
| `offlineStore.ts` | `createOfflineStore(remote)` returns a `HabitStore`. A read (`listHabits`, `listEntries` and the others) asks the remote and stores the answer in the snapshot. On a network error it answers from the snapshot. Either way the pending ops show over the rows. Logging writes go to the outbox, start a sync, and return at once. Setup writes go straight to the remote. They throw `StoreError("Needs a connection")` while offline. The module also exports `readSnapshotView(userId)`, which returns the snapshot with the pending ops over it, with no network, for the first paint. |
| `syncStatus.ts` | A zustand store for the badge and the sheet: the waiting list, the state (`idle`, `syncing`, `offline`, `failed`, `signedOut`) and the failures. The engine's events update it. |
| `demoRemote.ts` | Wraps `localStore` for demo mode. Each call throws `TypeError("Failed to fetch")` while `navigator.onLine` is false. Browser checks then run the real offline code with no Supabase. |

### The op types

Each op has `seq` (the outbox key), `userId`, `createdAt` and `attempts`. `status` is `queued` or
`failed`, and a failed op also has `error`.

| Type | Fields | Sent as |
|---|---|---|
| `entry.put` | `key` (`habitId|date`), `draft: EntryDraft`, `editedAt`, `baseStamp` | `remote.upsertEntry(draft)` |
| `entry.delete` | `key`, `habitId`, `date`, `editedAt`, `baseStamp` | `remote.deleteEntry(habitId, date)` |
| `exercise.create` | `id`, `name` | `remote.createExercise(name, id)` |
| `photo.upload` | `path`, `contentType` | `remote.uploadPhotoAt(path, blob, contentType)` |
| `photo.remove` | `path` | `remote.removePhoto(path)` |

- `editedAt` is the phone's ISO time of the edit.
- `baseStamp` is the server's `updated_at` for that row when you made the edit, or `null` when the
  server had no row. It comes from the snapshot's server row, never from a pending op.

### `SyncRemote` — what the engine needs from a backend

```ts
interface SyncRemote {
  getEntry(habitId: string, date: ISODate, asUser?: string): Promise<HabitEntry | null>;
  upsertEntry(draft: EntryDraft, asUser?: string): Promise<HabitEntry>;
  deleteEntry(habitId: string, date: ISODate, asUser?: string): Promise<void>;
  createExercise(name: string, id?: string, asUser?: string): Promise<Exercise>;
  uploadPhotoAt(path: string, file: Blob, contentType: string, asUser?: string): Promise<void>;
  removePhoto(path: string, asUser?: string): Promise<void>;
}
```

The engine passes its own user as `asUser` on every call. The session is one per browser, so
another tab can sign in as someone else while this tab's engine still runs. The call then fails as
signed out (`status: 401`), and the ops wait for their own user.

`supabaseStore` and `localStore` both implement it. That needs these changes:

- **`getEntry`** is new. It selects one row by habit and date.
- **`createExercise(name, id?)`** inserts with the given ID when there is one. When the name already
  exists, it returns the existing row, as today.
- **`uploadPhotoAt`** is new. It uploads to a fixed path with `upsert: false`. A "the resource
  already exists" answer counts as success, because the op may be a retry.
- **`uploadPhoto(file, habitId, date)`** stays, for the online path. Both stores build the path
  with one shared function, `photoPath(userId, habitId, date, fileName)`, which gives
  `userId/habitId/date-uuid.ext`.
- **`StoreError`** keeps the cause. `fail()` in `supabaseStore` passes on the Postgres `code` (for
  example `23503`) and the HTTP `status`. The engine sorts errors by these fields, never by message
  text.
- **The signed-out errors** (`requireUserId` in `supabaseStore`, `currentUserId` in `localStore`)
  carry `status: 401`. With `asUser`, a session of another user also counts as signed out. `localStore.upsertEntry`'s "That habit no longer exists." carries
  `code: "23503"`, so demo mode sorts errors the same way as production.

### `src/lib/data/index.ts`

```ts
const remote = isSupabaseConfigured ? supabaseStore : demoRemote(localStore);
export const store: HabitStore = createOfflineStore(remote);
export const isDemoBackend = remote.kind === "local";
```

### The snapshot

One record per user: `{ userId, habits, subtasks, exercises, entries, exerciseAliases, savedAt }`. `entries` holds
every entry, as `useHabitData.reload()` loads today with `listAllEntries()`. The snapshot always
holds server rows only. The screen shows the snapshot with the pending ops applied over it
(`ops.ts`). A refresh replaces the snapshot's server rows, and the pending ops stay over them.

### Data flow for a tick (dry run)

Offline on Dec 18, you tick Gym ✓ Chest at 09:00. The laptop edits Gym at 10:00. The network comes
back at 11:00.

1. `quickSave` calls `store.upsertEntry`. The offline store adds op #41 to the outbox: `entry.put`,
   key `gym|2026-12-18`, `editedAt 09:00:00`, `baseStamp null`. It returns the entry at once, built
   from the draft. The badge shows ☁ 1.
2. The engine has no network, so it waits.
3. At 11:00 the `online` event starts the engine. It calls `getEntry` and gets stamp `10:00:05`.
   That is not the base, so another device wrote. `10:00:05` is later than `09:00:00`, so the engine
   drops op #41, puts the laptop's row in the snapshot and shows the conflict toast.
4. Without the laptop's edit, `getEntry` returns `null`, which equals the base. The engine upserts,
   and the server returns `updated_at 11:00:01`. The engine puts that row in the snapshot and
   deletes op #41. The badge clears.

### Photos

- **Path decided offline.** The offline store builds the final path with `photoPath()` and the
  cached user ID. It stores the blob in `photos` under that path, and it queues `photo.upload`
  before the entry op that names the path. The entry holds the real path from the start, so sync
  never rewrites it.
- **`photoUrl(path)`** checks the `photos` store first and returns an object URL for a blob it
  finds. Otherwise, online, it asks the remote for a signed URL. Offline, it returns `null`, and
  `EntryPhoto` shows the grey "Photo shows when you're online" box.
- **After an upload** the engine deletes the blob. The photo then loads by signed URL, as today.
- **`removePhoto(path)`** with a blob that never uploaded deletes the blob and cancels its upload
  op. Otherwise it queues `photo.remove`. Each `photo.remove` sends after the entry op that stopped
  using the photo. The engine skips the removal when the server row it kept still names that path.
- **Icons** (`uploadIcon`) are setup, so they stay online only.

### `useHabitData`

The hook's API for the screens stays the same.

- The hook gets the user ID as a new argument. On mount it shows `readSnapshotView(userId)` at once, and `loading` ends there when a snapshot
  exists. Then `reload()` runs as today through the offline store, which asks the remote and
  updates the snapshot. A failed refresh while offline is silent.
- With no snapshot, mount works as today: the skeleton shows until `reload()` answers.
- It subscribes to the engine's events. A synced op, a dropped op and a refresh update the screen.
- The `createKeyedQueue` ordering stays. A logging write now returns at once, so the queue
  rarely holds more than one write.

## 3. Sync rules and failures

### The conflict rule

Before each `entry.put` or `entry.delete`, the engine reads the server row with `getEntry`.

| Server row | Meaning | What the engine does |
|---|---|---|
| Stamp equals `baseStamp` (both `null` counts) | No other device wrote since the edit | Sends the op |
| Equals the op's result (same fields as the draft, or no row for a delete) | The op landed before, but the response was lost | Treats it as sent, with no toast |
| Different stamp, newer than `editedAt` | Another device wrote after the edit | Drops the op, keeps the server row, shows the conflict toast |
| Different stamp, older than `editedAt` | The edit is newer | Sends the op, with no toast |
| No row, but `baseStamp` was not `null` | Another device deleted the row, and Postgres keeps no time for it | Sends the op, so the edit wins and the row comes back |

"Same fields" compares `completed`, `completed_subtasks`, `note`, `photo_paths`,
`subtask_photos`, `amount` and `workout`, after `normalizeEntry`.

### Own writes never look like a conflict

When an op succeeds, the engine copies the returned `updated_at` into every later queued op for the
same key as its new `baseStamp`. Example:

1. You tap at 11:00:00.0, and #41 starts to send.
2. You tap again at 11:00:00.5. #41 is in flight, so the phone adds #42 with base `null`.
3. #41 returns stamp `11:00:01`. The engine sets #42's base to `11:00:01`.
4. The check for #42 sees `11:00:01 = base`, so the engine sends it.

Without step 3, `11:00:01 > 11:00:00.5` would drop your own second tap.

### Merging ops for one key

A new entry op for a key with a queued (not in-flight) op replaces it. The replacement keeps the
first op's `baseStamp` and takes the new draft and `editedAt`.

- `put` then `put` → one `put`.
- `put` then `delete` → one `delete`. When the base is `null`, the server never had the row, so
  both ops go.
- `delete` then `put` → one `put`.

### Idempotency

Every op is safe to send twice:

- An entry upsert hits the unique key `(user_id, habit_id, date)`.
- An exercise has an ID that the phone made.
- A photo has a fixed path, and "already exists" counts as success.
- A delete of a missing row or file does nothing.

### Failures

Data requests time out after 10 s, and photo uploads after 60 s. A weak signal then counts as a
network error, not a long wait.

| What fails | How the engine knows | What it does | When it tries again |
|---|---|---|---|
| No network or a timeout | `isNetworkError`, an abort, or `navigator.onLine` false | Stops. The op stays first. | On the `online` event, when the app becomes visible, and on Sync now. Also on a backoff timer: 2 s, 4 s, 8 s … up to 5 min. |
| Server busy | HTTP 5xx or 429 | The same as no network | The same |
| Session ended | HTTP 401, or the auth server rejects the token refresh | Stops. The state is `signedOut`. The queue stays under this user ID. | After the same user signs in again |
| Habit deleted on another device | Postgres `23503` (foreign key) | Drops the op and its photo ops, shows the toast | Never |
| Any other error | Anything else | Marks the op `failed`, keeps it in the sheet with Retry and Discard, shows "!" | When you tap Retry |

A failed op leaves the queue, so it never blocks the ops behind it. A failed `photo.upload` also
removes its path from the entry op that names it, and a toast says "Photo could not upload".

### Order

- The engine sends ops in `seq` order.
- `exercise.create` sends before the workouts that use it. When the name already exists on the
  server, `createExercise` returns the server's row with a different ID. The engine then rewrites
  the phone's ID to the server's ID in the later queued ops and in the snapshot. The snapshot also
  keeps the mapping (`exerciseAliases`), so a workout saved later with the phone's ID gets the
  server's ID too.
- `photo.upload` sends before the entry op that names the path.
- When the engine drops an entry op in a conflict, it also deletes the photos that only that op
  added. It queues a `photo.remove` for each one that the kept server row does not name.

### One sender at a time

Two desktop tabs share one outbox. The engine takes a Web Lock (`navigator.locks.request(
"habit-journal-sync")`) around each pass, so only one tab sends at a time.

### Known limits

- The rule compares the phone clock with the server clock. Phones set their time from the
  network, so the gap is usually under a second. A phone clock that is off by minutes can pick the
  wrong winner.
- Postgres keeps no time for a deleted entry. An offline edit to an entry that another device
  deleted wins, and the row comes back.
- A subtask deleted on another device can stay in an offline edit's `completed_subtasks`. That
  array has no foreign key, and the app already ignores unknown subtask IDs.
- Two tabs share one outbox, but a tab knows only which op its own engine is sending. A tap in
  tab B can merge into the op that tab A's engine is sending. For example, tab A sends a put of a
  new row, and in tab B you delete that entry: tab B cancels the put and queues no delete. The put
  lands, and the server keeps the row you deleted, with no toast. It shows again after tab B's next
  reload. In a narrower race, tab B queues a newer tap from a stale base, and the engine drops it
  with a false conflict toast.
- An offline sign-out, or one that cannot reach the server, ends the session on this phone only,
  with auth-js's own teardown (`_removeSession`). The server never hears it, so the refresh token
  stays valid there. An online sign-out uses auth-js's default scope, `global`, and also ends the
  user's sessions on other devices. The two paths differ on purpose: a phone must be able to sign
  out with no network.
- Each request has one deadline for the whole answer, body included (10 s for data, 60 s for an
  upload), so a stalled body cannot hold the sync lock. A list that needs more than 10 s of
  transfer fails too. With a snapshot the app answers from it. Right after a sign-in there is no
  snapshot yet, so on a very slow link the first load fails until the signal improves.
- A `photo.upload` that fails with an error the engine cannot sort ("Any other error", for example
  a 403 from a proxy or a storage code it does not know) drops the photo, as *Failures* says: the
  blob is deleted, its path leaves the entry, and the toast says "Photo could not upload". The
  photo cannot be recovered.

## 4. Startup and the session

`SessionGate` (`src/app/page.tsx`) and `gateFor` (`src/lib/pwa/offlineGate.ts`) change:

1. Read the cached user (`getCachedUser`, no network) and check for that user's snapshot.
2. **Cached user and a snapshot:** open the journal from the snapshot at once. Check the session
   in the background with `getUser`:
   - It confirms the user: start the engine.
   - It gives a real "no session" answer, and the queue is empty: show the sign-in form, as today.
   - It gives a real "no session" answer, and changes wait: stay in the journal, with the state
     `signedOut`.
   - Network error: stay in the journal. The engine retries later.
3. **Cached user and no snapshot:** behave as piece 2 does: `getUser`, then the journal, the
   offline screen or the sign-in form.
4. **No cached user:** the sign-in form.

`gateFor` gets one more input, `hasSnapshot`, and its tests cover the new rows.

## 5. Testing

### Unit tests (Vitest, node)

One new devDependency: `fake-indexeddb`. It gives Vitest a real IndexedDB API in memory.

| Unit | What the tests cover |
|---|---|
| `ops.ts` | Merging ops for one key (each row above). Showing pending ops over server data. Copying a returned stamp into later ops for the same key. Rewriting an exercise ID. |
| `sync.ts`, with a fake `SyncRemote` | Each row of the failure table. Each row of the conflict table. The own-tap rebase from the example. A lost response. Exercise ID mapping. Photo order and the cleanup after a dropped entry. The `failed` list with Retry and Discard. The backoff times (fake timers). |
| `idb.ts` | One user's snapshot and queue stay apart from another's. The data survives closing and reopening the database. |
| `offlineStore.ts` | A read stores the remote's answer in the snapshot. On a network error it answers from the snapshot. Logging writes go to the outbox. Offline, setup writes throw "Needs a connection". `photoUrl` returns the blob first. |
| `supabaseStore` additions | The client gets a fake `fetch`, so the tests check the real requests with no network. They cover `getEntry`, `createExercise` with an ID, and `uploadPhotoAt` with "already exists". They also cover the `code` and `status` on `StoreError`. |
| `gateFor` | The new `hasSnapshot` rows. |

### Browser checks (demo mode only)

Run against `next start` with `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=`
empty, in the system Chrome. No check touches Supabase. Playwright's `context.setOffline(true)`
takes the network away. To fake another device, a check edits the demo store's `localStorage`
rows directly.

1. Offline: tick a habit, and the badge shows ☁ 1. Reload the page, and the tick is still there.
   Go online, and the badge clears and the row is in the demo store.
2. Add a photo offline. It shows from the phone. Online, it uploads, and the entry still names it.
3. Log a workout with a new exercise offline. Online, both reach the demo store with the same ID.
4. Conflict: edit offline, then write a newer row into the demo store. Online, the toast shows and
   the newer row stays. Repeat with an older row, and the offline edit wins.
5. Offline, the setup controls show "Needs a connection".
6. Sign out with a waiting change. The dialog asks first. Both buttons do what section 1 says.
7. Cold start with no network and a saved session. The journal opens from the snapshot, not the
   offline screen.
8. The piece-1 phone walks and the piece-2 walks still pass at 390 × 844 and 412 × 915.

### Items carried over from piece 2

- A unit-test harness for the service worker source.
- The 5xx fallback in `networkOrShell`.
- The install-time precache browser check (N2).
- The development unregister promises.
- The tap on a redundant worker.

The 10 s request timeout also covers the slow `getUser` on a weak signal.

### After the deploy, on a real phone

1. Turn on airplane mode in Android with a real session.
2. Log a workout with a photo, and close the app.
3. Turn airplane mode off and open the app.
4. Check that the badge clears and the laptop shows the workout.

The same check on an iPhone covers iOS IndexedDB and Safari's `online` events.

## 6. Files

| File | Change |
|---|---|
| `src/lib/offline/idb.ts`, `ops.ts`, `sync.ts`, `offlineStore.ts`, `syncStatus.ts`, `demoRemote.ts` | New, each with a test file |
| `src/lib/data/types.ts` | `SyncRemote`, `StoreError` with `code` and `status` |
| `src/lib/data/supabaseStore.ts`, `localStore.ts` | `getEntry`, `createExercise(name, id?)`, `uploadPhotoAt`, the shared `photoPath()`, `fail()` keeps the cause |
| `src/lib/supabase/client.ts` | A `fetch` with the 10 s and 60 s timeouts |
| `src/lib/data/index.ts` | `store` is the offline store over the remote |
| `src/lib/hooks/useHabitData.ts` | Opens from the snapshot, then refreshes, and listens to engine events |
| `src/app/page.tsx`, `src/lib/pwa/offlineGate.ts` | The startup rules in section 4 |
| `src/components/sync/SyncBadge.tsx`, `SyncSheet.tsx` | New |
| `src/components/HabitTracker.tsx` | The badge in both headers, the new banner text, the sign-out dialog |
| `src/components/habits/HabitManager.tsx` (with its `ImagePicker`), `src/components/lifts/LiftsView.tsx` (exercise rename) | Setup controls greyed out offline |
| `src/components/entries/EntryPhoto.tsx` | The grey offline box |
| `src/app/sw.js/route.ts`, `src/lib/pwa/swSource.ts` | The piece-2 carry-overs |
| `README.md` | Offline logging and the sync badge |
| `package.json` | `fake-indexeddb` in devDependencies |

## 7. Build order

1. `ops.ts` and `idb.ts`, with their tests.
2. The remote changes: `StoreError` cause, `getEntry`, `createExercise(name, id?)`,
   `uploadPhotoAt`, `photoPath()`, the fetch timeouts, and `demoRemote`.
3. The sync engine, with the fake-remote tests.
4. `offlineStore`, `index.ts`, `useHabitData` and photos.
5. Startup and the session (`SessionGate`, `gateFor`).
6. The UI: `syncStatus`, the badge, the sheet, the banner, setup greyed out, the sign-out dialog,
   the toasts.
7. The piece-2 carry-overs.
8. Browser checks and the README.

## Out of scope

- Habit setup offline: habits (create, rename, recolor, settings, icons, order, delete), subtasks,
  and exercise rename.
- A per-field merge inside one entry. The whole entry for a habit and day wins or loses.
- A server-side tombstone table for deleted entries.
- Correction of the phone clock against the server clock.
- Background Sync in the service worker. The engine runs only while the app is open.
- Reminders (piece 4).
