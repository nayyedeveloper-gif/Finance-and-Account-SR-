<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'cm_dashboard' => [
        'key' => env('CM_DASHBOARD_KEY'),
        'organization_id' => env('CM_DASHBOARD_ORGANIZATION_ID'),
    ],

    'web_push' => [
        'public_key' => env('WEB_PUSH_VAPID_PUBLIC_KEY'),
        'private_key' => env('WEB_PUSH_VAPID_PRIVATE_KEY'),
        'subject' => env('WEB_PUSH_VAPID_SUBJECT', 'https://hrmobile.29jewellery.com'),
    ],

    /*
    |--------------------------------------------------------------------------
    | ERP Employee Lookup (HR KPI API)
    |--------------------------------------------------------------------------
    |
    | Used by F&A(SR) Sales Invoices / Purchase Vouchers for Cashier /
    | Branch Manager / Sale Name. The X-KPI-Key must stay server-side only.
    |
    */
    'erp_employee' => [
        'url' => env('ERP_EMPLOYEE_API_URL', 'https://erp.29jewellery.com'),
        'key' => env('ERP_EMPLOYEE_API_KEY'),
    ],

];
