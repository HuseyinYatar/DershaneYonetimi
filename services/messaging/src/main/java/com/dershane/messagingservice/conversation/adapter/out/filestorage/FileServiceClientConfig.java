package com.dershane.messagingservice.conversation.adapter.out.filestorage;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * The HTTP client for the file service: it fails fast, so a slow file service cannot hold requests.
 */
@Configuration(proxyBeanMethods = false)
class FileServiceClientConfig {

  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
  // The gateway gives up after 30 s; a photo is at most 10 MiB.
  private static final Duration READ_TIMEOUT = Duration.ofSeconds(15);

  @Bean
  RestClient fileServiceRestClient(FileServiceProperties properties) {
    // HTTP/1.1 only: the JDK client's default h2c upgrade makes uvicorn lose request bodies.
    JdkClientHttpRequestFactory factory =
        new JdkClientHttpRequestFactory(
            HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(CONNECT_TIMEOUT)
                .build());
    factory.setReadTimeout(READ_TIMEOUT);
    return RestClient.builder().baseUrl(properties.url()).requestFactory(factory).build();
  }
}
