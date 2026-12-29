package com.ssasaleshub.crm;

import java.util.regex.Pattern;

/** Phones put the number of the call in the name of its recording. */
final class RecordingNames {

    private RecordingNames() {}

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
