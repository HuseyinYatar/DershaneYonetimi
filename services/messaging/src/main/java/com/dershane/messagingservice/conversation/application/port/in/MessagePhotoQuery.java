package com.dershane.messagingservice.conversation.application.port.in;

import com.dershane.messagingservice.shared.application.Actor;
import java.util.UUID;

public interface MessagePhotoQuery {

  /** The photo of a message, for a participant of its conversation. */
  MessagePhotoView photo(Actor actor, UUID conversationId, UUID messageId);
}
