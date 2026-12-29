<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\Repair;

/**
 * When a shop repair is finished, the finished weight becomes the stock
 * row's current weight. Stock screens read that weight from the latest
 * adjustment bound to the inventory row, so the repair writes one.
 */
class RepairStockSync
{
    public function apply(Repair $repair): void
    {
        if ($repair->repair_type !== 'shop' || $repair->status !== 'finished') {
            return;
        }

        $stock = $this->stockFor($repair);
        if (! $stock) {
            $this->revert($repair);

            return;
        }

        $finished = $this->finishedWeight($repair);
        if ($finished === null) {
            return;
        }

        match ($repair->jewellery_type) {
            'gold' => $this->applyGold($repair, $stock, $finished),
            'platinum' => $this->applyPlatinum($repair, $stock, $finished),
            default => $this->applyDiamond($repair, $stock, $finished),
        };
    }

    public function revert(Repair $repair): void
    {
        $invoice = $this->invoice($repair);
        if ($invoice === '') {
            return;
        }

        $orgId = (string) $repair->organization_id;
        $type = $repair->jewellery_type;
        $model = match ($type) {
            'gold' => GoldAdjustment::class,
            'platinum' => PlatinumAdjustment::class,
            default => DiamondAdjustment::class,
        };

        $rows = $model::query()
            ->where('organization_id', $orgId)
            ->where('repair_invoice', $invoice)
            ->get();

        $codes = [];
        foreach ($rows as $row) {
            $codes[trim((string) $row->item_code)] = true;
            $row->delete();
        }

        foreach (array_keys($codes) as $code) {
            if ($code !== '') {
                $this->resync($type, $orgId, $code);
            }
        }
    }

    /**
     * @return array{gram: ?float, kyat: ?float, pe: ?float, ywe: ?float}|null
     */
    private function finishedWeight(Repair $repair): ?array
    {
        $charges = $repair->finished_payload['charges'] ?? [];
        if (! is_array($charges)) {
            return null;
        }

        foreach ($charges as $line) {
            if (! is_array($line) || ($line['key'] ?? '') !== 'finished_weight') {
                continue;
            }

            $kyat = $this->num($line['kyat'] ?? null);
            $pe = $this->num($line['pe'] ?? null);
            $ywe = $this->num($line['ywe'] ?? null);
            $gram = $this->num($line['gram'] ?? null);
            if ($repair->jewellery_type === 'gold') {
                $gram = GoldWeight::gramOf($kyat, $pe, $ywe) ?? $gram;
                if ($kyat === null && $pe === null && $ywe === null && $gram !== null) {
                    $parts = GoldWeight::decompose($gram);
                    $kyat = $parts['kyat'] ?? null;
                    $pe = $parts['pe'] ?? null;
                    $ywe = $parts['ywe'] ?? null;
                }
            }

            if ($gram === null && $kyat === null && $pe === null && $ywe === null) {
                return null;
            }

            return ['gram' => $gram, 'kyat' => $kyat, 'pe' => $pe, 'ywe' => $ywe];
        }

        return null;
    }

    private function stockFor(Repair $repair): DiamondInventory|GoldInventory|PlatinumInventory|null
    {
        $type = $repair->jewellery_type;
        $query = match ($type) {
            'gold' => GoldInventory::query(),
            'platinum' => PlatinumInventory::query(),
            default => DiamondInventory::query(),
        };
        $query->where('organization_id', $repair->organization_id);

        if ($repair->inventory_id) {
            $row = (clone $query)->where('id', $repair->inventory_id)->first();
            if ($row) {
                return $row;
            }
        }

        $code = trim((string) $repair->item_code);
        if ($code === '') {
            return null;
        }

        $query->where('item_code', $code);
        if ($repair->branch_id) {
            $query->where(function ($q) use ($repair) {
                $q->where('stock_branch_id', $repair->branch_id)
                    ->orWhere('branch_id', $repair->branch_id);
            });
        }

        return $query->orderByDesc('created_at')->first();
    }

    /**
     * @param  array{gram: ?float, kyat: ?float, pe: ?float, ywe: ?float}  $finished
     */
    private function applyDiamond(Repair $repair, DiamondInventory $stock, array $finished): void
    {
        if ($finished['gram'] === null) {
            return;
        }

        $existing = $this->existing(DiamondAdjustment::class, $repair, (string) $stock->id);
        $current = $this->currentDiamond($stock);
        $payload = [
            'organization_id' => $repair->organization_id,
            'adjustment_date' => optional($repair->finished_date)?->format('Y-m-d') ?? now()->toDateString(),
            'repair_invoice' => $this->invoice($repair),
            'item_code' => $stock->item_code,
            'inventory_id' => $stock->id,
            'item_category' => $stock->item_category,
            'original_diamond_qty' => $existing?->original_diamond_qty ?? $current['diamond_qty'],
            'original_gem_qty' => $existing?->original_gem_qty ?? $current['gem_qty'],
            'original_diamond_carat' => $existing?->original_diamond_carat ?? $current['diamond_carat'],
            'original_gem_carat' => $existing?->original_gem_carat ?? $current['gem_carat'],
            'original_total_gram' => $existing?->original_total_gram ?? $current['total_gram'],
            'original_amount' => $existing?->original_amount ?? $current['amount'],
            'finish_diamond_qty' => $current['diamond_qty'],
            'finish_gem_qty' => $current['gem_qty'],
            'finish_diamond_carat' => $current['diamond_carat'],
            'finish_gem_carat' => $current['gem_carat'],
            'finish_total_gram' => $finished['gram'],
            'finish_amount' => $current['amount'],
            'remark' => 'Repair finished '.$repair->repair_no,
        ];

        if ($existing) {
            // Keep the pre-repair stone counts. Current stock already shows
            // this repair's finished gram, so re-reading it would freeze that.
            $payload['finish_diamond_qty'] = $existing->finish_diamond_qty ?? $payload['finish_diamond_qty'];
            $payload['finish_gem_qty'] = $existing->finish_gem_qty ?? $payload['finish_gem_qty'];
            $payload['finish_diamond_carat'] = $existing->finish_diamond_carat ?? $payload['finish_diamond_carat'];
            $payload['finish_gem_carat'] = $existing->finish_gem_carat ?? $payload['finish_gem_carat'];
            $payload['finish_amount'] = $existing->finish_amount ?? $payload['finish_amount'];
            $existing->update($payload);
        } else {
            $payload['sort_order'] = ((int) DiamondAdjustment::query()
                ->where('organization_id', $repair->organization_id)
                ->max('sort_order')) + 10;
            DiamondAdjustment::query()->create($payload);
        }

        $this->resync('diamond', (string) $repair->organization_id, (string) $stock->item_code);
    }

    /**
     * @param  array{gram: ?float, kyat: ?float, pe: ?float, ywe: ?float}  $finished
     */
    private function applyGold(Repair $repair, GoldInventory $stock, array $finished): void
    {
        if ($finished['kyat'] === null && $finished['pe'] === null && $finished['ywe'] === null) {
            return;
        }

        $existing = $this->existing(GoldAdjustment::class, $repair, (string) $stock->id);
        $payload = [
            'organization_id' => $repair->organization_id,
            'adjustment_date' => optional($repair->finished_date)?->format('Y-m-d') ?? now()->toDateString(),
            'repair_invoice' => $this->invoice($repair),
            'item_code' => $stock->item_code,
            'inventory_id' => $stock->id,
            'item_category' => $stock->item_category,
            'original_kyat' => $stock->original_kyat,
            'original_pe' => $stock->original_pe,
            'original_ywe' => $stock->original_ywe,
            'finish_kyat' => $finished['kyat'],
            'finish_pe' => $finished['pe'],
            'finish_ywe' => $finished['ywe'],
            'remark' => 'Repair finished '.$repair->repair_no,
        ];

        if ($existing) {
            $existing->update($payload);
        } else {
            $payload['sort_order'] = ((int) GoldAdjustment::query()
                ->where('organization_id', $repair->organization_id)
                ->max('sort_order')) + 10;
            GoldAdjustment::query()->create($payload);
        }

        $this->resync('gold', (string) $repair->organization_id, (string) $stock->item_code);
    }

    /**
     * @param  array{gram: ?float, kyat: ?float, pe: ?float, ywe: ?float}  $finished
     */
    private function applyPlatinum(Repair $repair, PlatinumInventory $stock, array $finished): void
    {
        if ($finished['gram'] === null) {
            return;
        }

        $existing = $this->existing(PlatinumAdjustment::class, $repair, (string) $stock->id);
        $payload = [
            'organization_id' => $repair->organization_id,
            'adjustment_date' => optional($repair->finished_date)?->format('Y-m-d') ?? now()->toDateString(),
            'repair_invoice' => $this->invoice($repair),
            'item_code' => $stock->item_code,
            'inventory_id' => $stock->id,
            'item_category' => $stock->item_category,
            'original_gram' => $stock->original_gram,
            'finish_gram' => $finished['gram'],
            'remark' => 'Repair finished '.$repair->repair_no,
        ];

        if ($existing) {
            $existing->update($payload);
        } else {
            $payload['sort_order'] = ((int) PlatinumAdjustment::query()
                ->where('organization_id', $repair->organization_id)
                ->max('sort_order')) + 10;
            PlatinumAdjustment::query()->create($payload);
        }

        $this->resync('platinum', (string) $repair->organization_id, (string) $stock->item_code);
    }

    /**
     * @param  class-string<DiamondAdjustment|GoldAdjustment|PlatinumAdjustment>  $model
     */
    private function existing(string $model, Repair $repair, string $inventoryId): DiamondAdjustment|GoldAdjustment|PlatinumAdjustment|null
    {
        return $model::query()
            ->where('organization_id', $repair->organization_id)
            ->where('inventory_id', $inventoryId)
            ->where('repair_invoice', $this->invoice($repair))
            ->orderByDesc('created_at')
            ->first();
    }

    /**
     * @return array{diamond_qty: mixed, gem_qty: mixed, diamond_carat: mixed, gem_carat: mixed, total_gram: mixed, amount: ?float}
     */
    private function currentDiamond(DiamondInventory $stock): array
    {
        $latest = DiamondAdjustment::query()
            ->where('organization_id', $stock->organization_id)
            ->where('inventory_id', $stock->id)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();

        $view = (clone $stock)->withAdjustment($latest);
        $gia = GiaPrice::query()
            ->where('organization_id', $stock->organization_id)
            ->where('item_code', $stock->item_code)
            ->get()
            ->sum(fn (GiaPrice $entry) => (float) ($entry->price ?? 0));
        $view->withGiaPrice($gia ?: null);

        return [
            'diamond_qty' => $view->diamond_qty,
            'gem_qty' => $view->gem_qty,
            'diamond_carat' => $view->diamond_carat,
            'gem_carat' => $view->gem_carat,
            'total_gram' => $view->total_gram,
            'amount' => $view->ready_to_sale_price,
        ];
    }

    private function resync(string $type, string $orgId, string $itemCode): void
    {
        $code = trim($itemCode);
        if ($code === '') {
            return;
        }

        $model = match ($type) {
            'gold' => GoldAdjustment::class,
            'platinum' => PlatinumAdjustment::class,
            default => DiamondAdjustment::class,
        };

        $byRow = [];
        $model::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get()
            ->each(function ($adj) use (&$byRow) {
                if ($adj->inventory_id !== null) {
                    $byRow[(string) $adj->inventory_id] ??= $adj;
                }
            });

        if ($type === 'gold') {
            GoldInventory::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->get(['id'])
                ->each(function (GoldInventory $row) use ($byRow) {
                    $row->update(['adjustment_gram' => ($byRow[(string) $row->id] ?? null)?->adj_gram]);
                });

            return;
        }

        if ($type === 'platinum') {
            PlatinumInventory::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->get(['id'])
                ->each(function (PlatinumInventory $row) use ($byRow) {
                    $row->update(['adjustment_gram' => ($byRow[(string) $row->id] ?? null)?->adj_gram]);
                });

            return;
        }

        DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->get(['id'])
            ->each(function (DiamondInventory $row) use ($byRow) {
                $row->update(['adjustment' => ($byRow[(string) $row->id] ?? null)?->adj_amount]);
            });
    }

    private function invoice(Repair $repair): string
    {
        return trim((string) $repair->repair_no);
    }

    private function num(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return (float) $value;
    }
}
