<?php

namespace App\Modules\Auth\Support;

/**
 * The User & Access Management permission matrix: each row is an ERP module,
 * each column an action. A cell holds the permission name(s) granted/revoked
 * together when that checkbox is toggled.
 */
class AccessMatrix
{
    public const COLUMNS = ['view', 'create', 'edit', 'delete', 'transfer', 'approve'];

    /**
     * module key => label + action => permission name(s).
     * Empty arrays mean the action does not apply to that module.
     */
    public const MODULES = [
        'dashboard' => [
            'label' => 'Dashboard',
            'actions' => [
                'view' => ['fa_sr.overview.view'],
                'create' => [], 'edit' => [], 'delete' => [], 'transfer' => [], 'approve' => [],
            ],
        ],
        'master_data' => [
            'label' => 'Master Data',
            'actions' => [
                'view' => ['fa_sr.master_data.view'],
                'create' => ['fa_sr.master_data.create'],
                'edit' => ['fa_sr.master_data.update'],
                'delete' => ['fa_sr.master_data.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'stock_inventory' => [
            'label' => 'Stock Inventory',
            'actions' => [
                'view' => ['fa_sr.diamond_stock.view', 'fa_sr.platinum_stock.view', 'fa_sr.gold_stock.view'],
                'create' => ['fa_sr.diamond_stock.create', 'fa_sr.platinum_stock.create', 'fa_sr.gold_stock.create'],
                'edit' => ['fa_sr.diamond_stock.update', 'fa_sr.platinum_stock.update', 'fa_sr.gold_stock.update'],
                'delete' => ['fa_sr.diamond_stock.delete', 'fa_sr.platinum_stock.delete', 'fa_sr.gold_stock.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'adjustments' => [
            'label' => 'Adjustments',
            'actions' => [
                'view' => ['fa_sr.adjustments.view'],
                'create' => ['fa_sr.adjustments.create'],
                'edit' => ['fa_sr.adjustments.update'],
                'delete' => ['fa_sr.adjustments.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'transfer_history' => [
            'label' => 'Transfer History',
            'actions' => [
                'view' => ['fa_sr.transfers.view'],
                'create' => [], 'edit' => [], 'delete' => [],
                'transfer' => ['fa_sr.transfers.transfer'],
                'approve' => ['fa_sr.transfers.approve'],
            ],
        ],
        'sales_invoices' => [
            'label' => 'Sales Invoices',
            'actions' => [
                'view' => ['fa_sr.sales_invoices.view'],
                'create' => ['fa_sr.sales_invoices.create'],
                'edit' => ['fa_sr.sales_invoices.update'],
                'delete' => ['fa_sr.sales_invoices.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'purchase_invoices' => [
            'label' => 'Purchase Invoices',
            'actions' => [
                'view' => ['fa_sr.purchase_invoices.view'],
                'create' => ['fa_sr.purchase_invoices.create'],
                'edit' => ['fa_sr.purchase_invoices.update'],
                'delete' => ['fa_sr.purchase_invoices.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'cash_book' => [
            'label' => 'Cash Book',
            'actions' => [
                'view' => ['fa_sr.cash_book.view'],
                'create' => ['fa_sr.cash_book.create'],
                'edit' => [], 'delete' => [], 'transfer' => [], 'approve' => [],
            ],
        ],
        'director_office_book' => [
            'label' => 'Director Office Book',
            'actions' => [
                'view' => ['fa_sr.director_office_book.view'],
                'create' => ['fa_sr.director_office_book.create'],
                'edit' => [], 'delete' => [], 'transfer' => [], 'approve' => [],
            ],
        ],
        'receipt_voucher' => [
            'label' => 'Receipt Voucher',
            'actions' => [
                'view' => ['fa_sr.receipt_vouchers.view'],
                'create' => ['fa_sr.receipt_vouchers.create'],
                'edit' => ['fa_sr.receipt_vouchers.update'],
                'delete' => ['fa_sr.receipt_vouchers.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'payment_voucher' => [
            'label' => 'Payment Voucher',
            'actions' => [
                'view' => ['fa_sr.payment_vouchers.view'],
                'create' => ['fa_sr.payment_vouchers.create'],
                'edit' => ['fa_sr.payment_vouchers.update'],
                'delete' => ['fa_sr.payment_vouchers.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'sale_advance' => [
            'label' => 'Sale Advance Voucher',
            'actions' => [
                'view' => ['fa_sr.sale_advance.view'],
                'create' => ['fa_sr.sale_advance.create'],
                'edit' => ['fa_sr.sale_advance.update'],
                'delete' => ['fa_sr.sale_advance.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'account_receivable' => [
            'label' => 'Account Receivable',
            'actions' => [
                'view' => ['fa_sr.account_receivable.view'],
                'create' => ['fa_sr.account_receivable.create'],
                'edit' => ['fa_sr.account_receivable.update'],
                'delete' => ['fa_sr.account_receivable.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
        'user_access' => [
            'label' => 'User & Access Management',
            'actions' => [
                'view' => ['auth.users.view', 'auth.roles.view'],
                'create' => ['auth.users.create', 'auth.roles.create'],
                'edit' => ['auth.users.update', 'auth.roles.update', 'auth.permissions.assign'],
                'delete' => ['auth.users.delete', 'auth.roles.delete'],
                'transfer' => [], 'approve' => [],
            ],
        ],
    ];

    /** All permission names referenced anywhere in the matrix. */
    public static function allPermissions(): array
    {
        $perms = [];
        foreach (self::MODULES as $mod) {
            foreach ($mod['actions'] as $names) {
                $perms = array_merge($perms, $names);
            }
        }

        return array_values(array_unique($perms));
    }
}
