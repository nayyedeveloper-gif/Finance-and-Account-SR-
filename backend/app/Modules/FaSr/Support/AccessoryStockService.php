<?php

namespace App\Modules\FaSr\Support;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\AccessoryDocument;
use App\Modules\FaSr\Models\AccessoryDocumentLine;
use App\Modules\FaSr\Models\AccessoryInvoiceLine;
use App\Modules\FaSr\Models\AccessoryItem;
use App\Modules\FaSr\Models\AccessoryMovement;
use App\Modules\FaSr\Models\SalesInvoice;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class AccessoryStockService
{
    public function ensureCatalog(string $orgId): void
    {
        if (AccessoryItem::query()->where('organization_id', $orgId)->exists()) {
            return;
        }

        foreach (AccessoryCatalog::items() as $item) {
            AccessoryItem::create([
                'organization_id' => $orgId,
                ...$item,
                'price' => 0,
            ]);
        }
    }

    public function itemByCode(string $orgId, string $itemCode): AccessoryItem
    {
        $this->ensureCatalog($orgId);
        $item = AccessoryItem::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $itemCode)
            ->first();
        if (! $item) {
            throw ValidationException::withMessages([
                'item_code' => ["Unknown accessory item code: {$itemCode}"],
            ]);
        }

        return $item;
    }

    public function branch(string $orgId, string $branchId): Branch
    {
        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->first();
        if (! $branch) {
            throw ValidationException::withMessages([
                'branch_id' => ['Unknown warehouse / branch.'],
            ]);
        }

        return $branch;
    }

    public function closingQty(string $orgId, string $itemId, string $branchId, ?string $asOf = null): float
    {
        $query = AccessoryMovement::query()
            ->where('organization_id', $orgId)
            ->where('item_id', $itemId)
            ->where('branch_id', $branchId);
        if ($asOf) {
            $query->whereDate('movement_date', '<=', $asOf);
        }

        $qty = 0.0;
        foreach ($query->get(['movement_type', 'quantity']) as $row) {
            $qty += $this->signedQty((string) $row->movement_type, (float) $row->quantity);
        }

        return round($qty, 4);
    }

    public function assertAvailable(
        string $orgId,
        string $itemId,
        string $itemCode,
        string $branchId,
        float $needed,
        ?string $asOf = null,
        ?string $ignoreDocumentId = null,
        ?string $ignoreInvoiceId = null,
    ): void {
        $query = AccessoryMovement::query()
            ->where('organization_id', $orgId)
            ->where('item_id', $itemId)
            ->where('branch_id', $branchId);
        if ($asOf) {
            $query->whereDate('movement_date', '<=', $asOf);
        }
        if ($ignoreDocumentId) {
            $query->where(function ($q) use ($ignoreDocumentId) {
                $q->whereNull('document_id')->orWhere('document_id', '!=', $ignoreDocumentId);
            });
        }
        if ($ignoreInvoiceId) {
            $query->where(function ($q) use ($ignoreInvoiceId) {
                $q->whereNull('sales_invoice_id')->orWhere('sales_invoice_id', '!=', $ignoreInvoiceId);
            });
        }

        $qty = 0.0;
        foreach ($query->get(['movement_type', 'quantity']) as $row) {
            $qty += $this->signedQty((string) $row->movement_type, (float) $row->quantity);
        }
        if ($qty + 0.00005 < $needed) {
            throw ValidationException::withMessages([
                'quantity' => [sprintf(
                    'Not enough stock for %s. Available %.4f, requested %.4f.',
                    $itemCode,
                    $qty,
                    $needed,
                )],
            ]);
        }
    }

    /** @return list<array<string, mixed>> */
    public function balanceRows(
        string $orgId,
        ?string $branchId,
        ?string $dateFrom,
        ?string $dateTo,
        ?string $search,
    ): array {
        $this->ensureCatalog($orgId);
        $items = AccessoryItem::query()
            ->where('organization_id', $orgId)
            ->orderBy('sort_order')
            ->orderBy('item_code')
            ->get();

        if ($search) {
            $needle = mb_strtolower($search);
            $items = $items->filter(function (AccessoryItem $item) use ($needle) {
                return str_contains(mb_strtolower($item->item_code), $needle)
                    || str_contains(mb_strtolower($item->item_name), $needle);
            })->values();
        }

        $movements = AccessoryMovement::query()
            ->where('organization_id', $orgId)
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->get();

        $byItem = $movements->groupBy('item_id');
        $rows = [];
        foreach ($items as $item) {
            $opening = 0.0;
            $receipt = 0.0;
            $issue = 0.0;
            $damage = 0.0;
            foreach ($byItem->get($item->id, collect()) as $movement) {
                $date = optional($movement->movement_date)?->format('Y-m-d') ?? (string) $movement->movement_date;
                $qty = (float) $movement->quantity;
                $type = (string) $movement->movement_type;
                $beforeFrom = $dateFrom && $date < $dateFrom;
                $afterTo = $dateTo && $date > $dateTo;
                if ($afterTo) {
                    continue;
                }
                if ($beforeFrom) {
                    $opening += $this->signedQty($type, $qty);
                    continue;
                }
                if ($type === 'opening') {
                    $opening += $qty;
                    continue;
                }
                match ($type) {
                    'receipt', 'transfer_in' => $receipt += $qty,
                    'issue', 'transfer_out' => $issue += $qty,
                    'damage' => $damage += $qty,
                    default => null,
                };
            }
            $closing = $opening + $receipt - $issue - $damage;
            $price = (float) $item->price;
            $rows[] = [
                'id' => $item->id,
                'item_code' => $item->item_code,
                'item_name' => $item->item_name,
                'item_category' => $item->item_name,
                'unit' => $item->unit,
                'opening_balance' => round($opening, 4),
                'receipt' => round($receipt, 4),
                'issue' => round($issue, 4),
                'damage' => round($damage, 4),
                'closing_balance' => round($closing, 4),
                'price' => $price,
                'closing_amount' => round($closing * $price, 2),
            ];
        }

        return $rows;
    }

    public function replaceDocumentMovements(AccessoryDocument $document): void
    {
        AccessoryMovement::query()->where('document_id', $document->id)->delete();
        $document->load('lines');

        foreach ($document->lines as $line) {
            $qty = (float) $line->quantity;
            if ($qty <= 0) {
                continue;
            }
            $base = [
                'organization_id' => $document->organization_id,
                'item_id' => $line->item_id,
                'item_code' => $line->item_code,
                'movement_date' => optional($document->doc_date)?->format('Y-m-d') ?? $document->doc_date,
                'quantity' => $qty,
                'unit_price' => $line->unit_price,
                'amount' => $line->amount,
                'document_id' => $document->id,
                'remarks' => $line->remarks ?: $document->remarks,
            ];

            if ($document->doc_type === 'grn') {
                $toId = $document->to_branch_id ?: $document->branch_id;
                $fromId = $document->from_branch_id;
                if ($fromId && $toId && $fromId !== $toId) {
                    $this->assertAvailable(
                        $document->organization_id,
                        (string) $line->item_id,
                        (string) $line->item_code,
                        $fromId,
                        $qty,
                    );
                    AccessoryMovement::create($base + [
                        'branch_id' => $fromId,
                        'movement_type' => 'transfer_out',
                    ]);
                    AccessoryMovement::create($base + [
                        'branch_id' => $toId,
                        'movement_type' => 'receipt',
                    ]);
                } else {
                    AccessoryMovement::create($base + [
                        'branch_id' => $toId ?: $document->branch_id,
                        'movement_type' => 'receipt',
                    ]);
                }
                continue;
            }

            if ($document->doc_type === 'transfer') {
                $fromId = $document->from_branch_id;
                $toId = $document->to_branch_id;
                $this->assertAvailable(
                    $document->organization_id,
                    (string) $line->item_id,
                    (string) $line->item_code,
                    (string) $fromId,
                    $qty,
                );
                AccessoryMovement::create($base + [
                    'branch_id' => $fromId,
                    'movement_type' => 'transfer_out',
                ]);
                AccessoryMovement::create($base + [
                    'branch_id' => $toId,
                    'movement_type' => 'transfer_in',
                ]);
                continue;
            }

            $branchId = (string) $document->branch_id;
            $type = $document->doc_type === 'damage' ? 'damage' : 'issue';
            $this->assertAvailable(
                $document->organization_id,
                (string) $line->item_id,
                (string) $line->item_code,
                $branchId,
                $qty,
            );
            AccessoryMovement::create($base + [
                'branch_id' => $branchId,
                'movement_type' => $type,
            ]);
        }
    }

    public function clearDocumentMovements(AccessoryDocument $document): void
    {
        AccessoryMovement::query()->where('document_id', $document->id)->delete();
    }

    public function syncSaleIssue(SalesInvoice $invoice): void
    {
        AccessoryMovement::query()->where('sales_invoice_id', $invoice->id)->delete();

        if (in_array($invoice->status, ['void', 'cancelled'], true)) {
            return;
        }

        $lines = AccessoryInvoiceLine::query()
            ->where('sales_invoice_id', $invoice->id)
            ->orderBy('sort_order')
            ->get();
        $date = optional($invoice->invoice_date)?->format('Y-m-d') ?? now('Asia/Yangon')->toDateString();

        foreach ($lines as $line) {
            $qty = (float) $line->quantity;
            $this->assertAvailable(
                $invoice->organization_id,
                (string) $line->item_id,
                (string) $line->item_code,
                (string) $invoice->branch_id,
                $qty,
                null,
                null,
                $invoice->id,
            );
            AccessoryMovement::create([
                'organization_id' => $invoice->organization_id,
                'item_id' => $line->item_id,
                'item_code' => $line->item_code,
                'branch_id' => $invoice->branch_id,
                'movement_date' => $date,
                'movement_type' => 'issue',
                'quantity' => $qty,
                'unit_price' => $line->unit_price,
                'amount' => $line->amount,
                'sales_invoice_id' => $invoice->id,
                'remarks' => 'Sale '.$invoice->invoice_no,
            ]);
        }
    }

    public function restoreSaleIssue(SalesInvoice $invoice): void
    {
        AccessoryMovement::query()->where('sales_invoice_id', $invoice->id)->delete();
    }

    public function replaceInvoiceLines(SalesInvoice $invoice, array $lines): void
    {
        AccessoryInvoiceLine::query()->where('sales_invoice_id', $invoice->id)->delete();
        $sort = 0;
        foreach ($lines as $line) {
            $sort += 10;
            AccessoryInvoiceLine::create([
                'sales_invoice_id' => $invoice->id,
                'item_id' => $line['item_id'],
                'item_code' => $line['item_code'],
                'item_name' => $line['item_name'],
                'unit' => $line['unit'],
                'quantity' => $line['quantity'],
                'unit_price' => $line['unit_price'],
                'amount' => $line['amount'],
                'sort_order' => $sort,
            ]);
        }
    }

    public function setOpening(
        string $orgId,
        AccessoryItem $item,
        string $branchId,
        float $quantity,
        ?string $date = null,
    ): void {
        AccessoryMovement::query()
            ->where('organization_id', $orgId)
            ->where('item_id', $item->id)
            ->where('branch_id', $branchId)
            ->where('movement_type', 'opening')
            ->delete();

        if ($quantity == 0.0) {
            return;
        }

        AccessoryMovement::create([
            'organization_id' => $orgId,
            'item_id' => $item->id,
            'item_code' => $item->item_code,
            'branch_id' => $branchId,
            'movement_date' => $date ?: now('Asia/Yangon')->toDateString(),
            'movement_type' => 'opening',
            'quantity' => $quantity,
            'unit_price' => $item->price,
            'amount' => round($quantity * (float) $item->price, 2),
            'remarks' => 'Opening balance',
        ]);
    }

    public function nextDocNo(string $orgId, string $type, string $date): string
    {
        $prefix = match ($type) {
            'grn' => 'GRN',
            'damage' => 'DM',
            'issue' => 'IS',
            'transfer' => 'TR',
            default => 'DOC',
        };
        $stamp = str_replace('-', '', $date);
        $base = "{$prefix}-{$stamp}-";
        $latest = AccessoryDocument::withTrashed()
            ->where('organization_id', $orgId)
            ->where('doc_no', 'like', $base.'%')
            ->orderByDesc('doc_no')
            ->value('doc_no');
        $seq = 1;
        if (is_string($latest) && preg_match('/-(\d+)$/', $latest, $m)) {
            $seq = ((int) $m[1]) + 1;
        }

        return $base.str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
    }

    /** @param  Collection<int, AccessoryDocumentLine>|array<int, array<string, mixed>>  $lines */
    public function normalizeLines(string $orgId, array $lines): array
    {
        if ($lines === []) {
            throw ValidationException::withMessages([
                'lines' => ['Add at least one item line.'],
            ]);
        }

        $out = [];
        foreach ($lines as $i => $line) {
            $code = trim((string) ($line['item_code'] ?? ''));
            $qty = (float) ($line['quantity'] ?? 0);
            if ($code === '' || $qty <= 0) {
                throw ValidationException::withMessages([
                    "lines.{$i}.quantity" => ['Item code and quantity greater than zero are required.'],
                ]);
            }
            $item = $this->itemByCode($orgId, $code);
            $price = array_key_exists('unit_price', $line) && $line['unit_price'] !== null && $line['unit_price'] !== ''
                ? (float) $line['unit_price']
                : (float) $item->price;
            $out[] = [
                'item_id' => $item->id,
                'item_code' => $item->item_code,
                'item_name' => $item->item_name,
                'unit' => trim((string) ($line['unit'] ?? '')) ?: $item->unit,
                'quantity' => $qty,
                'unit_price' => $price,
                'amount' => round($qty * $price, 2),
                'remarks' => isset($line['remarks']) ? trim((string) $line['remarks']) ?: null : null,
            ];
        }

        return $out;
    }

    public function replaceLines(AccessoryDocument $document, array $lines): void
    {
        $document->lines()->delete();
        $sort = 0;
        foreach ($lines as $line) {
            $sort += 10;
            AccessoryDocumentLine::create([
                'document_id' => $document->id,
                ...$line,
                'sort_order' => $sort,
            ]);
        }
    }

    private function signedQty(string $type, float $qty): float
    {
        return match ($type) {
            'opening', 'receipt', 'transfer_in' => $qty,
            'issue', 'damage', 'transfer_out' => -$qty,
            default => 0.0,
        };
    }
}
