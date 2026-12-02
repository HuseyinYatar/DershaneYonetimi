package com.dershane.messagingservice.conversation.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dershane.messagingservice.conversation.application.port.in.MessagePhotoView;
import com.dershane.messagingservice.conversation.application.port.in.MessageView;
import com.dershane.messagingservice.conversation.application.port.in.SendMessageCommand;
import com.dershane.messagingservice.conversation.application.port.in.SendMessageUseCase;
import com.dershane.messagingservice.conversation.application.port.in.SendPhotoCommand;
import com.dershane.messagingservice.conversation.application.port.out.LoadMessagePort;
import com.dershane.messagingservice.conversation.application.port.out.PhotoStoragePort;
import com.dershane.messagingservice.conversation.application.port.out.PhotoStoragePort.StoredPhoto;
import com.dershane.messagingservice.conversation.domain.Conversation;
import com.dershane.messagingservice.conversation.domain.Message;
import com.dershane.messagingservice.conversation.domain.MessageType;
import com.dershane.messagingservice.shared.application.Actor;
import com.dershane.messagingservice.shared.domain.DomainException;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PhotoMessageServiceTest {

  private static final Instant NOW = Instant.parse("2026-11-09T08:00:00Z");
  private static final byte[] BYTES = {1, 2, 3};

  @Mock private ConversationAccess access;
  @Mock private PhotoStoragePort photos;
  @Mock private LoadMessagePort loadMessage;
  @Mock private SendMessageUseCase sendMessage;

  private final UUID branchId = UUID.randomUUID();
  private final UUID studentId = UUID.randomUUID();
  private final UUID teacherId = UUID.randomUUID();
  private final Conversation conversation =
      new Conversation(UUID.randomUUID(), 0L, branchId, studentId, teacherId, 4, null);
  private final Actor student = new Actor(studentId, Set.of(Actor.STUDENT), branchId);
  private PhotoMessageService service;

  @BeforeEach
  void setUp() {
    service = new PhotoMessageService(access, photos, loadMessage, sendMessage);
    lenient()
        .when(access.requireParticipant(conversation.getId(), studentId))
        .thenReturn(conversation);
  }

  private Message photoMessage(UUID fileId, boolean deleted) {
    return new Message(
        UUID.randomUUID(),
        0L,
        conversation.getId(),
        1,
        teacherId,
        MessageType.PHOTO,
        null,
        fileId,
        NOW,
        null,
        deleted,
        null,
        NOW);
  }

  private static DomainException thrownBy(Runnable action) {
    return catchThrowableOfType(DomainException.class, action::run);
  }

  // ---------------------------------------------------------------- sending

  @Test
  void aPhotoIsUploadedUnderAFreshIdForBothParticipantsAndThenSent() {
    MessageView sent = mock(MessageView.class);
    when(sendMessage.send(any(), any(), any())).thenReturn(sent);

    MessageView result =
        service.sendPhoto(student, conversation.getId(), new SendPhotoCommand(BYTES, "q7"));

    assertThat(result).isSameAs(sent);
    ArgumentCaptor<UUID> fileId = ArgumentCaptor.forClass(UUID.class);
    ArgumentCaptor<SendMessageCommand> command = ArgumentCaptor.forClass(SendMessageCommand.class);
    var order = inOrder(photos, sendMessage);
    order.verify(photos).store(fileId.capture(), eq(BYTES), eq(Set.of(studentId, teacherId)));
    order.verify(sendMessage).send(eq(student), eq(conversation.getId()), command.capture());
    assertThat(command.getValue().type()).isEqualTo(MessageType.PHOTO);
    assertThat(command.getValue().content()).isEqualTo("q7");
    assertThat(command.getValue().fileId()).isEqualTo(fileId.getValue());
  }

  @Test
  void aCallerWhoMayNotWriteUploadsNothing() {
    doThrow(new DomainException(ErrorCode.ACCOUNT_INACTIVE))
        .when(access)
        .requireActiveCaller(student);

    assertThat(
            thrownBy(
                    () ->
                        service.sendPhoto(
                            student, conversation.getId(), new SendPhotoCommand(BYTES, null)))
                .getErrorCode())
        .isEqualTo(ErrorCode.ACCOUNT_INACTIVE);

    verifyNoInteractions(photos, sendMessage);
  }

  @Test
  void aConversationWithAnInactiveRecipientUploadsNothing() {
    doThrow(new DomainException(ErrorCode.PARTICIPANT_INACTIVE))
        .when(access)
        .requireActiveRecipient(conversation.getId(), teacherId);

    assertThat(
            thrownBy(
                    () ->
                        service.sendPhoto(
                            student, conversation.getId(), new SendPhotoCommand(BYTES, null)))
                .getErrorCode())
        .isEqualTo(ErrorCode.PARTICIPANT_INACTIVE);

    verifyNoInteractions(photos, sendMessage);
  }

  @Test
  void anEmptyFileUploadsNothing() {
    assertThat(
            thrownBy(
                    () ->
                        service.sendPhoto(
                            student, conversation.getId(), new SendPhotoCommand(new byte[0], null)))
                .getErrorCode())
        .isEqualTo(ErrorCode.PHOTO_REQUIRED);

    verifyNoInteractions(photos, sendMessage);
  }

  @Test
  void aFailedUploadSendsNoMessage() {
    doThrow(new DomainException(ErrorCode.FILE_SERVICE_UNAVAILABLE))
        .when(photos)
        .store(any(), any(), any());

    assertThat(
            thrownBy(
                    () ->
                        service.sendPhoto(
                            student, conversation.getId(), new SendPhotoCommand(BYTES, null)))
                .getErrorCode())
        .isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);

    verify(sendMessage, never()).send(any(), any(), any());
  }

  // ---------------------------------------------------------------- reading

  @Test
  void aParticipantGetsThePhotoOfAMessage() {
    UUID fileId = UUID.randomUUID();
    Message message = photoMessage(fileId, false);
    when(loadMessage.findById(message.getId())).thenReturn(Optional.of(message));
    when(photos.load(fileId)).thenReturn(Optional.of(new StoredPhoto(BYTES, "image/png")));

    MessagePhotoView view = service.photo(student, conversation.getId(), message.getId());

    assertThat(view.bytes()).isEqualTo(BYTES);
    assertThat(view.contentType()).isEqualTo("image/png");
  }

  @Test
  void aMessageOfAnotherConversationIsNotFound() {
    Message other =
        new Message(
            UUID.randomUUID(),
            0L,
            UUID.randomUUID(),
            1,
            teacherId,
            MessageType.PHOTO,
            null,
            UUID.randomUUID(),
            NOW,
            null,
            false,
            null,
            NOW);
    when(loadMessage.findById(other.getId())).thenReturn(Optional.of(other));

    assertThat(
            thrownBy(() -> service.photo(student, conversation.getId(), other.getId()))
                .getErrorCode())
        .isEqualTo(ErrorCode.MESSAGE_NOT_FOUND);

    verifyNoInteractions(photos);
  }

  @Test
  void aDeletedMessageHasNoPhoto() {
    Message deleted = photoMessage(UUID.randomUUID(), true);
    when(loadMessage.findById(deleted.getId())).thenReturn(Optional.of(deleted));

    assertThat(
            thrownBy(() -> service.photo(student, conversation.getId(), deleted.getId()))
                .getErrorCode())
        .isEqualTo(ErrorCode.PHOTO_NOT_FOUND);

    verifyNoInteractions(photos);
  }

  @Test
  void aTextMessageHasNoPhoto() {
    Message text =
        new Message(
            UUID.randomUUID(),
            0L,
            conversation.getId(),
            1,
            teacherId,
            MessageType.TEXT,
            "hi",
            null,
            NOW,
            null,
            false,
            null,
            NOW);
    when(loadMessage.findById(text.getId())).thenReturn(Optional.of(text));

    assertThat(
            thrownBy(() -> service.photo(student, conversation.getId(), text.getId()))
                .getErrorCode())
        .isEqualTo(ErrorCode.PHOTO_NOT_FOUND);
  }

  @Test
  void aFileTheFileServiceDoesNotKnowIsNotFound() {
    UUID fileId = UUID.randomUUID();
    Message message = photoMessage(fileId, false);
    when(loadMessage.findById(message.getId())).thenReturn(Optional.of(message));
    when(photos.load(fileId)).thenReturn(Optional.empty());

    assertThat(
            thrownBy(() -> service.photo(student, conversation.getId(), message.getId()))
                .getErrorCode())
        .isEqualTo(ErrorCode.PHOTO_NOT_FOUND);
  }

  @Test
  void aTypeThatIsNotAnImageIsNeverServed() {
    UUID fileId = UUID.randomUUID();
    Message message = photoMessage(fileId, false);
    when(loadMessage.findById(message.getId())).thenReturn(Optional.of(message));
    when(photos.load(fileId)).thenReturn(Optional.of(new StoredPhoto(BYTES, "text/html")));

    assertThat(
            thrownBy(() -> service.photo(student, conversation.getId(), message.getId()))
                .getErrorCode())
        .isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
  }

  @Test
  void aNonParticipantIsRefusedBeforeAnythingIsLoaded() {
    Actor stranger = new Actor(UUID.randomUUID(), Set.of(Actor.STUDENT), branchId);
    when(access.requireParticipant(conversation.getId(), stranger.id()))
        .thenThrow(new DomainException(ErrorCode.CONVERSATION_ACCESS_DENIED));

    assertThat(
            thrownBy(() -> service.photo(stranger, conversation.getId(), UUID.randomUUID()))
                .getErrorCode())
        .isEqualTo(ErrorCode.CONVERSATION_ACCESS_DENIED);

    verifyNoInteractions(loadMessage, photos);
  }
}
