package com.ssasaleshub.crm;

import java.util.Arrays;
import java.util.GregorianCalendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Phones put the number of the call in the name of its recording, or the contact's name when the number is saved in the phone. */
final class RecordingNames {

    private static final String TIME =
        "((?:20)?[2-9][0-9])[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12][0-9]|3[01])[ _.T-]{0,3}" +
        "([01][0-9]|2[0-3])[-_.:]?([0-5][0-9])(?:[-_.:]?([0-5][0-9]))?";
    private static final Pattern NAME_AND_TIME = Pattern.compile("^(.+?)[ _-]+" + TIME + "(?:\\.(?:3gp|[A-Za-z][A-Za-z0-9]{1,3}))?$");
    /** A recording called only by these does not say who it was with. */
    private static final Set<String> NOBODY = new HashSet<>(
        Arrays.asList(
            ("call calls phone voice audio sound recording recordings recorder record recorded rec incoming outgoing in out missed " +
                "unknown private number no caller id hidden withheld conference contact name sim sim1 sim2").split(" ")
        )
    );

    private RecordingNames() {}

    /** Who the recording is with, the same for every recording of that contact on this phone; null when its name does not say it. */
    static String contactOf(String fileName) {
        Matcher named = NAME_AND_TIME.matcher(fileName == null ? "" : fileName);
        if (!named.find()) return null;
        String contact = named.group(1).replaceFirst("(?i)^(incoming|outgoing)[ _-]+", "").trim();
        for (String word : contact.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{M}\\p{N}\\p{So}]+")) {
            if (!word.matches("[\\p{N}\\p{M}]*") && !NOBODY.contains(word)) return contact;
        }
        return null;
    }

    /** Everything before the time in the name; null when there is no time in it. */
    static String beforeTime(String fileName) {
        Matcher named = NAME_AND_TIME.matcher(fileName);
        return named.find() ? named.group(1) : null;
    }

    /** By the time in its name the recording was made during this call. */
    static boolean madeDuring(String fileName, long startedMs, long endedMs) {
        Matcher named = NAME_AND_TIME.matcher(fileName);
        if (!named.find()) return false;
        int year = Integer.parseInt(named.group(2));
        String second = named.group(7);
        long madeMs = new GregorianCalendar(
            year < 100 ? 2000 + year : year,
            Integer.parseInt(named.group(3)) - 1,
            Integer.parseInt(named.group(4)),
            Integer.parseInt(named.group(5)),
            Integer.parseInt(named.group(6)),
            second == null ? 0 : Integer.parseInt(second)
        ).getTimeInMillis();
        return madeMs >= startedMs - (second == null ? 60_000L : 5_000L) && madeMs <= endedMs + 10_000L;
    }

    /**
     * Finds the names with this number in them; null when the number is too short to be sure. Spaces, dots, dashes and
     * brackets inside the number do not matter. Digits of a date and time are not taken for a number.
     */
    static Pattern ofNumber(String phoneNumber) {
        String digits = phoneNumber == null ? "" : phoneNumber.replaceAll("[^0-9]", "");
        if (digits.length() < 8) return null;
        int start = Math.max(0, digits.length() - 10);
        String gap = "[\\s().-]*";
        String country = start > 0 ? digits.substring(0, start) + "|91" : "91";
        String number = String.join(gap, digits.substring(start).split(""));
        return Pattern.compile("(?<![0-9])(?:(?:00)?(?:" + country + ")" + gap + "|0)?" + number + "(?:(?![0-9])|(?=20[0-9]{2}[01][0-9]))");
    }
}
