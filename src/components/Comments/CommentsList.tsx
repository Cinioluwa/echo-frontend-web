import { useState, useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import { commentService } from "../../api/services";
import type { Comment } from "../../api/types";
import {
    applyLoadedComments,
    commentIds,
    countComments,
    hasComment,
    removeReply,
    upsertOnTop,
    upsertReply,
} from "../../utils/liveUpdates";
import CommentItem from "./CommentItem";

interface Props {
    targetType: "ping" | "wave";
    targetId: string;
    onCommentDeleted?: (commentId: string | number, newTotal?: number) => void;
    onCommentsLoaded?: (totalCount: number, comments: Comment[]) => void;
    onReplyAdded?: () => void;
}

export interface CommentsListHandle {
    refresh: (silent?: boolean) => void;
    /** Adds a comment the viewer just posted. Returns false if it was already listed. */
    addComment: (comment: Comment) => boolean;
    /** Adds a live comment or reply. Returns false if it was already listed. */
    addLiveComment: (comment: Comment, parentCommentId?: string | number) => boolean;
    removeComment: (commentId: string | number) => void;
    getCommentsCount: () => number;
}

const CommentsList = forwardRef<CommentsListHandle, Props>(({ targetType, targetId, onCommentDeleted, onCommentsLoaded, onReplyAdded }, ref) => {
    const [comments, setComments] = useState<Comment[]>([]);
    // Always the latest list, so two events landing before a render can't both
    // count the same comment as new.
    const commentsRef = useRef<Comment[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
    const [hasLoadError, setHasLoadError] = useState(false);

    const updateComments = (next: Comment[]) => {
        commentsRef.current = next;
        setComments(next);
    };

    const fetchComments = async (silent = false) => {
        if (!silent && !hasLoadedOnce) {
            setIsLoading(true);
        }
        setHasLoadError(false);
        const idsAtRequest = commentIds(commentsRef.current);

        try {
            // Using the API endpoint structure: /pings/:pingId/comments or /waves/:waveId/comments
            const response = await commentService.getComments(targetType, targetId, {
                page: 1,
                limit: 50,
            });

            const loaded = applyLoadedComments(response.data || [], commentsRef.current, idsAtRequest);
            updateComments(loaded);
            setHasLoadedOnce(true);

            onCommentsLoaded?.(countComments(loaded), loaded);
        } catch (err) {
            console.error("Failed to fetch comments:", err);
            if (!silent && !hasLoadedOnce) {
                setHasLoadError(true);
            }
        } finally {
            setIsLoading(false);
        }
    };

    // Intentionally keyed on the target only: this is a load-once-per-target
    // effect. `fetchComments` closes over `hasLoadedOnce` (a first-load flag) and
    // `onCommentsLoaded` (an inline callback from the parent), so listing them
    // would retrigger the effect on every render and loop forever.
    useEffect(() => {
        setHasLoadedOnce(false);
        fetchComments();
    }, [targetType, targetId]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleDeleteComment = (commentId: string | number) => {
        const next = commentsRef.current.filter((c) => String(c.id) !== String(commentId));
        updateComments(next);
        onCommentDeleted?.(commentId, countComments(next));
    };

    const handleReplyAdded = (parentCommentId: string | number, reply: Comment) => {
        const isNew = !hasComment(commentsRef.current, reply.id);
        updateComments(upsertReply(commentsRef.current, parentCommentId, reply));
        if (isNew) onReplyAdded?.();
    };

    const handleReplyDeleted = (parentCommentId: string | number, replyId: string | number) => {
        const next = removeReply(commentsRef.current, parentCommentId, replyId);
        updateComments(next);
        onCommentDeleted?.(replyId, countComments(next));
    };

    // Expose refresh, optimistic-add, and optimistic-remove to parent
    useImperativeHandle(ref, () => ({
        refresh: (silent = true) => fetchComments(silent),
        addComment: (comment: Comment) => {
            const isNew = !hasComment(commentsRef.current, comment.id);
            updateComments(upsertOnTop(commentsRef.current, comment));
            return isNew;
        },
        addLiveComment: (comment: Comment, parentCommentId?: string | number) => {
            // Keep the copy from the API response if there is one: it knows who posted.
            if (hasComment(commentsRef.current, comment.id)) return false;
            if (parentCommentId === undefined) {
                updateComments(upsertOnTop(commentsRef.current, comment));
                return true;
            }
            if (!hasComment(commentsRef.current, parentCommentId)) return false;
            updateComments(upsertReply(commentsRef.current, parentCommentId, comment));
            return true;
        },
        removeComment: (commentId: string | number) => handleDeleteComment(commentId),
        getCommentsCount: () => countComments(commentsRef.current),
    }));

    if (isLoading && !hasLoadedOnce) {
        return (
            <div className="flex justify-center items-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#F49B31]"></div>
            </div>
        );
    }

    if (hasLoadError && !hasLoadedOnce) {
        return (
            <div className="flex flex-col items-center justify-center gap-1.5 py-7 text-center">
                <p className="text-[14px] text-white">Failed to load comments</p>
                <button
                    onClick={() => fetchComments(false)}
                    className="text-xs text-white underline hover:opacity-80"
                >
                    Try again
                </button>
            </div>
        );
    }

    if (comments.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center gap-1.5 py-7 md:py-8 text-center">
                <p className="text-[15px] font-semibold text-white tracking-wide">No comments yet</p>
                <p className="text-[13px] font-medium text-white/90">Be the first to comment!</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-[15px] pr-1">
            {comments.map((comment) => (
                <CommentItem
                    key={comment.id}
                    comment={comment}
                    onRefresh={() => fetchComments(true)}
                    onDelete={handleDeleteComment}
                    onReplyAdded={handleReplyAdded}
                    onReplyDeleted={handleReplyDeleted}
                    pingId={targetId}
                />
            ))}
        </div>
    );
});

CommentsList.displayName = "CommentsList";

export default CommentsList;
