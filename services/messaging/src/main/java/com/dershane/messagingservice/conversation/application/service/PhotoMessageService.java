package com.dershane.messagingservice.conversation.application.service;

import com.dershane.messagingservice.conversation.application.port.in.MessagePhotoQuery;
import com.dershane.messagingservice.conversation.application.port.in.MessagePhotoView;
import com.dershane.messagingservice.conversation.application.port.in.MessageView;
import com.dershane.messagingservice.conversation.application.port.in.SendMessageCommand;
import com.dershane.messagingservice.conversation.application.port.in.SendMessageUseCase;
import com.dershane.messagingservice.conversation.application.port.in.SendPhotoCommand;
import com.dershane.messagingservice.conversation.application.port.in.SendPhotoUseCase;
import com.dershane.messagingservice.conversation.application.port.out.LoadMessagePort;
import com.dershane.messagingservice.conversation.application.port.out.PhotoStoragePort;
import com.dershane.messagingservice.conversation.domain.Conversation;
import com.dershane.messagingservice.conversation.domain.Message;
import com.dershane.messagingservice.conversation.domain.MessageType;
import com.dershane.messagingservice.shared.application.Actor;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import com.dershane.messagingservice.shared.domain.Rejections;
import io.micrometer.observation.annotation.Observed;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Chat photos. Deliberately not transactional: no database transaction or row lock may stay open
 * while the file service is called. The message itself is written by {@link SendMessageUseCase},
 * which is transactional and checks everything again.
 */
@Slf4j
@Service
@RequiredArgsConstructor
class PhotoMessageService implements SendPhotoUseCase, MessagePhotoQuery {

  private static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

  private final ConversationAccess access;
  private final PhotoStoragePort photos;
  private final LoadMessagePort loadMessage;
  private final SendMessageUseCase sendMessage;

  @Override
  @Observed(name = "message.send_photo")
  public MessageView sendPhoto(Actor actor, UUID conversationId, SendPhotoCommand command) {
    Conversation conversation = access.requireParticipant(conversationId, actor.id());
    UUID recipientId = conversation.otherParticipant(actor.id());
    // Before the upload: someone who may not write must not be able to fill the file store.
    access.requireActiveCaller(actor);
    access.requireActiveRecipient(conversationId, recipientId);
    if (command.bytes().length == 0) {
      throw Rejections.reject(
          log,
          ErrorCode.PHOTO_REQUIRED,
          "The photo is empty",
          "conversationId",
          conversationId,
          "senderId",
          actor.id());
    }

    // The id is picked here, never by the client: it could name somebody else's photo.
    UUID fileId = UUID.randomUUID();
    photos.store(fileId, command.bytes(), Set.of(actor.id(), recipientId));
    // An orphaned file (the send below fails) is a known limit; nothing deletes files.
    return sendMessage.send(
        actor,
        conversationId,
        new SendMessageCommand(MessageType.PHOTO, command.caption(), fileId));
  }

  @Override
  @Observed(name = "message.photo")
  public MessagePhotoView photo(Actor actor, UUID conversationId, UUID messageId) {
    access.requireParticipant(conversationId, actor.id());
    Message message =
        loadMessage
            .findById(messageId)
            .filter(m -> m.getConversationId().equals(conversationId))
            .orElseThrow(
                () ->
                    Rejections.reject(
                        log,
                        ErrorCode.MESSAGE_NOT_FOUND,
                        "Message does not exist in this conversation",
                        "conversationId",
                        conversationId,
                        "messageId",
                        messageId));
    if (message.getType() != MessageType.PHOTO
        || message.isDeleted()
        || message.getFileId() == null) {
      throw Rejections.reject(
          log,
          ErrorCode.PHOTO_NOT_FOUND,
          "The message has no photo to show",
          "messageId",
          messageId);
    }
    var stored =
        photos
            .load(message.getFileId())
            .orElseThrow(
                () ->
                    Rejections.reject(
                        log,
                        ErrorCode.PHOTO_NOT_FOUND,
                        "The file service has no file for the message",
                        "messageId",
                        messageId,
                        "fileId",
                        message.getFileId()));
    if (!IMAGE_TYPES.contains(stored.contentType())) {
      throw Rejections.fail(
          log,
          ErrorCode.FILE_SERVICE_UNAVAILABLE,
          "The file service returned a type that is not a chat photo",
          null,
          "messageId",
          messageId,
          "contentType",
          stored.contentType());
    }
    return new MessagePhotoView(stored.bytes(), stored.contentType());
  }
}
