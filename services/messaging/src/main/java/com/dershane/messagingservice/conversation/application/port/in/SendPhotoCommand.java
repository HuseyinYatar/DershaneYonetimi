package com.dershane.messagingservice.conversation.application.port.in;

/** The photo bytes and the optional caption: masked in {@code toString}. */
public record SendPhotoCommand(byte[] bytes, String caption) {

  @Override
  public String toString() {
    return "SendPhotoCommand[size=" + bytes.length + "]";
  }
}
