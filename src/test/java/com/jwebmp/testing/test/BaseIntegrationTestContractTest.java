package com.jwebmp.testing.test;

import com.jwebmp.testing.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BaseIntegrationTestContractTest {
    @Test
    void acceptsPageWithExpectedBodyText() throws Exception {
        new HtmlFixture().verifyPage("Test fixture body");
    }

    @Test
    void rejectsPageMissingExpectedBodyText() {
        var failure = assertThrows(AssertionError.class, () -> new HtmlFixture().verifyPage("Missing fixture text"));

        assertTrue(failure.getMessage().contains("Missing fixture text"));
    }

    private static final class HtmlFixture extends BaseIntegrationTest {
        @Override
        protected String htmlSupplier() {
            return "<!doctype html><html><head><title>Fixture</title></head><body>Test fixture body</body></html>";
        }

        void verifyPage(String expectedText) throws Exception {
            runHttpServerSmoke(expectedText);
        }
    }
}
