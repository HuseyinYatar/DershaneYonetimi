package com.dershane.messagingservice.conversation.adapter.out.filestorage;

import com.dershane.messagingservice.conversation.application.port.out.PhotoStoragePort;
import com.dershane.messagingservice.shared.domain.DomainException;
import com.dershane.messagingservice.shared.domain.ErrorCode;
import com.dershane.messagingservice.shared.domain.Rejections;
import java.io.UncheckedIOException;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Chat photos in the file service, called as the {@code messaging-service} Keycloak client (client
 * credentials; the file service hands MESSAGE_PHOTO to that account only). The token is kept until
 * shortly before it expires. Nothing from a request or response (bytes, file names, captions,
 * tokens, bodies) is logged, only ids and status codes.
 */
@Slf4j
@Component
class FileServicePhotoAdapter implements PhotoStoragePort {

  private static final Duration TOKEN_RENEWAL_MARGIN = Duration.ofSeconds(30);
  private static final long DEFAULT_TOKEN_LIFETIME_SECONDS = 60;

  /** What the file service answered; the body only on a successful read. */
  private record Reply(int status, byte[] body, MediaType contentType) {}

  private record Token(String value, long validUntilNanos) {}

  private final RestClient fileService;
  private final FileServiceProperties properties;
  private Token token;

  FileServicePhotoAdapter(RestClient fileServiceRestClient, FileServiceProperties properties) {
    this.fileService = fileServiceRestClient;
    this.properties = properties;
  }

  @Override
  public void store(UUID fileId, byte[] bytes, Set<UUID> viewerIds) {
    MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
    form.add(
        "file",
        new ByteArrayResource(bytes) {
          @Override
          public String getFilename() {
            // A constant: the user's own file name never leaves the browser.
            return "photo";
          }
        });
    form.add("purpose", "MESSAGE_PHOTO");
    viewerIds.forEach(viewer -> form.add("viewerIds", viewer.toString()));

    int status =
        call(
                fileId,
                bearer ->
                    fileService
                        .put()
                        .uri("/api/v1/files/{id}", fileId)
                        .header(HttpHeaders.AUTHORIZATION, bearer)
                        .contentType(MediaType.MULTIPART_FORM_DATA)
                        .body(form)
                        .exchange(
                            (request, response) ->
                                new Reply(response.getStatusCode().value(), null, null)))
            .status();
    if (status == 200 || status == 201) {
      log.atInfo().addKeyValue("fileId", fileId).log("file_service.photo_stored");
      return;
    }
    throw switch (status) {
      case 413 -> rejected(ErrorCode.PHOTO_TOO_LARGE, fileId, status);
      case 415 -> rejected(ErrorCode.UNSUPPORTED_PHOTO_TYPE, fileId, status);
      case 422 -> rejected(ErrorCode.INVALID_PHOTO, fileId, status);
      default -> unavailable("The file service did not store the photo", fileId, status, "none");
    };
  }

  @Override
  public Optional<StoredPhoto> load(UUID fileId) {
    Reply reply =
        call(
            fileId,
            bearer ->
                fileService
                    .get()
                    .uri("/api/v1/files/{id}/content", fileId)
                    .header(HttpHeaders.AUTHORIZATION, bearer)
                    .exchange(
                        (request, response) ->
                            new Reply(
                                response.getStatusCode().value(),
                                response.getStatusCode().is2xxSuccessful()
                                    ? response.getBody().readAllBytes()
                                    : null,
                                response.getHeaders().getContentType())));
    if (reply.status() == 404) {
      return Optional.empty();
    }
    if (reply.status() != 200 || reply.body() == null) {
      throw unavailable(
          "The file service did not hand out the photo", fileId, reply.status(), "none");
    }
    MediaType type = reply.contentType();
    // Without parameters ("; charset=...") so the caller can compare it to a plain list.
    String contentType =
        type == null ? "" : (type.getType() + "/" + type.getSubtype()).toLowerCase(Locale.ROOT);
    return Optional.of(new StoredPhoto(reply.body(), contentType));
  }

  /** Runs the request, once more with a fresh token when the file service answers 401. */
  private Reply call(UUID fileId, Function<String, Reply> request) {
    try {
      Reply first = request.apply("Bearer " + accessToken(false));
      if (first.status() != 401) {
        return first;
      }
      // The token may have been revoked or the clocks differ.
      return request.apply("Bearer " + accessToken(true));
    } catch (RestClientException | UncheckedIOException ex) {
      throw unavailable(
          "The file service could not be reached", fileId, 0, ex.getClass().getSimpleName());
    }
  }

  private synchronized String accessToken(boolean renew) {
    if (!renew && token != null && token.validUntilNanos() - System.nanoTime() > 0) {
      return token.value();
    }
    try {
      MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
      form.add("grant_type", "client_credentials");
      form.add("client_id", properties.clientId());
      form.add("client_secret", properties.clientSecret());
      Map<String, Object> response =
          fileService
              .post()
              .uri(URI.create(properties.tokenUrl()))
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(form)
              .retrieve()
              .body(new ParameterizedTypeReference<>() {});
      if (response == null || !(response.get("access_token") instanceof String accessToken)) {
        throw new IllegalStateException("no access_token in the answer");
      }
      long lifetime =
          response.get("expires_in") instanceof Number seconds
              ? seconds.longValue()
              : DEFAULT_TOKEN_LIFETIME_SECONDS;
      Duration usable = Duration.ofSeconds(lifetime).minus(TOKEN_RENEWAL_MARGIN);
      token = new Token(accessToken, System.nanoTime() + Math.max(usable.toNanos(), 0));
      return accessToken;
    } catch (RestClientException | IllegalStateException ex) {
      // Wrong secret, Keycloak down or an unexpected answer.
      token = null;
      throw Rejections.fail(
          log,
          ErrorCode.FILE_SERVICE_UNAVAILABLE,
          "No token for the file service could be obtained",
          null,
          "clientId",
          properties.clientId(),
          "reason",
          ex.getClass().getSimpleName());
    }
  }

  private static DomainException rejected(ErrorCode code, UUID fileId, int status) {
    return Rejections.reject(
        log, code, "The file service rejected the photo", "fileId", fileId, "status", status);
  }

  private static DomainException unavailable(
      String message, UUID fileId, int status, String reason) {
    return Rejections.fail(
        log,
        ErrorCode.FILE_SERVICE_UNAVAILABLE,
        message,
        null,
        "fileId",
        fileId,
        "status",
        status,
        "reason",
        reason);
  }
}
