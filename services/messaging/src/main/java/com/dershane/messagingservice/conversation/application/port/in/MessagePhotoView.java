package com.dershane.messagingservice.conversation.application.port.in;

/** The bytes of a chat photo: masked in {@code toString}. */
public record MessagePhotoView(byte[] bytes, String contentType) {

  @Override
  public String toString() {
    return "MessagePhotoView[contentType=" + contentType + "]";
  }
}
