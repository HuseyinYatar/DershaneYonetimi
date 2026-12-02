package com.dershane.messagingservice.conversation.adapter.in.web.dto;

import jakarta.validation.constraints.Size;

/** A text message. Photos have their own endpoint. Free text: masked in {@code toString}. */
public record SendMessageRequest(@Size(max = 4000) String content) {

  @Override
  public String toString() {
    return "SendMessageRequest[]";
  }
}
