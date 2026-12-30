/**
 * CommentsPanel
 * Figma ref: Right column in desktop detail (3643:8353), bottom section mobile (4139:10022)
 * Phase: 3
 *
 * On desktop: rendered in the right-aside slot of Layout.tsx.
 * On mobile: rendered inline below the wave list in PingDetail.
 */
import { useCallback, useRef, useState, useEffect } from "react";
import { CommentsList, CommentInput } from "./Comments";
import type { CommentsListHandle } from "./Comments/CommentsList";
import type { Comment } from "../api/types";
import { getSocket } from "../api/socket";
import { useSocketReconnect } from "../hooks/useSocketReconnect";
import { useAuthStore, usePingsStore } from "../stores";
import { toViewerComment } from "../utils/liveUpdates";

interface Props {
  pingId: string;
  className?: string;
  isDrawer?: boolean;
  initialCount?: number;
  readOnly?: boolean;
  onAccountRequired?: () => void;
}

const CommentsPanel = ({
  pingId,
  className = "",
  isDrawer = false,
  initialCount = 0,
  readOnly = false,
  onAccountRequired,
}: Props) => {
  const commentsListRef = useRef<CommentsListHandle>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [commentsCount, setCommentsCount] = useState(initialCount);
  const commentsCountRef = useRef(initialCount);
  const updatePing = usePingsStore((state) => state.updatePing);

  const showCount = useCallback((count: number) => {
    commentsCountRef.current = count;
    setCommentsCount(count);
  }, []);

  // Shows the count here and on the ping card. The desktop panel stays mounted
  // under the mobile drawer, so both hear every live comment: the store gets the
  // resulting total rather than "+1" to keep it from being counted twice.
  const shareCount = useCallback(
    (count: number) => {
      showCount(count);

      const currentPing = usePingsStore.getState().pingsById[pingId];
      if (!currentPing) return;

      updatePing(pingId, {
        _count: {
          ...(currentPing._count || { waves: 0, surges: 0, comments: 0 }),
          comments: count,
        },
      });
    },
    [pingId, showCount, updatePing],
  );

  // Update count when comments list is ready
  useEffect(() => {
    const timer = setTimeout(() => {
      showCount(Math.max(commentsCountRef.current, commentsListRef.current?.getCommentsCount() ?? 0));
    }, 100); // Small delay to let CommentsList load first

    return () => clearTimeout(timer);
  }, [pingId, showCount]);

  useEffect(() => {
      if (initialCount > commentsCount) {
          showCount(initialCount);
      }
  }, [initialCount, commentsCount, showCount]);

  // ── Live comments ─────────────────────────────────────────────────────────
  // PingDetail joins the ping's room; this listens for what the room sends.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const addLive = (comment: Comment, parentCommentId?: string | number) => {
      if (String(comment.pingId) !== pingId) return;
      const viewerId = useAuthStore.getState().user?.id;
      const isNew = commentsListRef.current?.addLiveComment(
        toViewerComment(comment, viewerId),
        parentCommentId,
      );
      if (isNew) shareCount(commentsCountRef.current + 1);
    };

    const handleCommentCreated = (comment: Comment) => addLive(comment);
    const handleReplyCreated = ({
      parentCommentId,
      reply,
    }: {
      parentCommentId: number;
      reply: Comment;
    }) => addLive(reply, parentCommentId);

    socket.on("comment:created", handleCommentCreated);
    socket.on("comment:reply:created", handleReplyCreated);

    return () => {
      socket.off("comment:created", handleCommentCreated);
      socket.off("comment:reply:created", handleReplyCreated);
    };
  }, [pingId, shareCount]);

  useSocketReconnect(() => commentsListRef.current?.refresh(true));

  // Prevent outer page scrolling when there's nothing to scroll in the comment section
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const onWheel = (e: WheelEvent) => {
      const el = scrollContainerRef.current;
      if (!el) return;

      const isScrollable = el.scrollHeight > el.clientHeight + 1;
      if (!isScrollable) {
        // Nothing to scroll through — prevent outer page from scrolling
        e.preventDefault();
      }
    };

    panel.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      panel.removeEventListener("wheel", onWheel);
    };
  }, []);

  const handleCommentAdded = (comment: Comment) => {
    // No refetch, no loading flash. Not new if its live event got here first.
    const isNew = commentsListRef.current?.addComment(comment);
    if (isNew) shareCount(commentsCountRef.current + 1);
  };

  const handleReplyAdded = () => shareCount(commentsCountRef.current + 1);

  const handleCommentsLoaded = (count: number) => shareCount(count);

  const handleCommentDeleted = (_commentId: string | number, newTotal?: number) => {
    shareCount(newTotal ?? Math.max(0, commentsCountRef.current - 1));
  };

  return (
    <div
      ref={panelRef}
      className={`${
        isDrawer
          ? "bg-[#FEF5EA] rounded-t-[30px] h-full"
          : "bg-[#FFC37B] rounded-[24px] md:rounded-[28px] h-auto"
      } flex flex-col w-full overflow-hidden overscroll-contain ${className}`}
    >
      {/* Header */}
      <h2
        className={`font-[Poppins,sans-serif] font-semibold shrink-0 ${
          isDrawer
            ? "text-[#4A3728] text-center text-[20px] pt-[10px] px-[15px] pb-2.5 bg-white border-b border-[#F4E3C9]"
            : "bg-[#F49B31] text-white px-[14px] py-[16px] text-lg"
        }`}
      >
        Comments
        <span
          className={`ms-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[13px] font-semibold leading-none tabular-nums ${
            isDrawer ? "bg-[#F49B31] text-white" : "bg-white text-[#F49B31]"
          }`}
        >
          {commentsCount}
        </span>
      </h2>

      {/* Scrollable comments list */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] px-[15px] ${
          isDrawer ? "mt-3 pb-3" : "pt-3 pb-4"
        }`}
      >
        <CommentsList
          ref={commentsListRef}
          targetType="ping"
          targetId={pingId}
          onCommentDeleted={handleCommentDeleted}
          onCommentsLoaded={handleCommentsLoaded}
          onReplyAdded={handleReplyAdded}
        />
      </div>

      {/* Comment input */}
      <div
        className={`shrink-0 ${
          isDrawer ? "bg-[#f49b31] pt-2 border-t border-[#e8b35b]" : "bg-[#f49b31]"
        }`}
      >
        <CommentInput
          targetType="ping"
          targetId={pingId}
          onCommentAdded={handleCommentAdded}
          isDrawer={isDrawer}
          readOnly={readOnly}
          onAccountRequired={onAccountRequired}
        />
      </div>
    </div>
  );
};

export default CommentsPanel;
