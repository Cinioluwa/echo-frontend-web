import { useEffect, useRef } from "react";
import { getSocket } from "../api/socket";

/**
 * Runs `onReconnect` when the live connection comes back after a drop.
 * Events sent while the connection was down are never replayed, so a page that
 * relies on them has to fetch again to catch up.
 */
export function useSocketReconnect(onReconnect: () => void) {
  const latest = useRef(onReconnect);

  useEffect(() => {
    latest.current = onReconnect;
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    let hasConnected = socket.connected;
    const handleConnect = () => {
      if (hasConnected) latest.current();
      hasConnected = true;
    };

    socket.on("connect", handleConnect);
    return () => {
      socket.off("connect", handleConnect);
    };
  }, []);
}
