package dev.spendly.app;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

import static org.junit.Assert.*;

public class WebUpdatesTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    private static byte[] archive(String... names) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream output = new ZipOutputStream(bytes)) {
            for (String name : names) {
                output.putNextEntry(new ZipEntry(name));
                output.write(1);
                output.closeEntry();
            }
        }
        return bytes.toByteArray();
    }

    private static String digest(byte[] data) throws Exception {
        StringBuilder result = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) result.append(String.format("%02x", b));
        return result.toString();
    }

    @Test public void comparesNumericVersionsAndRejectsMalformedOrOldVersions() {
        assertTrue(WebUpdates.newer("1.4.10", "1.4.9"));
        assertTrue(WebUpdates.newer("2.0.0", "1.99.3"));
        assertFalse(WebUpdates.newer("1.4.8", "1.4.8"));
        assertFalse(WebUpdates.newer("1.4.8", "1.5.0"));
        assertFalse(WebUpdates.newer("../1.4.9", "1.4.8"));
        assertFalse(WebUpdates.newer("99999999999.0.0", "1.4.8"));
    }

    @Test public void supportsOptionalNativeUpgradesButHoldsBackIncompatibleWebChanges() {
        assertTrue(WebUpdates.acceptsWeb(13, 13, 14, "1.5.0", "1.4.8"));
        assertFalse(WebUpdates.acceptsWeb(13, 14, 14, "1.5.0", "1.4.8"));
        assertFalse(WebUpdates.acceptsWeb(14, 14, 13, "1.5.0", "1.4.8"));
        assertFalse(WebUpdates.acceptsWeb(13, 13, 14, "1.4.8", "1.4.8"));
    }

    @Test public void onlyActivatesCompleteUpdatesOnNextOpenAndKeepsPreviousOnFailure() throws Exception {
        File root = folder.getRoot();
        WebUpdates updates = new WebUpdates(root);
        assertNull(updates.open());
        byte[] first = archive("add.html", "login.html", "settings.html", "first.js");
        updates.stage("100.0.0", digest(first), first);
        WebUpdates restart = new WebUpdates(root);
        try (ZipFile active = restart.open()) {
            assertNotNull(active);
            assertThrows(IOException.class, () -> restart.stage("101.0.0", "invalid", first));
            byte[] partial = archive("add.html");
            assertThrows(IOException.class, () -> restart.stage("101.0.0", digest(partial), partial));
            byte[] invalid = archive("add.html", "login.html", "settings.html", "../bad");
            assertThrows(IOException.class, () -> restart.stage("101.0.0", digest(invalid), invalid));
            try (ZipFile previous = new WebUpdates(root).open()) {
                assertNotNull(previous.getEntry("first.js"));
            }
            byte[] second = archive("add.html", "login.html", "settings.html", "second.js");
            restart.stage("101.0.0", digest(second), second);
            assertNotNull(active.getEntry("first.js"));
            assertNull(active.getEntry("second.js"));
            try (ZipFile next = new WebUpdates(root).open()) {
                assertNotNull(next.getEntry("second.js"));
            }
        }
        for (File file : root.listFiles()) Files.write(file.toPath(), new byte[]{1});
        assertNull(new WebUpdates(root).open());
    }
}
