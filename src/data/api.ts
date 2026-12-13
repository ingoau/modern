import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { auth, call, db, storage } from '../lib/firebase'
import { currentWeekId, weekIdOf } from '../lib/weeks'
import { invalidateWeek } from './client'
import { retryFailed } from './live'
import { nextSeenPoint, seenTime } from './seen'
import type { CommentDoc, CoverFont, JournalDoc, MediaDoc, MessageDoc, Permission, PrivateSettings, UserDoc } from './types'

export const uuid = () => crypto.randomUUID().toUpperCase()
export const nowSec = () => Date.now() / 1000

export function myUid(): string {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Not signed in')
  return uid
}

/** Where a piece of media lives. */
export type MediaRef =
  | { kind: 'user'; ownerId: string; weekId: string; mediaId: string }
  | { kind: 'journal'; journalId: string; mediaId: string; ownerId?: string }

export function mediaRefOf(m: Pick<MediaDoc, 'id' | 'creatorId' | 'weekId' | 'journalId'>): MediaRef {
  if (m.journalId) return { kind: 'journal', journalId: m.journalId, mediaId: m.id, ownerId: m.creatorId }
  return { kind: 'user', ownerId: m.creatorId, weekId: m.weekId!, mediaId: m.id }
}

function mediaDocPath(r: MediaRef) {
  return r.kind === 'user'
    ? `users/${r.ownerId}/media/${r.weekId}/items/${r.mediaId}`
    : `journals/${r.journalId}/media/${r.mediaId}`
}

/** Base path holding receivedComments / receivedLikes / commentLikes for this media. */
export function feedbackBase(r: MediaRef) {
  return r.kind === 'user' ? `users/${r.ownerId}` : `journals/${r.journalId}`
}

function callableRef(r: MediaRef) {
  return r.kind === 'user'
    ? { postMediaId: r.mediaId, postWeekId: r.weekId, postOwnerId: r.ownerId }
    : { postMediaId: r.mediaId, postJournalId: r.journalId }
}

function targetFields(r: MediaRef, media?: Partial<MediaDoc> | null) {
  return {
    targetMediaId: r.mediaId,
    targetMediaCreatorId: media?.creatorId ?? (r.kind === 'user' ? r.ownerId : r.ownerId),
    ...(media?.fullSizeURL ? { targetMediaURL: media.fullSizeURL } : {}),
    ...(r.kind === 'user' ? { targetMediaWeekId: r.weekId } : { targetMediaJournalId: r.journalId }),
  }
}

// ───────────────────────── Account & profile ─────────────────────────

export const setUsername = (username: string, onlyIfUnset = false) => call('setUsername', { username, onlyIfUnset })
export const setFullName = (fullName: string) => setDoc(doc(db, 'users', myUid()), { fullName }, { merge: true })
export const setFriendRequestsLocked = (locked: boolean) =>
  setDoc(doc(db, 'users', myUid()), { friendRequestsLocked: locked }, { merge: true })
export const setHomebase = (homebase: string) =>
  setDoc(doc(db, `users/${myUid()}/userInfo/default`), { homebase }, { merge: true })
export const deleteAccount = () => call('deleteUserAccount', null)
export const stripLocationFromAllMedia = () => call('startStripLocationFromAllMedia', null)
export const redeemOfferCode = (code: string) => call('redeemOfferCode', { code })

export async function setProfilePhoto(blob: Blob) {
  const uid = myUid()
  const r = ref(storage, `profilePhotos/${uid}/${uuid()}`)
  await uploadBytes(r, blob, { contentType: blob.type || 'image/jpeg' })
  const url = await getDownloadURL(r)
  await setDoc(doc(db, 'users', uid), { profilePhotoURL: url }, { merge: true })
  return url
}

export const updatePrivateSettings = (patch: Partial<PrivateSettings> | Record<string, unknown>) =>
  setDoc(doc(db, `users/${myUid()}/settings/private`), patch, { merge: true })

export const clearAddress = () => setDoc(doc(db, `users/${myUid()}/settings/private`), { address: deleteField() }, { merge: true })

export async function getUserByUsername(username: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'usernames', username.toLowerCase()))
  return snap.exists() ? (snap.data().uid as string) : null
}

export async function getUser(uid: string): Promise<UserDoc | null> {
  const snap = await getDoc(doc(db, 'users', uid))
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as UserDoc) : null
}

export async function profileWeeks(uid: string): Promise<{ weeks: string[]; isNew?: boolean }> {
  const res = await call<{ weeks?: string[]; isNew?: boolean }>('profileWeeksV2', { uid })
  return { weeks: res?.weeks ?? [], isNew: res?.isNew }
}

export async function getMutualFriends(uid: string): Promise<string[]> {
  const res = await call<{ mutualIds?: string[] }>('getMutualFriends', { uid })
  return res?.mutualIds ?? []
}

// ───────────────────────── Search (Algolia, search-only key set at build time) ─────────────────────────

const ALGOLIA_APP: string = import.meta.env.VITE_ALGOLIA_APP_ID
const ALGOLIA_KEY: string = import.meta.env.VITE_ALGOLIA_KEY

export type SearchHit = { objectID: string; username?: string; fullName?: string; profilePhotoURL?: string }

export async function searchUsers(q: string, signal?: AbortSignal): Promise<SearchHit[]> {
  if (!q.trim()) return []
  const res = await fetch(`https://${ALGOLIA_APP.toLowerCase()}-dsn.algolia.net/1/indexes/users/query`, {
    method: 'POST',
    headers: { 'X-Algolia-API-Key': ALGOLIA_KEY, 'X-Algolia-Application-Id': ALGOLIA_APP },
    body: JSON.stringify({ query: q.trim(), hitsPerPage: 20 }),
    signal,
  })
  if (!res.ok) throw new Error('Search failed')
  const json = (await res.json()) as { hits?: SearchHit[] }
  return json.hits ?? []
}

// ───────────────────────── Friends ─────────────────────────

export const requestFriend = (uid: string) => call('requestFriend', { uid })
export const acceptFriend = (uid: string) => call('acceptFriend', { uid })
export const rejectFriend = (uid: string) => call('rejectFriendRequest', { uid })
export const cancelFriendRequest = (uid: string) => call('cancelFriendRequest', { uid })
export const unfriend = (uid: string) => call('unfriend', { uid })
export const setBlocked = (uid: string, isBlocked: boolean) => call('setUserBlocked', { uid, isBlocked })
export const inviteByPhone = (phoneNumber: string) => call('createInviteRequest', { phoneNumber })

export const setFriendFlags = (
  friendUid: string,
  patch: Partial<{
    hasGivenKey: boolean
    hasMutedInFeed: boolean
    hasDisabledPostNotifications: boolean
    requestHidden: boolean
    requestSeen: boolean
  }>,
) => setDoc(doc(db, `users/${myUid()}/friends/${friendUid}`), patch, { merge: true })

export const hideSuggestion = (uid: string) =>
  setDoc(
    doc(db, `users/${myUid()}/findFriends/suggestedUserState`),
    { hiddenSuggestedFriendIDs: arrayUnion(uid) },
    { merge: true },
  )

// ───────────────────────── Seen state ─────────────────────────

/** Record that photos taken up to `at` (seconds) in `ownerUid`'s week have been seen. */
export const markWeekSeen = (weekId: string, ownerUid: string, at: number) => {
  const me = myUid()
  const seenDoc = doc(db, `users/${me}/seenState/default`)
  const key = `seen_${weekId}_${me}_${ownerUid}`
  // Read the stored point on the server first: another device may be further
  // ahead than this one knows, and the point must never move back.
  return runTransaction(db, async (tx) => {
    const stored = seenTime((await tx.get(seenDoc)).data()?.[key])
    if (nextSeenPoint({ createdAt: at }, stored) !== null) tx.set(seenDoc, { [key]: at }, { merge: true })
  })
}

export const markJournalSeen = (journalId: string) =>
  setDoc(doc(db, `users/${myUid()}/seenState/journals`), { [journalId]: nowSec() }, { merge: true })

// ───────────────────────── Media ─────────────────────────

export type UploadInput = {
  /** The photo itself, or for a video its poster frame. */
  blob: Blob
  width: number
  height: number
  capturedAt: Date
  locationName?: string
  latitude?: number
  longitude?: number
  /** A video, uploaded as-is next to its poster frame. */
  video?: { file: File; durationSeconds: number }
}

/** Stores the poster image at `path`.webp and, for a video, the video file beside it. */
async function storeMedia(path: string, input: UploadInput) {
  const poster = ref(storage, `${path}.webp`)
  await uploadBytes(poster, input.blob, { contentType: input.blob.type || 'image/webp' })
  const fullSizeURL = await getDownloadURL(poster)
  if (!input.video) return { fullSizeURL }
  const { file, durationSeconds } = input.video
  const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'
  const video = ref(storage, `${path}.${ext}`)
  await uploadBytes(video, file, { contentType: file.type || 'video/mp4' })
  return { fullSizeURL, videoURL: await getDownloadURL(video), videoDurationSeconds: durationSeconds }
}

/**
 * Posts a photo to the current week. Photos captured in an earlier week are
 * shared the way the app shares camera-roll memories: into this week, flagged
 * with `memoryType: "memory"` and their original capture time.
 */
export async function uploadToWeek(input: UploadInput): Promise<MediaDoc> {
  const uid = myUid()
  const weekId = currentWeekId()
  const mediaId = uuid()
  const stored = await storeMedia(`media/${uid}/${weekId}/${mediaId}`, input)
  const now = nowSec()
  const captured = input.capturedAt.getTime() / 1000
  const isMemory = weekIdOf(input.capturedAt) !== weekId
  const data: Omit<MediaDoc, 'id'> = {
    creatorId: uid,
    createdAt: isMemory ? now : captured,
    uploadedAt: now,
    uploadedInCurrentWeek: true,
    timeZoneOffset: -new Date().getTimezoneOffset() * 60,
    ...stored,
    imageWidth: input.width,
    imageHeight: input.height,
    ...(isMemory ? { memoryType: 'memory' as const, memoryCreatedAt: captured } : {}),
    ...(input.locationName ? { locationName: input.locationName } : {}),
    ...(input.latitude != null ? { latitude: input.latitude, longitude: input.longitude } : {}),
  }
  await setDoc(doc(db, `users/${uid}/media/${weekId}/items/${mediaId}`), data)
  invalidateWeek(uid, weekId)
  // Posting unlocks friends' weeks ("post to see"); re-open rejected listeners.
  setTimeout(retryFailed, 1500)
  return { id: mediaId, weekId, ...data }
}

export async function uploadToJournal(journalId: string, input: UploadInput): Promise<MediaDoc> {
  const uid = myUid()
  const mediaId = uuid()
  const stored = await storeMedia(`journals/media/${journalId}/${mediaId}`, input)
  const now = nowSec()
  const data: Omit<MediaDoc, 'id'> = {
    creatorId: uid,
    createdAt: input.capturedAt.getTime() / 1000,
    uploadedAt: now,
    uploadedInCurrentWeek: weekIdOf(input.capturedAt) === currentWeekId(),
    timeZoneOffset: -new Date().getTimezoneOffset() * 60,
    ...stored,
    imageWidth: input.width,
    imageHeight: input.height,
    ...(input.locationName ? { locationName: input.locationName } : {}),
    ...(input.latitude != null ? { latitude: input.latitude, longitude: input.longitude } : {}),
  }
  await setDoc(doc(db, `journals/${journalId}/media/${mediaId}`), data)
  return { id: mediaId, journalId, ...data }
}

export async function deleteMedia(r: MediaRef) {
  await deleteDoc(doc(db, mediaDocPath(r)))
  if (r.kind === 'user') invalidateWeek(r.ownerId, r.weekId)
}

export async function setMediaLocation(r: MediaRef, locationName: string | null) {
  await setDoc(doc(db, mediaDocPath(r)), { locationName: locationName ? locationName : deleteField() }, { merge: true })
  if (r.kind === 'user') invalidateWeek(r.ownerId, r.weekId)
}

export const tagUser = (r: MediaRef, userId: string) => call('tagMediaForUser', { ...callableRef(r), userId })
export const untagUser = (r: MediaRef, userId: string) => call('removeMediaTagForUser', { ...callableRef(r), userId })

export const reportMedia = (r: MediaRef) =>
  call('reportMedia', {
    uid: r.kind === 'user' ? r.ownerId : (r.ownerId ?? ''),
    weekID: r.kind === 'user' ? r.weekId : '',
    mediaID: r.mediaId,
    journalID: r.kind === 'journal' ? r.journalId : '',
  })

export async function createShareLink(r: MediaRef): Promise<string> {
  const ownerId = r.kind === 'user' ? r.ownerId : (r.ownerId ?? '')
  const res = await call<{ slug: string }>('createMediaShareSlug', { postMediaId: r.mediaId, postOwnerId: ownerId })
  return `https://retro.app/m/${res.slug}`
}

// ───────────────────────── Likes & comments ─────────────────────────

export function likeDocPath(r: MediaRef, uid = myUid()) {
  return `${feedbackBase(r)}/receivedLikes/${r.mediaId}_${uid}`
}

export async function like(r: MediaRef, media?: Partial<MediaDoc> | null) {
  const uid = myUid()
  await setDoc(doc(db, likeDocPath(r, uid)), { uid, createdAt: nowSec(), ...targetFields(r, media) })
}

export const unlike = (r: MediaRef) => deleteDoc(doc(db, likeDocPath(r)))

export async function postComment(r: MediaRef, text: string, media?: Partial<MediaDoc> | null, asCaption = false) {
  const uid = myUid()
  const id = uuid()
  const data: Omit<CommentDoc, 'id'> = {
    uid,
    text,
    createdAt: nowSec(),
    ...targetFields(r, media),
    ...(media?.createdAt ? { targetMediaCreatedAt: media.createdAt } : {}),
  } as Omit<CommentDoc, 'id'>
  const batch = writeBatch(db)
  batch.set(doc(db, `${feedbackBase(r)}/receivedComments/${id}`), data)
  if (asCaption) batch.update(doc(db, mediaDocPath(r)), { captionCommentId: id })
  await batch.commit()
  return id
}

export const deleteComment = (r: MediaRef, commentId: string) =>
  deleteDoc(doc(db, `${feedbackBase(r)}/receivedComments/${commentId}`))

/** Deletes the caption comment and clears the post's pointer to it, so no client is left with a dangling id. */
export async function deleteCaption(r: MediaRef, commentId: string) {
  const batch = writeBatch(db)
  batch.delete(doc(db, `${feedbackBase(r)}/receivedComments/${commentId}`))
  batch.update(doc(db, mediaDocPath(r)), { captionCommentId: deleteField() })
  await batch.commit()
}

/**
 * Sets the post's caption. Like the app, an edit rewrites the caption comment in place
 * (keeping its likes); a post without one gets a new caption comment.
 */
export async function saveCaption(r: MediaRef, text: string, media: Partial<MediaDoc> | null, captionId: string | null) {
  if (!captionId) return postComment(r, text, media, true)
  await setDoc(doc(db, `${feedbackBase(r)}/receivedComments/${captionId}`), { text }, { merge: true })
  return captionId
}

export async function likeComment(r: MediaRef, commentId: string) {
  const uid = myUid()
  await setDoc(doc(db, `${feedbackBase(r)}/commentLikes/${commentId}_${uid}`), {
    uid,
    targetMediaId: r.mediaId,
    targetCommentId: commentId,
    createdAt: nowSec(),
    ...(r.kind === 'user' ? { targetMediaWeekId: r.weekId } : { targetMediaJournalId: r.journalId }),
  })
}

export const unlikeComment = (r: MediaRef, commentId: string) =>
  deleteDoc(doc(db, `${feedbackBase(r)}/commentLikes/${commentId}_${myUid()}`))

export async function getLikers(r: MediaRef): Promise<string[]> {
  const snap = await getDocs(
    query(collection(db, `${feedbackBase(r)}/receivedLikes`), where('targetMediaId', '==', r.mediaId)),
  )
  return snap.docs.map((d) => d.data().uid as string)
}

// ───────────────────────── Albums (journals) ─────────────────────────

export const COVER_GRADIENTS = ['64581C', '173374', 'A32006', '974482', '431F1B', '202020', '46641C'] as const

export async function createJournal(opts: {
  name: string
  coverFont?: CoverFont
  coverGradientVariant?: string
  members?: string[]
}): Promise<string> {
  const res = await call<{ journalId: string }>('createJournal', {
    name: opts.name,
    coverGradientVariant: opts.coverGradientVariant ?? COVER_GRADIENTS[0],
    hideCoverName: false,
    sharingPermission: 'all_members',
    editPermission: 'all_members',
    manageMembershipPermission: 'all_members',
    coverFont: opts.coverFont ?? 'roslindale',
    members: opts.members ?? [],
  })
  return res.journalId
}

export const updateJournalCover = (
  journalId: string,
  patch: Partial<Pick<JournalDoc, 'name' | 'coverFont' | 'coverGradientVariant' | 'hideCoverName' | 'profilePhotoURL' | 'mediaSortOrder'>>,
) => setDoc(doc(db, 'journals', journalId), patch, { merge: true })

export async function setJournalCoverPhoto(journalId: string, blob: Blob) {
  const r = ref(storage, `journals/profilePhotos/${myUid()}/${uuid()}`)
  await uploadBytes(r, blob, { contentType: blob.type || 'image/jpeg' })
  const url = await getDownloadURL(r)
  await updateJournalCover(journalId, { profilePhotoURL: url })
}

export const deleteJournal = (journalId: string) => call('deleteJournal', { journalId })
export const addJournalMembers = (journalId: string, uids: string[]) => call('addJournalMembers', { uids, journalId })
export const removeFromJournal = (journalId: string, uid: string) => call('removeFromJournal', { uid, journalId })
export const setJournalAdmin = (journalId: string, uid: string, admin: boolean) =>
  call(admin ? 'makeJournalAdmin' : 'revokeJournalAdmin', { uid, journalId })
export const inviteJournalMember = (journalId: string, phoneNumber: string) =>
  call('inviteJournalMember', { journalId, phoneNumber })
export const revokeJournalInvite = (journalId: string, phoneNumber: string) =>
  call('revokeJournalInvite', { journalId, phoneNumber })
export const resetJournalPublicSlug = (journalId: string) => call('resetJournalPublicSlug', { journalId })
export const clearJournalPublicSlug = (journalId: string) => call('clearJournalPublicSlug', { journalId })
export const setJournalCanJoin = (journalId: string, canJoin: boolean) =>
  call('setJournalCanBeJoinedFromPublicSlug', { journalId, canJoin })
export const setJournalPermission = (
  journalId: string,
  which: 'sharing' | 'edit' | 'manageMembership',
  value: Permission,
) => {
  const fn = {
    sharing: ['updateJournalSharingPermission', 'sharingPermission'],
    edit: ['updateJournalEditPermission', 'editPermission'],
    manageMembership: ['updateJournalManageMembershipPermission', 'manageMembershipPermission'],
  }[which]
  return call(fn[0], { journalId, [fn[1]]: value })
}

export async function getJournalInviteLink(journalId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, `journals/${journalId}/links/inviteSlug`))
  const slug = snap.exists() ? (snap.data().slug as string) : null
  return slug ? `https://retro.app/ji/${slug}_${myUid().slice(0, 7)}` : null
}

export async function addJournalNote(journalId: string, message: string, date: Date) {
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  const id = uuid()
  await setDoc(doc(db, `journals/${journalId}/notes/${id}`), {
    message,
    creatorId: myUid(),
    date: noon.getTime() / 1000,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return id
}

export const updateJournalNote = (journalId: string, noteId: string, message: string) =>
  updateDoc(doc(db, `journals/${journalId}/notes/${noteId}`), { message, updatedAt: serverTimestamp() })
export const deleteJournalNote = (journalId: string, noteId: string) =>
  deleteDoc(doc(db, `journals/${journalId}/notes/${noteId}`))
export const pinJournalNote = (journalId: string, noteId: string, pinned: boolean) =>
  updateDoc(doc(db, `journals/${journalId}/notes/${noteId}`), { pinnedAt: pinned ? serverTimestamp() : deleteField() })

export const setUserJournalFlags = (journalId: string, patch: { pushNotificationsEnabled?: boolean; hasMutedInFeed?: boolean }) =>
  setDoc(doc(db, `users/${myUid()}/journals/${journalId}`), patch, { merge: true })

// ───────────────────────── Messages ─────────────────────────

export async function createThread(memberUids: string[]): Promise<string> {
  const res = await call<{ messageThreadId: string }>('createMessageThread', { members: memberUids })
  return res.messageThreadId
}

export async function getDirectThread(recipientUserId: string): Promise<string> {
  const res = await call<{ messageThreadId: string }>('getCanonicalMessageThreadId', { recipientUserId })
  return res.messageThreadId
}

export const addThreadMembers = (messageThreadId: string, uids: string[]) =>
  call('addMessageThreadMembers', { messageThreadId, uids })
export const leaveThread = (messageThreadId: string) => call('leaveMessageThread', { messageThreadId })

export const renameThread = (threadId: string, name: string) =>
  setDoc(doc(db, `messageThreads/${threadId}`), { name: name.trim() ? name.trim() : deleteField() }, { merge: true })

export async function setThreadPhoto(threadId: string, blob: Blob) {
  const r = ref(storage, `messageThreads/profilePhotos/${myUid()}/${uuid()}`)
  await uploadBytes(r, blob, { contentType: blob.type || 'image/jpeg' })
  const url = await getDownloadURL(r)
  await setDoc(doc(db, `messageThreads/${threadId}`), { profilePhotoURL: url }, { merge: true })
}

export const setThreadFlags = (threadId: string, patch: { pushNotificationsEnabled?: boolean; lastDeletedAt?: unknown }) =>
  setDoc(doc(db, `users/${myUid()}/messageThreads/${threadId}`), patch, { merge: true })

export const deleteThreadForMe = (threadId: string) => setThreadFlags(threadId, { lastDeletedAt: serverTimestamp() })

type OutgoingMessage = Partial<Omit<MessageDoc, 'id' | 'senderId' | 'createdAt' | 'clientCreatedAt' | 'clientMessageId'>> & {
  type: MessageDoc['type']
}

export async function sendMessage(threadId: string, msg: OutgoingMessage) {
  const uid = myUid()
  const ref = doc(collection(db, `messageThreads/${threadId}/messages`))
  const data: Record<string, unknown> = {
    clientMessageId: uuid(),
    senderId: uid,
    createdAt: serverTimestamp(),
    clientCreatedAt: nowSec(),
    ...msg,
  }
  if (typeof data.text === 'string' && !data.text.trim()) delete data.text
  if (!data.replyToMessageId) delete data.replyToMessageId
  await setDoc(ref, data)
  return ref.id
}

export async function sendPhotoMessage(threadId: string, blob: Blob, width: number, height: number, replyToMessageId?: string) {
  const r = ref(storage, `messageThreads/media/${threadId}/${myUid()}/${uuid()}`)
  await uploadBytes(r, blob, { contentType: blob.type || 'image/webp' })
  const url = await getDownloadURL(r)
  return sendMessage(threadId, {
    type: 'photo',
    clientPhotoURL: url,
    photoURL: url,
    photoWidthPx: width,
    photoHeightPx: height,
    replyToMessageId,
  })
}

/** "Reply privately" to a post; creates the 1:1 thread if needed. */
export async function replyPrivately(r: MediaRef, recipientUserId: string, text: string) {
  return call<{ messageThreadId: string; messageId: string }>('sendMessage', {
    clientMessageId: uuid(),
    senderId: myUid(),
    clientCreatedAt: nowSec(),
    ...(text.trim() ? { text: text.trim() } : {}),
    type: 'post',
    postOwnerId: r.kind === 'user' ? r.ownerId : (r.ownerId ?? ''),
    postMediaId: r.mediaId,
    ...(r.kind === 'user' ? { postWeekId: r.weekId } : { postJournalId: r.journalId }),
    recipientUserId,
  })
}

export async function setReaction(threadId: string, messageId: string, emoji: string | null) {
  const uid = myUid()
  await setDoc(
    doc(db, `messageThreads/${threadId}/reactions/uidToReactions`),
    { [uid]: { [messageId]: emoji ?? deleteField() } },
    { merge: true },
  )
}

export const markThreadSeen = (threadId: string) =>
  setDoc(doc(db, `messageThreads/${threadId}/seenState/items`), { [myUid()]: serverTimestamp() }, { merge: true })

export const setTyping = (threadId: string, typing: boolean) =>
  setDoc(
    doc(db, `messageThreads/${threadId}/typingIndicator/items`),
    { [myUid()]: typing ? serverTimestamp() : deleteField() },
    { merge: true },
  )

export async function latestMessage(threadId: string): Promise<MessageDoc | null> {
  const snap = await getDocs(query(collection(db, `messageThreads/${threadId}/messages`), orderBy('createdAt', 'desc'), limit(1)))
  const d = snap.docs[0]
  return d ? ({ id: d.id, ...d.data() } as MessageDoc) : null
}
