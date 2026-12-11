package com.dershane.messagingservice.conversation.adapter.out.filestorage;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The file service and the Keycloak client messaging uses to call it ({@code
 * messaging.file-service.*}). The secret is masked in {@code toString}.
 */
@ConfigurationProperties("messaging.file-service")
public record FileServiceProperties(
    @DefaultValue("http://localhost:8004") String url,
    @DefaultValue("http://localhost:8180/realms/dershane/protocol/openid-connect/token")
        String tokenUrl,
    @DefaultValue("messaging-service") String clientId,
    @DefaultValue("messaging-service-local-secret") String clientSecret) {

  @Override
  public String toString() {
    return "FileServiceProperties[url=" + url + ", clientId=" + clientId + "]";
  }
}
