package com.jwebmp.testing.test;

import com.jwebmp.testing.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.net.ConnectException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BaseIntegrationTestContractTest {
    @Test
    void acceptsPageAndClosesTheListener() throws Exception {
        var fixture = new HtmlFixture();
        fixture.verifyPage("Test fixture body");

        assertListenerClosed(fixture.servedUri);
    }

    @Test
    void rejectsPageMissingExpectedBodyText() {
        var failure = assertThrows(AssertionError.class, () -> new HtmlFixture().verifyPage("Missing fixture text"));

        assertTrue(failure.getMessage().contains("Missing fixture text"));
    }

    @Test
    void closesTheListenerWhenStructureValidationFails() {
        var fixture = new HtmlFixture("<!doctype html><html><body>Test fixture body</body></html>");
        var failure = assertThrows(AssertionError.class, () -> fixture.verifyPage("Test fixture body"));

        assertTrue(failure.getMessage().contains("head element"));
        assertListenerClosed(fixture.servedUri);
    }

    private static void assertListenerClosed(URI servedUri) {
        assertNotNull(servedUri, "The loopback HTTP request must have reached the fixture");
        assertThrows(ConnectException.class, () -> {
            try (var socket = new Socket()) {
                socket.connect(new InetSocketAddress(servedUri.getHost(), servedUri.getPort()), 2000);
            }
        });
    }

    private static final class HtmlFixture extends BaseIntegrationTest {
        private final String html;
        private URI servedUri;

        private HtmlFixture() {
            this("<!doctype html><html><head><title>Fixture</title></head><body>Test fixture body</body></html>");
        }

        private HtmlFixture(String html) {
            this.html = html;
        }

        @Override
        protected String htmlSupplier() {
            return html;
        }

        @Override
        protected void maybeValidateWithBrowserStackSDK(String url, HttpResponse<String> response) {
            servedUri = URI.create(url);
        }

        void verifyPage(String expectedText) throws Exception {
            runHttpServerSmoke(expectedText);
        }
    }
}
