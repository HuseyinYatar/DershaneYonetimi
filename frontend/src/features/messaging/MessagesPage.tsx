import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router";
import { useActor } from "@/auth/useActor";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./ChatPanel";
import { ConversationList } from "./ConversationList";
import { NewConversationDialog } from "./NewConversationDialog";

// Wide screens: list on the left, chat on the right. Narrow screens: one panel at a time
// (/messages is the list, /messages/:id the chat with a back arrow).
export function MessagesPage() {
  const { conversationId } = useParams();
  const actor = useActor();
  const [newChat, setNewChat] = useState(false);
  if (!actor) return null;

  return (
    <>
      <div className={cn(conversationId && "hidden lg:block")}>
        <PageHeader eyebrow="Öğretmen ve öğrenci sohbetleri" title="Mesajlar" />
      </div>
      <div
        className={cn(
          "grid gap-4 lg:mt-6 lg:h-[calc(100dvh-15rem)] lg:grid-cols-[minmax(300px,380px)_1fr]",
          conversationId
            ? "h-[calc(100dvh-12.5rem)] md:h-[calc(100dvh-9rem)]"
            : "mt-6 h-[calc(100dvh-16rem)] md:h-[calc(100dvh-15rem)]",
        )}
      >
        <Card
          as="div"
          className={cn("min-h-0 overflow-hidden", conversationId && "hidden lg:block")}
        >
          <ConversationList
            myId={actor.id}
            selectedId={conversationId}
            onNewChat={() => setNewChat(true)}
          />
        </Card>
        <Card
          as="div"
          className={cn("min-h-0 overflow-hidden", !conversationId && "hidden lg:block")}
        >
          {conversationId ? (
            <ChatPanel key={conversationId} conversationId={conversationId} myId={actor.id} />
          ) : (
            <EmptyState
              icon={MessageCircle}
              title="Bir sohbet seç"
              text="Soldaki listeden bir sohbet seç ya da yeni bir sohbet başlat."
              className="h-full justify-center"
            />
          )}
        </Card>
      </div>
      {newChat && <NewConversationDialog onClose={() => setNewChat(false)} />}
    </>
  );
}
