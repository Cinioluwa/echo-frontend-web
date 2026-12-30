import type { Comment } from "../api/types";

/**
 * Helpers for merging live (socket) items into lists the page has already loaded.
 * The same item can arrive twice, once from the API response and once from the
 * socket, in either order, so everything here is keyed by id.
 */

const sameId = (a: { id: string | number }, b: { id: string | number }) =>
  String(a.id) === String(b.id);

const idsOf = (items: { id: string | number }[]) =>
  new Set(items.map((item) => String(item.id)));

/**
 * The server fills `isOwner` for the person who posted, then sends that same
 * payload to everyone in the room, so it has to be worked out again here.
 * An anonymous author can't be identified, so those are never the viewer's.
 */
export const toViewerComment = (
  comment: Comment,
  viewerId?: number,
): Comment => ({
  ...comment,
  isOwner:
    !comment.isAnonymous &&
    viewerId !== undefined &&
    Number(comment.author?.id) === Number(viewerId),
});

/** Top-level comments plus their replies. */
export const countComments = (comments: Comment[]) =>
  comments.reduce(
    (total, comment) =>
      total + 1 + (comment.replyCount ?? comment.replies?.length ?? 0),
    0,
  );

/** Combines two lists without repeating an id. On a clash, `first` wins. */
export const mergeById = <T extends { id: string | number }>(
  first: T[],
  second: T[],
): T[] => {
  const firstIds = idsOf(first);
  return [...first, ...second.filter((item) => !firstIds.has(String(item.id)))];
};

/** Adds an item on top, or updates it in place if it is already listed. */
export const upsertOnTop = <T extends { id: string | number }>(
  items: T[],
  item: T,
): T[] =>
  items.some((existing) => sameId(existing, item))
    ? items.map((existing) =>
        sameId(existing, item) ? { ...existing, ...item } : existing,
      )
    : [item, ...items];

const withReplies = (comment: Comment, replies: Comment[]): Comment => ({
  ...comment,
  replies,
  replyCount: replies.length,
});

/** Adds a reply under its parent, or updates it if it is already there. */
export const upsertReply = (
  comments: Comment[],
  parentId: string | number,
  reply: Comment,
): Comment[] =>
  comments.map((comment) => {
    if (String(comment.id) !== String(parentId)) return comment;
    const replies = comment.replies ?? [];
    return withReplies(
      comment,
      replies.some((existing) => sameId(existing, reply))
        ? replies.map((existing) =>
            sameId(existing, reply) ? { ...existing, ...reply } : existing,
          )
        : [...replies, reply],
    );
  });

export const removeReply = (
  comments: Comment[],
  parentId: string | number,
  replyId: string | number,
): Comment[] =>
  comments.map((comment) =>
    String(comment.id) === String(parentId)
      ? withReplies(
          comment,
          (comment.replies ?? []).filter(
            (reply) => String(reply.id) !== String(replyId),
          ),
        )
      : comment,
  );

export const hasComment = (comments: Comment[], id: string | number) =>
  comments.some(
    (comment) =>
      String(comment.id) === String(id) ||
      (comment.replies ?? []).some((reply) => String(reply.id) === String(id)),
  );

/**
 * Applies a fresh server list, keeping comments that arrived while the request
 * was in flight (they were not on screen when it was sent, and the response may
 * be too old to include them).
 */
export const applyLoadedComments = (
  loaded: Comment[],
  current: Comment[],
  idsAtRequest: Set<string>,
): Comment[] => {
  const arrivedSince = current.filter(
    (comment) => !idsAtRequest.has(String(comment.id)),
  );
  const loadedIds = idsOf(loaded);
  return [
    ...arrivedSince.filter((comment) => !loadedIds.has(String(comment.id))),
    ...loaded,
  ];
};

export const commentIds = (comments: Comment[]) => idsOf(comments);
