package com.dershane.messagingservice.conversation.application.port.out;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Where chat photos live: the file service. Its failures surface as a {@code DomainException}. */
public interface PhotoStoragePort {

  /** Stores the photo under {@code fileId}; only {@code viewerIds} may read it there. */
  void store(UUID fileId, byte[] bytes, Set<UUID> viewerIds);

  /** The photo, or empty when the file service has no such file. */
  Optional<StoredPhoto> load(UUID fileId);

  /** Photo bytes: masked in {@code toString}. */
  record StoredPhoto(byte[] bytes, String contentType) {

    @Override
    public String toString() {
      return "StoredPhoto[contentType=" + contentType + "]";
    }
  }
}
