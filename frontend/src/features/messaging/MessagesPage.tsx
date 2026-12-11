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
      {/* Phones: the panel ends 0.5rem above the tab bar (3.75rem plus its safe-area padding).
          Above it: shell padding, top bar and margin (5.25rem), with the list also the page header
          (5.625rem). The negative margin takes back the part of the shell's pb-28 that would
          otherwise make the page scroll. */}
      <div
        className={cn(
          "grid gap-4 max-md:mb-[min(0px,calc(max(10px,env(safe-area-inset-bottom))-2.75rem))] lg:mt-6 lg:h-[calc(100dvh-15rem)] lg:grid-cols-[minmax(300px,380px)_1fr]",
          conversationId
            ? "h-[calc(100dvh-9.5rem-max(10px,env(safe-area-inset-bottom)))] md:h-[calc(100dvh-9rem)]"
            : "mt-6 h-[calc(100dvh-15.125rem-max(10px,env(safe-area-inset-bottom)))] md:h-[calc(100dvh-15rem)]",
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
