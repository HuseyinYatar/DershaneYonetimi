package com.dershane.messagingservice.conversation.adapter.out.filestorage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.dershane.messagingservice.conversation.application.port.out.PhotoStoragePort.StoredPhoto;
import com.dershane.messagingservice.shared.domain.DomainException;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class FileServicePhotoAdapterTest {

  private static final String BASE = "http://file-service";
  private static final String TOKEN_URL = "http://keycloak/token";
  private static final byte[] BYTES = {1, 2, 3};

  private final UUID fileId = UUID.randomUUID();
  private final UUID student = UUID.randomUUID();
  private final UUID teacher = UUID.randomUUID();
  private MockRestServiceServer server;
  private FileServicePhotoAdapter adapter;

  @BeforeEach
  void setUp() {
    RestClient.Builder builder = RestClient.builder().baseUrl(BASE);
    server = MockRestServiceServer.bindTo(builder).bufferContent().build();
    adapter =
        new FileServicePhotoAdapter(
            builder.build(),
            new FileServiceProperties(BASE, TOKEN_URL, "messaging-service", "s3cret"));
  }

  private void expectToken(String token, int expiresIn) {
    server
        .expect(once(), requestTo(TOKEN_URL))
        .andExpect(method(HttpMethod.POST))
        .andExpect(content().string(containsString("grant_type=client_credentials")))
        .andExpect(content().string(containsString("client_id=messaging-service")))
        .andExpect(content().string(containsString("client_secret=s3cret")))
        .andRespond(
            withSuccess(
                "{\"access_token\":\"" + token + "\",\"expires_in\":" + expiresIn + "}",
                MediaType.APPLICATION_JSON));
  }

  private void expectPut(String token, HttpStatus answer) {
    server
        .expect(once(), requestTo(BASE + "/api/v1/files/" + fileId))
        .andExpect(method(HttpMethod.PUT))
        .andExpect(header("Authorization", "Bearer " + token))
        .andRespond(withStatus(answer));
  }

  private void expectGet(String token, HttpStatus answer) {
    server
        .expect(once(), requestTo(BASE + "/api/v1/files/" + fileId + "/content"))
        .andExpect(method(HttpMethod.GET))
        .andExpect(header("Authorization", "Bearer " + token))
        .andRespond(withStatus(answer));
  }

  private ErrorCode storeFails() {
    return catchThrowableOfType(
            DomainException.class, () -> adapter.store(fileId, BYTES, Set.of(student, teacher)))
        .getErrorCode();
  }

  @Test
  void aPhotoIsPutWithPurposeViewersAndAConstantFileName() {
    expectToken("tok", 300);
    server
        .expect(once(), requestTo(BASE + "/api/v1/files/" + fileId))
        .andExpect(method(HttpMethod.PUT))
        .andExpect(header("Authorization", "Bearer tok"))
        .andExpect(content().contentTypeCompatibleWith(MediaType.MULTIPART_FORM_DATA))
        .andExpect(content().string(containsString("name=\"purpose\"")))
        .andExpect(content().string(containsString("MESSAGE_PHOTO")))
        .andExpect(content().string(containsString(student.toString())))
        .andExpect(content().string(containsString(teacher.toString())))
        .andExpect(content().string(containsString("name=\"file\"; filename=\"photo\"")))
        .andRespond(withStatus(HttpStatus.CREATED));

    adapter.store(fileId, BYTES, Set.of(student, teacher));

    server.verify();
  }

  @Test
  void anIdenticalRepeatThatTheFileServiceAnswersWith200IsFine() {
    expectToken("tok", 300);
    expectPut("tok", HttpStatus.OK);

    adapter.store(fileId, BYTES, Set.of(student, teacher));

    server.verify();
  }

  @Test
  void theFileServiceRefusalsAreMappedToTheirErrorCodes() {
    expectToken("tok", 300);
    expectPut("tok", HttpStatus.PAYLOAD_TOO_LARGE);
    expectPut("tok", HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    expectPut("tok", HttpStatus.UNPROCESSABLE_CONTENT);
    expectPut("tok", HttpStatus.INTERNAL_SERVER_ERROR);
    expectPut("tok", HttpStatus.FORBIDDEN);
    expectPut("tok", HttpStatus.CONFLICT);

    assertThat(storeFails()).isEqualTo(ErrorCode.PHOTO_TOO_LARGE);
    assertThat(storeFails()).isEqualTo(ErrorCode.UNSUPPORTED_PHOTO_TYPE);
    assertThat(storeFails()).isEqualTo(ErrorCode.INVALID_PHOTO);
    assertThat(storeFails()).isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
    assertThat(storeFails()).isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
    assertThat(storeFails()).isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
  }

  @Test
  void theTokenIsReusedWhileItIsValid() {
    expectToken("tok", 300);
    expectPut("tok", HttpStatus.CREATED);
    expectPut("tok", HttpStatus.CREATED);

    adapter.store(fileId, BYTES, Set.of(student, teacher));
    adapter.store(fileId, BYTES, Set.of(student, teacher));

    server.verify();
  }

  @Test
  void aTokenThatIsAboutToExpireIsRenewed() {
    // 30 s of lifetime is the renewal margin: it is never reused.
    expectToken("short", 30);
    expectPut("short", HttpStatus.CREATED);
    expectToken("second", 300);
    expectPut("second", HttpStatus.CREATED);

    adapter.store(fileId, BYTES, Set.of(student, teacher));
    adapter.store(fileId, BYTES, Set.of(student, teacher));

    server.verify();
  }

  @Test
  void a401MakesOneRetryWithAFreshToken() {
    expectToken("old", 300);
    expectPut("old", HttpStatus.UNAUTHORIZED);
    expectToken("new", 300);
    expectPut("new", HttpStatus.CREATED);

    adapter.store(fileId, BYTES, Set.of(student, teacher));

    server.verify();
  }

  @Test
  void aSecond401IsUnavailableNotAnEndlessLoop() {
    expectToken("old", 300);
    expectPut("old", HttpStatus.UNAUTHORIZED);
    expectToken("new", 300);
    expectPut("new", HttpStatus.UNAUTHORIZED);

    assertThat(storeFails()).isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
    server.verify();
  }

  @Test
  void noTokenFromKeycloakIsUnavailableAndNothingIsSentToTheFileService() {
    server.expect(once(), requestTo(TOKEN_URL)).andRespond(withStatus(HttpStatus.UNAUTHORIZED));

    assertThat(storeFails()).isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
    server.verify();
  }

  @Test
  void aPhotoIsReadWithItsContentTypeWithoutParameters() {
    expectToken("tok", 300);
    server
        .expect(once(), requestTo(BASE + "/api/v1/files/" + fileId + "/content"))
        .andExpect(header("Authorization", "Bearer tok"))
        .andRespond(withSuccess(BYTES, MediaType.parseMediaType("image/PNG; q=0.9")));

    Optional<StoredPhoto> photo = adapter.load(fileId);

    assertThat(photo).isPresent();
    assertThat(photo.get().bytes()).isEqualTo(BYTES);
    assertThat(photo.get().contentType()).isEqualTo("image/png");
  }

  @Test
  void aMissingFileIsEmptyAndAServerErrorIsUnavailable() {
    expectToken("tok", 300);
    expectGet("tok", HttpStatus.NOT_FOUND);
    expectGet("tok", HttpStatus.BAD_GATEWAY);

    assertThat(adapter.load(fileId)).isEmpty();
    assertThat(
            catchThrowableOfType(DomainException.class, () -> adapter.load(fileId)).getErrorCode())
        .isEqualTo(ErrorCode.FILE_SERVICE_UNAVAILABLE);
  }
}
