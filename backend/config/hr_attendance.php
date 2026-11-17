<?php

/**
 * Attendance check-in / check-out reminder schedule.
 *
 * Each entry is a reminder rule. Supported rule shapes:
 *   ['minutes_before' => 15]   fire inside [session boundary - N min, session boundary]
 *   ['at' => '09:00']          fire once at a fixed clock time:
 *                              - check-in : only while the shift is running (late check-in nudge)
 *                              - check-out: only after the shift ended   (forgot check-out nudge)
 *
 * Defaults are shown below; override per environment with JSON env vars, e.g.:
 *   HR_CHECKIN_REMINDER_RULES='[{"minutes_before":15},{"minutes_before":10},{"at":"09:00"}]'
 *   HR_CHECKOUT_REMINDER_RULES='[{"minutes_before":30},{"at":"21:00"}]'
 */
return [
    'checkin_reminders' => json_decode(env('HR_CHECKIN_REMINDER_RULES', ''), true) ?: [
        ['minutes_before' => 15],
        ['at' => '09:00'],
    ],
    'checkout_reminders' => json_decode(env('HR_CHECKOUT_REMINDER_RULES', ''), true) ?: [
        ['minutes_before' => 30],
    ],

    /**
     * After 09:00 with no check-in: escalate official warnings, then Fine 5000.
     * Once an employee already has 1st+2nd+3rd warnings, later days fine again.
     *
     * Notification copy uses {placeholders}; override per org via HR settings
     * keys missing_checkin_<template_key> (same pattern as check-in reminders).
     */
    'missing_checkin' => [
        'cutoff' => env('HR_MISSING_CHECKIN_CUTOFF', '09:00'),
        // Minutes after max(cutoff, shift start) → issue next warning level.
        'warning_after_minutes' => [0, 120, 240],
        // Minutes after max(cutoff, shift start) → Fine (same day, after 3rd warning path).
        'fine_after_minutes' => (int) env('HR_MISSING_CHECKIN_FINE_AFTER', 360),
        'fine_amount' => (float) env('HR_MISSING_CHECKIN_FINE_AMOUNT', 5000),
        'fine_type_name' => 'missing_checkin',
        'fine_type_display' => 'Missing Check-in Fine',
        // Do not escalate warnings/fines when the work date is already covered by
        // leave / comp-off / attendance request (pending or approved).
        'exempt_request_kinds' => ['leave', 'compoff', 'attendance'],
        'exempt_request_statuses' => ['pending', 'level_1_approved', 'approved'],
        'level_labels' => [
            'first' => '1st Warning',
            'second' => '2nd Warning',
            'third' => '3rd Warning',
        ],
        'notifications' => [
            'warning_title' => '{level_label}',
            'warning_subject' => 'Missing check-in {work_date}',
            'warning_reason' => 'Check-in မလုပ်ထားသောကြောင့် အလိုအလျောက် ထုတ်ပြန်သော {level_label} ဖြစ်ပါသည်။',
            'warning_action' => 'Auto-escalation (missing check-in after {cutoff})',
            'notice_title' => 'Check-in မလုပ်ရသေးပါ',
            'notice_body' => '{work_date} အတွက် Check-in မရှိသေးပါ။ Fine {amount} ကျပ် ကောက်ခံမည်။',
            'fine_title' => 'Check-in Fine {amount}',
            'fine_body' => '{work_date} Check-in မရှိသောကြောင့် Fine {amount} ကျပ် ကောက်ခံပါသည်။',
            'fine_remark' => 'Auto fine: missing check-in after {cutoff} ({work_date})',
            'manual_warning_title' => '{level_label}',
            'manual_warning_fallback_body' => 'You have received an official warning.',
        ],
    ],

    /**
     * Employees flagged with hr_employees.auto_attendance get IN/OUT punches
     * written from their work shift (hr:auto-fill-attendance, every 15 min).
     * Auto punches carry punches.source = 'auto' and act as placeholders — a
     * real punch for the same work date + type replaces them on the next run.
     * Flagged employees are also exempt from reminders, missing-check-in
     * escalation and the approver absent digest.
     */
    'auto_fill' => [
        'source' => 'auto',
        // Do not auto-fill dates already covered by a request.
        'exempt_request_kinds' => ['leave', 'compoff', 'attendance'],
        'exempt_request_statuses' => ['pending', 'level_1_approved', 'approved'],
    ],

    /**
     * After 09:00: one digest notification per approver (manager / L1 / HOD)
     * listing subordinates who have not checked in — classified as Absent,
     * Leave, or Forgot check-in/out (attendance request).
     *
     * Idempotent via HrNotification.type:
     *   approver_absent_digest:{workDate}
     */
    'approver_absent_digest' => [
        'cutoff' => env('HR_APPROVER_ABSENT_DIGEST_CUTOFF', '09:00'),
        'leave_kinds' => ['leave', 'compoff'],
        'leave_statuses' => ['pending', 'level_1_approved', 'approved'],
        'forgot_kinds' => ['attendance'],
        'forgot_statuses' => ['pending', 'level_1_approved', 'approved'],
        'title' => 'Absent List — {work_date}',
        'empty_skip' => true,
        'status_labels' => [
            'absent' => 'Absent',
            'leave' => 'Leave',
            'forgot' => 'Forgot check-in/out',
        ],
    ],
];
