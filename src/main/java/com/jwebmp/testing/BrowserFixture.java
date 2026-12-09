package com.jwebmp.testing;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.TreeMap;

/**
 * Writes a page rendered through a plugin's real public API to {@code target/browser-fixtures/<name>.html}, with the npm
 * dependencies the plugin declares (its {@code @TsDependency} annotations) in {@code <name>.json}. The headless-browser
 * harness in {@code testlib/browser} serves that exact page, installs exactly those packages and drives it in Chrome.
 * <p>
 * The page must not be hand-written to make the browser check pass: render it with the plugin and pass the declared
 * dependencies, so a wrong package, version or script path is what the browser spec catches.
 */
public final class BrowserFixture {

    private BrowserFixture() {
    }

    /**
     * Writes a fixture under the module's {@code target/browser-fixtures} directory.
     *
     * @param name         file stem; letters, digits, dash, underscore and dot only
     * @param html         the rendered page; must not be blank
     * @param dependencies npm package name to exact or ranged version, as declared by the plugin
     * @return the written html file
     */
    public static Path write(String name, String html, Map<String, String> dependencies) {
        if (name == null || !name.matches("[A-Za-z0-9._-]+")) {
            throw new IllegalArgumentException("fixture name must be [A-Za-z0-9._-]+: " + name);
        }
        if (html == null || html.isBlank()) {
            throw new IllegalArgumentException("a browser fixture may not be empty");
        }
        try {
            Path dir = Path.of("target", "browser-fixtures");
            Files.createDirectories(dir);
            Path file = dir.resolve(name + ".html");
            Files.writeString(file, html, StandardCharsets.UTF_8);
            StringBuilder json = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<String, String> e : new TreeMap<>(dependencies == null ? Map.<String, String>of() : dependencies).entrySet()) {
                if (!first) {
                    json.append(',');
                }
                first = false;
                json.append('"').append(escape(e.getKey())).append("\":\"").append(escape(e.getValue())).append('"');
            }
            Files.writeString(dir.resolve(name + ".json"), json.append('}').toString(), StandardCharsets.UTF_8);
            return file;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String escape(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
