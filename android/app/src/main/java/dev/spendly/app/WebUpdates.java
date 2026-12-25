package dev.spendly.app;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

import javax.net.ssl.HttpsURLConnection;

/** Each WebView reads one immutable export. A download never changes a running document. */
final class WebUpdates {
    private static final int MAX_ARCHIVE = 12 * 1024 * 1024;
    private static final String VERSION = "[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}";
    private final File directory;
    private String current = BuildConfig.VERSION_NAME;

    WebUpdates(File directory) {
        this.directory = directory;
    }

    static boolean newer(String candidate, String installed) {
        if (!candidate.matches(VERSION) || !installed.matches(VERSION)) return false;
        String[] left = candidate.split("\\.");
        String[] right = installed.split("\\.");
        for (int i = 0; i < 3; i++) {
            int diff = Integer.parseInt(left[i]) - Integer.parseInt(right[i]);
            if (diff != 0) return diff > 0;
        }
        return false;
    }

    // The manifest is trusted only over HTTPS at the production PWA origin.
    // It cannot specify another endpoint, deployment or redirect target.
    private static byte[] fetch(String file, int limit) throws IOException {
        URL url = new URL(SpendlyClient.ORIGIN + "/android-web/" + file);
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(15000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (connection.getResponseCode() != 200 || connection.getContentLengthLong() > limit) {
                throw new IOException("Invalid update response");
            }
            try (InputStream input = connection.getInputStream()) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                int n;
                while ((n = input.read(buffer)) != -1) {
                    if (output.size() + n > limit) throw new IOException("Update too large");
                    output.write(buffer, 0, n);
                }
                return output.toByteArray();
            }
        } finally {
            connection.disconnect();
        }
    }

    private static String digest(byte[] data) {
        try {
            StringBuilder hex = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) {
                hex.append(Integer.toHexString(256 + (b & 255)).substring(1));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new AssertionError(impossible);
        }
    }

    private static void validate(ZipFile zip) throws IOException {
        if (zip.getEntry("add.html") == null || zip.getEntry("login.html") == null ||
            zip.getEntry("settings.html") == null || zip.size() > 2048) {
            throw new IOException("Incomplete export");
        }
        long total = 0;
        Enumeration<? extends ZipEntry> entries = zip.entries();
        while (entries.hasMoreElements()) {
            ZipEntry entry = entries.nextElement();
            String name = entry.getName();
            total += entry.getSize();
            if (entry.getSize() < 0 || total > 48L * 1024 * 1024 || name.contains("..") ||
                name.startsWith("/") || name.contains("\\") || name.equals("sw.js")) {
                throw new IOException("Invalid web asset");
            }
        }
    }

    // Called off the UI thread. A new APK ignores cached builds older than its own assets.
    ZipFile open() {
        File[] files = directory.listFiles();
        if (files == null) return null;
        ZipFile best = null;
        for (File file : files) {
            String[] parts = file.getName().split("-");
            if (parts.length != 3 || !parts[0].equals("web") || !parts[2].matches("[a-f0-9]{64}\\.zip") ||
                !newer(parts[1], current) || file.length() > MAX_ARCHIVE) continue;
            try {
                if (!parts[2].equals(digest(Files.readAllBytes(file.toPath())) + ".zip")) continue;
                ZipFile zip = new ZipFile(file);
                if (best != null) best.close();
                best = zip;
                current = parts[1];
            } catch (IOException ignored) {
                // A damaged download cannot prevent the bundled app from opening.
            }
        }
        return best;
    }

    static boolean acceptsWeb(int installed, int minimum, int latest, String version, String current) {
        return minimum > 0 && minimum <= latest && installed >= minimum && newer(version, current);
    }

    // A nonzero result means that a separate signed Android update is available.
    int check() throws IOException, JSONException {
        JSONObject release = new JSONObject(new String(fetch("release.json", 4096), StandardCharsets.UTF_8));
        if (!release.getString("deployment").equals(BuildConfig.DEPLOYMENT)) return 0;
        int latest = release.getInt("versionCode");
        int minimum = release.getInt("minVersionCode");
        if (minimum < 1 || minimum > latest) return 0;
        int upgrade = latest > BuildConfig.VERSION_CODE ? latest : 0;
        String version = release.getString("version");
        String sha = release.getString("sha256");
        if (acceptsWeb(BuildConfig.VERSION_CODE, minimum, latest, version, current) &&
            sha.matches("[0-9a-f]{64}")) {
            stage(version, sha, fetch(sha + ".zip", MAX_ARCHIVE));
        }
        return upgrade;
    }

    void stage(String version, String sha, byte[] data) throws IOException {
        if (!newer(version, current) || data.length > MAX_ARCHIVE || !sha.equals(digest(data))) {
            throw new IOException("Incorrect web update");
        }
        Files.createDirectories(directory.toPath());
        File target = new File(directory, "web-" + version + "-" + sha + ".zip");
        File temporary = File.createTempFile("download", ".tmp", directory);
        try {
            Files.write(temporary.toPath(), data);
            try (ZipFile zip = new ZipFile(temporary)) {
                validate(zip);
            }
            if (Thread.currentThread().isInterrupted()) return;
            Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE);
            current = version;
            // An already open ZipFile keeps its descriptor until the Activity is destroyed.
            File[] old = directory.listFiles((dir, name) -> name.startsWith("web-") && name.endsWith(".zip"));
            if (old != null) for (File file : old) if (!file.equals(target)) file.delete();
        } finally {
            temporary.delete();
        }
    }
}
