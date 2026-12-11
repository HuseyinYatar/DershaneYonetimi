package com.dershane.messagingservice.conversation.application.service;

import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.Mockito.when;

import com.dershane.messagingservice.conversation.application.port.out.LoadConversationPort;
import com.dershane.messagingservice.directory.application.port.in.DirectoryEntryView;
import com.dershane.messagingservice.directory.application.port.in.DirectoryRole;
import com.dershane.messagingservice.directory.application.port.in.UserDirectoryQuery;
import com.dershane.messagingservice.shared.application.Actor;
import com.dershane.messagingservice.shared.domain.DomainException;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ConversationAccessTest {

  @Mock private LoadConversationPort conversations;
  @Mock private UserDirectoryQuery directory;

  private final UUID branchId = UUID.randomUUID();
  private final UUID studentId = UUID.randomUUID();
  private final UUID teacherId = UUID.randomUUID();
  private final UUID conversationId = UUID.randomUUID();
  private final Actor student = new Actor(studentId, Set.of(Actor.STUDENT), branchId);

  private ConversationAccess access() {
    return new ConversationAccess(conversations, directory);
  }

  private static DirectoryEntryView entry(UUID id, DirectoryRole role, boolean active) {
    return new DirectoryEntryView(id, role, UUID.randomUUID(), "N", "N", active);
  }

  @Test
  void aCallerWhoseAccountWasDeactivatedCannotWrite() {
    when(directory.find(studentId))
        .thenReturn(Optional.of(entry(studentId, DirectoryRole.STUDENT, false)));

    assertThatExceptionOfType(DomainException.class)
        .isThrownBy(() -> access().requireActiveCaller(student))
        .extracting(DomainException::getErrorCode)
        .isEqualTo(ErrorCode.ACCOUNT_INACTIVE);
  }

  @Test
  void aConversationWithAnInactiveRecipientIsReadOnly() {
    when(directory.find(teacherId))
        .thenReturn(Optional.of(entry(teacherId, DirectoryRole.TEACHER, false)));

    assertThatExceptionOfType(DomainException.class)
        .isThrownBy(() -> access().requireActiveRecipient(conversationId, teacherId))
        .extracting(DomainException::getErrorCode)
        .isEqualTo(ErrorCode.PARTICIPANT_INACTIVE);
  }

  @Test
  void activeAndUnknownUsersPass() {
    when(directory.find(studentId)).thenReturn(Optional.empty());
    when(directory.find(teacherId))
        .thenReturn(Optional.of(entry(teacherId, DirectoryRole.TEACHER, true)));

    assertThatNoException()
        .isThrownBy(
            () -> {
              access().requireActiveCaller(student);
              access().requireActiveRecipient(conversationId, teacherId);
            });
  }
}
