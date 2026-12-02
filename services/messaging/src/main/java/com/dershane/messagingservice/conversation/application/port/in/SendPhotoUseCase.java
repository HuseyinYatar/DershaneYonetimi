package com.dershane.messagingservice.conversation.application.port.in;

import com.dershane.messagingservice.shared.application.Actor;
import java.util.UUID;

/** Stores the photo in the file service, then sends it as a PHOTO message. */
public interface SendPhotoUseCase {

  MessageView sendPhoto(Actor actor, UUID conversationId, SendPhotoCommand command);
}
