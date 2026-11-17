<?php

/**
 * HR Employee mobile app (Android) version / APK update config.
 * Runtime overrides live in storage/app/hr-mobile/version.json (written by admin upload).
 */
return [
    'android' => [
        'latest_version_code' => (int) env('HR_MOBILE_ANDROID_VERSION_CODE', 2),
        'latest_version_name' => env('HR_MOBILE_ANDROID_VERSION_NAME', '1.0.1'),
        'min_version_code' => (int) env('HR_MOBILE_ANDROID_MIN_VERSION_CODE', 1),
        'force_update' => filter_var(env('HR_MOBILE_ANDROID_FORCE_UPDATE', false), FILTER_VALIDATE_BOOLEAN),
        'apk_filename' => env('HR_MOBILE_ANDROID_APK_FILENAME', 'HREmployeeApp-latest.apk'),
        'release_notes' => env('HR_MOBILE_ANDROID_RELEASE_NOTES', ''),
    ],

    'profile_verification' => [
        // Payroll cycles starting on/after this date skip employees whose profile is incomplete.
        'enforce_from' => env('HR_PROFILE_ENFORCE_FROM', '2026-10-26'),
    ],

    'payslip_ack' => [
        // Days after HR approval during which the employee may confirm or
        // dispute their payslip. 0 disables the window (ack stays open).
        'deadline_days' => (int) env('HR_PAYSLIP_ACK_DEADLINE_DAYS', 7),
    ],

    // Default max devices an employee account may sign into at once.
    // Per-employee override: hr_employees.device_limit (HR-editable).
    'employee_device_limit' => (int) env('HR_EMPLOYEE_DEVICE_LIMIT', 1),
];
