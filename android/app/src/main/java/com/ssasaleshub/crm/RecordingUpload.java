package com.ssasaleshub.crm;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import java.util.UUID;

/** Sends a call recording to the server piece by piece, so also a long one never fills the phone's memory. */
final class RecordingUpload {

    /** What the server answered. */
    static final class Answer {

        final int status;
        final String body;

        Answer(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private RecordingUpload() {}

    /** @param size the number of bytes in the file, or -1 when the phone does not know it */
    static Answer send(String url, String token, String fileName, String mimeType, InputStream file, long size) throws IOException {
        String line = "----ssa" + UUID.randomUUID();
        String safeName = fileName.replaceAll("[\"\\\\\\r\\n]", "_");
        byte[] head = ("--" + line + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safeName + "\"\r\n" +
            "Content-Type: " + mimeType + "\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        byte[] tail = ("\r\n--" + line + "--\r\n").getBytes(StandardCharsets.UTF_8);

        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        try {
            http.setRequestMethod("POST");
            http.setConnectTimeout(30_000);
            http.setReadTimeout(120_000);
            http.setDoOutput(true);
            http.setUseCaches(false);
            http.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + line);
            http.setRequestProperty("Accept", "application/json");
            http.setRequestProperty("Authorization", "Bearer " + token);
            if (size > 0) {
                http.setFixedLengthStreamingMode(head.length + size + tail.length);
            } else {
                http.setChunkedStreamingMode(0);
            }

            try (OutputStream out = http.getOutputStream()) {
                out.write(head);
                byte[] piece = new byte[64 * 1024];
                int n;
                while ((n = file.read(piece)) != -1) out.write(piece, 0, n);
                out.write(tail);
            } catch (IOException cutOff) {
                // A server that refuses the file may answer and hang up before all of it is sent
                try {
                    if (http.getResponseCode() >= 400) return answerOf(http);
                } catch (IOException ignored) {
                }
                throw cutOff;
            }
            return answerOf(http);
        } finally {
            http.disconnect();
        }
    }

    private static Answer answerOf(HttpURLConnection http) throws IOException {
        int status = http.getResponseCode();
        try (InputStream in = status < 400 ? http.getInputStream() : http.getErrorStream()) {
            if (in == null) return new Answer(status, "");
            Scanner all = new Scanner(in, "UTF-8").useDelimiter("\\A");
            return new Answer(status, all.hasNext() ? all.next() : "");
        }
    }
}
