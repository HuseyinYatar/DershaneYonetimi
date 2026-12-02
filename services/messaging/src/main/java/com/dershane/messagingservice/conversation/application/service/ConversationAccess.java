package com.dershane.messagingservice.conversation.application.service;

import com.dershane.messagingservice.conversation.application.port.out.LoadConversationPort;
import com.dershane.messagingservice.conversation.domain.Conversation;
import com.dershane.messagingservice.directory.application.port.in.UserDirectoryQuery;
import com.dershane.messagingservice.shared.application.Actor;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import com.dershane.messagingservice.shared.domain.Rejections;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * Loads a conversation and checks that the caller takes part in it, and that neither side is a
 * deactivated account.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class ConversationAccess {

  private final LoadConversationPort conversations;
  private final UserDirectoryQuery directory;

  Conversation requireParticipant(UUID conversationId, UUID userId) {
    Conversation conversation =
        conversations
            .findById(conversationId)
            .orElseThrow(
                () ->
                    Rejections.reject(
                        log,
                        ErrorCode.CONVERSATION_NOT_FOUND,
                        "Conversation does not exist",
                        "conversationId",
                        conversationId));
    if (!conversation.isParticipant(userId)) {
      throw Rejections.reject(
          log,
          ErrorCode.CONVERSATION_ACCESS_DENIED,
          "Caller is not a participant of the conversation",
          "conversationId",
          conversationId,
          "callerId",
          userId);
    }
    return conversation;
  }

  /** A deactivated account whose token has not expired yet must not write or open chats. */
  void requireActiveCaller(Actor actor) {
    directory
        .find(actor.id())
        .filter(entry -> !entry.active())
        .ifPresent(
            entry -> {
              throw Rejections.reject(
                  log,
                  ErrorCode.ACCOUNT_INACTIVE,
                  "The caller's account is inactive",
                  "callerId",
                  actor.id());
            });
  }

  /** A conversation with a deactivated user stays readable but accepts no new messages. */
  void requireActiveRecipient(UUID conversationId, UUID recipientId) {
    directory
        .find(recipientId)
        .filter(entry -> !entry.active())
        .ifPresent(
            entry -> {
              throw Rejections.reject(
                  log,
                  ErrorCode.PARTICIPANT_INACTIVE,
                  "The recipient is inactive",
                  "conversationId",
                  conversationId,
                  "recipientId",
                  recipientId);
            });
  }
}
