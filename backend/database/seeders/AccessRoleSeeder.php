<?php

namespace Database\Seeders;

use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Core\Models\Organization;
use Illuminate\Database\Seeder;

/**
 * Default User & Access Management roles for 29 FAMILY ERP.
 * Idempotent — safe to re-run.
 */
class AccessRoleSeeder extends Seeder
{
    /** role name => permission-name patterns ('*' suffix = prefix match) */
    private const ROLES = [
        'Distribution / Super Admin' => [
            'description' => 'Full access across all branches, stock transfers, Director Office Book, Master Data, and User & Access Management.',
            'perms' => ['fa_sr.*', 'auth.*'],
        ],
        'Branch Manager' => [
            'description' => 'Full view/create/edit for their branch: Sales, Purchases, Stock, Adjustments, Cash Book, Sale Advance, Account Receivable, and incoming transfers.',
            'perms' => [
                'fa_sr.overview.view',
                'fa_sr.sales_invoices.view', 'fa_sr.sales_invoices.create', 'fa_sr.sales_invoices.update',
                'fa_sr.purchase_invoices.view', 'fa_sr.purchase_invoices.create', 'fa_sr.purchase_invoices.update',
                'fa_sr.diamond_stock.view', 'fa_sr.diamond_stock.create', 'fa_sr.diamond_stock.update',
                'fa_sr.platinum_stock.view', 'fa_sr.platinum_stock.create', 'fa_sr.platinum_stock.update',
                'fa_sr.gold_stock.view', 'fa_sr.gold_stock.create', 'fa_sr.gold_stock.update',
                'fa_sr.adjustments.view', 'fa_sr.adjustments.create', 'fa_sr.adjustments.update',
                'fa_sr.cash_book.view', 'fa_sr.cash_book.create',
                'fa_sr.sale_advance.view', 'fa_sr.sale_advance.create', 'fa_sr.sale_advance.update',
                'fa_sr.account_receivable.view', 'fa_sr.account_receivable.create', 'fa_sr.account_receivable.update',
                'fa_sr.receipt_vouchers.view', 'fa_sr.receipt_vouchers.create', 'fa_sr.receipt_vouchers.update',
                'fa_sr.payment_vouchers.view', 'fa_sr.payment_vouchers.create', 'fa_sr.payment_vouchers.update',
                'fa_sr.transfers.view', 'fa_sr.transfers.transfer', 'fa_sr.transfers.approve',
            ],
        ],
        'Branch Cashier / Sales' => [
            'description' => 'View/create Sales Invoices, Sale Advance Voucher, Account Receivable, and view branch Stock Inventory.',
            'perms' => [
                'fa_sr.overview.view',
                'fa_sr.sales_invoices.view', 'fa_sr.sales_invoices.create',
                'fa_sr.sale_advance.view', 'fa_sr.sale_advance.create',
                'fa_sr.account_receivable.view', 'fa_sr.account_receivable.create',
                'fa_sr.diamond_stock.view', 'fa_sr.platinum_stock.view', 'fa_sr.gold_stock.view',
            ],
        ],
        'Branch Accountant' => [
            'description' => 'Full access to Accounting Management modules.',
            'perms' => [
                'fa_sr.overview.view',
                'fa_sr.cash_book.view', 'fa_sr.cash_book.create',
                'fa_sr.director_office_book.view', 'fa_sr.director_office_book.create',
                'fa_sr.accounting_books.view', 'fa_sr.accounting_books.create',
                'fa_sr.receipt_vouchers.*', 'fa_sr.payment_vouchers.*',
                'fa_sr.sale_advance.view', 'fa_sr.account_receivable.view',
                'fa_sr.journals.*', 'fa_sr.general_ledger.*', 'fa_sr.trial_balance.*',
                'fa_sr.profit_and_loss.*', 'fa_sr.balance_sheet.*', 'fa_sr.cash_flow.*',
                'fa_sr.opening_balances.*', 'fa_sr.bank_report.*', 'fa_sr.bank_accounts.view',
            ],
        ],
    ];

    public function run(): void
    {
        $allPerms = Permission::all();

        foreach (Organization::all() as $org) {
            $sort = 0;
            foreach (self::ROLES as $name => $def) {
                $role = Role::firstOrCreate(
                    ['organization_id' => $org->id, 'name' => $name],
                    [
                        'display_name' => $name,
                        'description' => $def['description'],
                        'is_system' => true,
                        'sort_order' => $sort++,
                    ]
                );

                $ids = $allPerms
                    ->filter(fn ($p) => collect($def['perms'])->contains(
                        fn ($pat) => str_ends_with($pat, '*')
                            ? str_starts_with($p->name, substr($pat, 0, -1))
                            : $p->name === $pat
                    ))
                    ->pluck('id');

                $role->permissions()->sync($ids);
            }
        }
    }
}
