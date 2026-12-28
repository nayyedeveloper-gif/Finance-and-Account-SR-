<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\SalesInvoice;
use Illuminate\Validation\ValidationException;

/**
 * Immutable AC Gold sale-invoice item snapshot taken at checkout.
 */
final class GoldAcInvoiceSnapshot
{
    /** @var list<string> */
    public const FIELDS = [
        'item_code',
        'display_label',
        'density',
        'density_prefix',
        'item_kyat',
        'item_pe',
        'item_ywe',
        'item_gram',
        'w_gold_gram',
        'gold_price',
    ];

    /** @return array<string, mixed> */
    public static function fromInventory(GoldAcInventory $row): array
    {
        $density = trim(($row->density_prefix ?? '').' '.($row->density ?? '')) ?: $row->density;

        return [
            'inventory_id' => $row->id,
            'item_code' => $row->item_code,
            'display_label' => GoldAcItemLabel::of($row),
            'item_category' => $row->item_category,
            'item_name' => $row->item_name,
            'density' => $density,
            'density_prefix' => $row->density_prefix,
            'item_kyat' => $row->original_k,
            'item_pe' => $row->original_p,
            'item_ywe' => $row->original_y,
            'item_gram' => GoldWeight::gramOf($row->original_k, $row->original_p, $row->original_y) ?? $row->original_gram,
            'w_gold_gram' => GoldWeight::gramOf($row->original_k, $row->original_p, $row->original_y) ?? $row->original_gram,
            'gold_price' => $row->gold_price,
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    public static function apply(array $validated, string $orgId): array
    {
        $inventoryId = $validated['inventory_id'] ?? null;
        if (! $inventoryId) {
            throw ValidationException::withMessages([
                'item_code' => ['Select an AC Gold item from stock.'],
            ]);
        }
        $row = GoldAcInventory::query()
            ->where('organization_id', $orgId)
            ->whereKey($inventoryId)
            ->first();
        if (! $row) {
            throw ValidationException::withMessages([
                'item_code' => ['Item code not found in AC Gold Inventory'],
            ]);
        }

        return [...$validated, ...self::fromInventory($row)];
    }

    /**
     * Keep checkout snapshots when an issued AC Gold invoice is edited.
     *
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    public static function preserve(SalesInvoice $existing, array $validated): array
    {
        foreach (self::FIELDS as $field) {
            $validated[$field] = $existing->{$field};
        }
        $validated['inventory_id'] = $existing->inventory_id;
        $validated['item_category'] = $existing->item_category;
        $validated['item_name'] = $existing->item_name;

        return $validated;
    }
}
