<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\PurchaseVoucher;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\StockTypes;

/**
 * Purchase Voucher bookkeeping:
 *  - voucher_no generation ("PV S1 141226001" — per branch/day seq)
 *  - one ledger row per payment line, each into that row's own Book Type
 *  - optional restock of the returned / repurchased item into the
 *    metal's Stock Inventory under the voucher's branch
 */
class PurchaseVoucherService
{
    /** Next voucher no: "PV S1 141226001" — per (org, branch, day). */
    public function nextVoucherNo(string $orgId, ?string $branchId, string $voucherDate): string
    {
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($voucherDate)->format('dmy');
        $base = "PV {$branchCode} {$datePart}";

        $count = PurchaseVoucher::withTrashed()
            ->where('organization_id', $orgId)
            ->where('voucher_no', 'like', $base.'%')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /** ဆိုင်အမှတ်-၁ / ဆိုင်အမှတ်-၂ … → 1, 2 … (Burmese or ASCII digits). */
    public function branchDigit(string $orgId, ?string $branchId): string
    {
        if (! $branchId) {
            return '0';
        }
        $shopNo = \App\Modules\Core\Models\Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->value('mtl_shop_no');

        $ascii = strtr((string) $shopNo, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        if (preg_match('/\d+/', $ascii, $m)) {
            return (string) (int) $m[0];
        }

        return '0';
    }

    /**
     * Rebuild the voucher's ledger rows — one row per payment line, posted
     * into that line's own Book Type (Cash Book / Director Office Book).
     * Called inside the voucher's DB transaction.
     */
    public function syncLedger(PurchaseVoucher $voucher): void
    {
        LedgerEntry::withTrashed()
            ->where('organization_id', $voucher->organization_id)
            ->where('source_type', 'purchase_voucher')
            ->where('source_id', $voucher->id)
            ->forceDelete();

        if (in_array($voucher->status, ['void', 'cancelled'], true)) {
            return;
        }

        foreach ($voucher->payments()->get() as $line) {
            LedgerEntry::create([
                'organization_id' => $voucher->organization_id,
                'book_type' => LedgerEntry::bookTargetOf($line->book_type),
                'source_type' => 'purchase_voucher',
                'source_id' => $voucher->id,
                'entry_date' => $voucher->voucher_date,
                'branch_id' => $voucher->branch_id,
                'voucher_no' => $voucher->voucher_no,
                'product_code_ref' => $voucher->item_code,
                'customer_name' => $voucher->customer_name,
                'descriptions' => $voucher->purchase_type,
                'coa_id' => $line->coa_id,
                'coa_name' => $line->coa_name,
                'method' => $line->paid_type,
                'bank_code' => $line->bank_code,
                'bank_name' => $line->bank_name,
                'holder_name' => $line->holder_name,
                'bank_account' => $line->bank_account,
                'receipt_amount' => (float) ($line->receipt_amount ?? 0),
                'payment_amount' => (float) ($line->payment_amount ?? 0),
                'transaction_type' => 'အဝယ်',
                'for_cash_flow' => ($line->paid_type ?? '') === 'Cash',
                'remark' => $line->remark,
                'created_by' => $voucher->created_by,
            ]);
        }
    }

    /** Soft-delete all voucher-sourced ledger rows (on delete). */
    public function unsyncLedger(PurchaseVoucher $voucher): void
    {
        LedgerEntry::where('organization_id', $voucher->organization_id)
            ->where('source_type', 'purchase_voucher')
            ->where('source_id', $voucher->id)
            ->delete();
    }

    /**
     * Restock the returned/repurchased item into the metal's inventory
     * under the voucher's branch, tagged with its Purchase Type.
     * Idempotent — skips when a movement already exists for this voucher.
     * jewellery_type resolves through StockTypes (no Diamond default).
     */
    public function restock(PurchaseVoucher $voucher): void
    {
        if (! $voucher->restock_to_inventory || ! $voucher->item_code) {
            return;
        }
        $cfg = StockTypes::jewellery((string) $voucher->jewellery_type);
        if (! $cfg) {
            return;
        }
        $model = $cfg['inventory_model'];

        $exists = StockMovement::query()
            ->where('organization_id', $voucher->organization_id)
            ->where('meta->purchase_voucher_id', $voucher->id)
            ->exists();
        if ($exists) {
            return;
        }

        $branch = \App\Modules\Core\Models\Branch::query()
            ->where('organization_id', $voucher->organization_id)
            ->find($voucher->branch_id);
        $branchName = $branch?->mtl_shop_no ?: $branch?->name;
        $payload = $voucher->payload ?? [];
        $item = $payload['item'] ?? [];

        $gram = $this->restockGram($item, $payload);
        $attrs = [
            'organization_id' => $voucher->organization_id,
            'sort_order' => ((int) $model::where('organization_id', $voucher->organization_id)->max('sort_order')) + 10,
            'register_date' => $voucher->voucher_date?->format('Y-m-d'),
            'item_code' => $voucher->item_code,
            'item_category' => $voucher->item_category,
            'density' => $voucher->density,
            'internal_purchase' => $branchName,
            'branch_id' => $voucher->branch_id,
            'stock_branch' => $branchName,
            'stock_branch_id' => $voucher->branch_id,
            'purchase_qty' => 1,
            'out_of_date' => null,
            'out_type' => $voucher->purchase_type,
            'total_gram' => $gram,
            'original_gram' => $gram,
        ];
        // AC Gold / Shan Shan NK recompute gram from K/P/Y on save.
        if (in_array('original_k', (new $model)->getFillable(), true) && $gram !== null) {
            $parts = \App\Modules\FaSr\Support\GoldWeight::decompose((float) $gram);
            $attrs['original_k'] = $parts['kyat'] ?? null;
            $attrs['original_p'] = $parts['pe'] ?? null;
            $attrs['original_y'] = $parts['ywe'] ?? null;
        }
        $fillable = (new $model)->getFillable();
        $row = $model::create(array_intersect_key($attrs, array_flip($fillable)));

        StockMovement::create([
            'organization_id' => $voucher->organization_id,
            'inventory_id' => $row->id,
            'item_code' => $voucher->item_code,
            'branch' => $branchName,
            'branch_id' => $voucher->branch_id,
            'movement_type' => 'purchase',
            'quantity' => 1,
            'movement_date' => $voucher->voucher_date?->format('Y-m-d') ?? now()->toDateString(),
            'reference_no' => $voucher->voucher_no,
            'notes' => ($voucher->purchase_type ?? 'Purchase voucher').' '.$voucher->voucher_no,
            'meta' => ['purchase_voucher_id' => $voucher->id, 'purchase_type' => $voucher->purchase_type],
        ]);
    }

    /** Gram to restock from the voucher item block or shared weight total. */
    private function restockGram(array $item, array $payload): ?float
    {
        foreach (['total_gram', 'gram', 'pur_total_g'] as $key) {
            if (isset($item[$key]) && $item[$key] !== '' && $item[$key] !== null) {
                return (float) $item[$key];
            }
        }
        $purItem = $item['pur_item_g'] ?? null;
        $purDeduct = $item['pur_deduct_g'] ?? null;
        if ($purItem !== null || $purDeduct !== null) {
            return (float) ($purItem ?? 0) + (float) ($purDeduct ?? 0);
        }
        $gold = $item['gold_g'] ?? null;
        $deduct = $item['deduct_g'] ?? null;
        if ($gold !== null || $deduct !== null) {
            return (float) ($gold ?? 0) + (float) ($deduct ?? 0);
        }
        $total = $payload['weights']['total'] ?? null;

        return $total === null || $total === '' ? null : (float) $total;
    }

    /**
     * Undo a voucher's restock: remove the inventory row the voucher
     * created (only while it is still unsold) plus its movement.
     */
    public function unrestock(PurchaseVoucher $voucher): void
    {
        StockMovement::query()
            ->where('organization_id', $voucher->organization_id)
            ->where('meta->purchase_voucher_id', $voucher->id)
            ->get()
            ->each(function (StockMovement $movement) {
                $row = null;
                foreach (StockTypes::jewelleryMetals() as $cfg) {
                    $found = $cfg['inventory_model']::withTrashed()->find($movement->inventory_id);
                    if ($found) {
                        $row = $found;
                        break;
                    }
                }
                if ($row && (float) ($row->out_qty ?? 0) <= 0 && ! $row->trashed()) {
                    $row->delete();
                }
                $movement->delete();
            });
    }
}
