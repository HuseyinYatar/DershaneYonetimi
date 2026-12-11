import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { chatSocketUrl, startChatSocket } from "@/api/chatSocket";
import { messagingApi, unwrap } from "@/api/client";
import { applyFrame, resyncAll } from "@/api/queries/messaging";
import { getConfig } from "@/config";

// Keeps one chat socket open for a student or teacher and feeds its frames into the query cache.
// Mounted once, in the authenticated shell; renders nothing.
export function ChatRealtime({ myId }: { myId: string }) {
  const queryClient = useQueryClient();

  useEffect(
    () =>
      startChatSocket({
        getTicket: async () => {
          const { ticket } = await unwrap(messagingApi.POST("/api/v1/chat/tickets"));
          if (!ticket) throw new Error("No chat ticket returned");
          return ticket;
        },
        url: (ticket) => chatSocketUrl(getConfig().apiBaseUrl, ticket),
        onFrame: (frame) => applyFrame(queryClient, frame, myId),
        onOpen: () => resyncAll(queryClient),
      }),
    [queryClient, myId],
  );

  return null;
}
