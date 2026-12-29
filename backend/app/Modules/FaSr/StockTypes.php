<?php

namespace App\Modules\FaSr;

use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\GoldNkInventory;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
use InvalidArgumentException;

final class StockTypes
{
    /** @return list<array{key: string, label: string, available: bool}> */
    public static function all(): array
    {
        return [
            ['key' => 'diamond', 'label' => 'Diamond Stock', 'available' => true],
            ['key' => 'gold', 'label' => 'Gold Stock', 'available' => true],
            ['key' => 'gold_shan_shan', 'label' => 'Gold (Shan Shan) Stock', 'available' => true],
            ['key' => 'platinum', 'label' => 'Platinum Stock', 'available' => true],
            ['key' => 'ac', 'label' => 'AC Stock', 'available' => true],
            ['key' => 'accessories', 'label' => 'Accessories & Promotion Gift Stock', 'available' => true],
        ];
    }

    public static function isValid(string $key): bool
    {
        return collect(self::all())->contains(fn ($row) => $row['key'] === $key);
    }

    public static function isAvailable(string $key): bool
    {
        $match = collect(self::all())->firstWhere('key', $key);

        return (bool) ($match['available'] ?? false);
    }

    /**
     * Jewellery metals for Sale Invoice / Purchase Voucher.
     * Keyed by lowercase metal_type. Extensible for future types.
     *
     * @return array<string, array{
     *   key: string,
     *   label: string,
     *   jewellery_type: string,
     *   inventory_model: class-string,
     *   adjustment_model: class-string|null,
     *   table: string,
     *   sale_coa: array{0: string, 1: string},
     *   primary_unit: 'amount'|'gram'
     * }>
     */
    public static function jewelleryMetals(): array
    {
        return [
            'diamond' => [
                'key' => 'diamond',
                'label' => 'Diamond',
                'jewellery_type' => 'Diamond',
                'inventory_model' => DiamondInventory::class,
                'adjustment_model' => DiamondAdjustment::class,
                'table' => 'fa_sr_diamond_inventories',
                'sale_coa' => ['4001', 'Sale - Diamond (F.G)'],
                'primary_unit' => 'amount',
            ],
            'platinum' => [
                'key' => 'platinum',
                'label' => 'Platinum',
                'jewellery_type' => 'Platinum',
                'inventory_model' => PlatinumInventory::class,
                'adjustment_model' => PlatinumAdjustment::class,
                'table' => 'fa_sr_platinum_inventories',
                'sale_coa' => ['4003', 'Sale - PT'],
                'primary_unit' => 'gram',
            ],
            'gold' => [
                'key' => 'gold',
                'label' => 'Gold',
                'jewellery_type' => 'Gold',
                'inventory_model' => GoldInventory::class,
                'adjustment_model' => GoldAdjustment::class,
                'table' => 'fa_sr_gold_inventories',
                'sale_coa' => ['4004', 'Sale - Gold (AC)'],
                'primary_unit' => 'gram',
            ],
            'gold-nk' => [
                'key' => 'gold-nk',
                'label' => 'Shan Shan NK',
                'jewellery_type' => 'Shan Shan NK',
                'inventory_model' => GoldNkInventory::class,
                'adjustment_model' => null,
                'table' => 'fa_sr_gold_nk_inventories',
                'sale_coa' => ['4009', 'Sale - Gold (NK)'],
                'primary_unit' => 'gram',
            ],
            'gold-ac' => [
                'key' => 'gold-ac',
                'label' => 'AC Gold',
                'jewellery_type' => 'AC Gold',
                'inventory_model' => GoldAcInventory::class,
                'adjustment_model' => null,
                'table' => 'fa_sr_gold_ac_inventories',
                'sale_coa' => ['4004', 'Sale - Gold (AC)'],
                'primary_unit' => 'gram',
            ],
        ];
    }

    /** Normalize metal_type or jewellery_type to the registry key. */
    public static function normalizeMetalKey(?string $metal): string
    {
        return strtolower(trim((string) $metal));
    }

    /**
     * @return array{
     *   key: string,
     *   label: string,
     *   jewellery_type: string,
     *   inventory_model: class-string,
     *   adjustment_model: class-string|null,
     *   table: string,
     *   sale_coa: array{0: string, 1: string},
     *   primary_unit: 'amount'|'gram'
     * }|null
     */
    public static function jewellery(?string $metal): ?array
    {
        if ($metal === null || trim($metal) === '') {
            return null;
        }
        $raw = trim($metal);
        $key = self::normalizeMetalKey($raw);
        $metals = self::jewelleryMetals();
        if (isset($metals[$key])) {
            return $metals[$key];
        }

        // Purchase Voucher stores the Title Case jewellery_type ("AC Gold").
        foreach ($metals as $cfg) {
            if (strcasecmp($cfg['jewellery_type'], $raw) === 0 || strcasecmp($cfg['label'], $raw) === 0) {
                return $cfg;
            }
        }

        return null;
    }

    /**
     * @return array{
     *   key: string,
     *   label: string,
     *   jewellery_type: string,
     *   inventory_model: class-string,
     *   adjustment_model: class-string|null,
     *   table: string,
     *   sale_coa: array{0: string, 1: string},
     *   primary_unit: 'amount'|'gram'
     * }
     */
    public static function requireJewellery(string $metal): array
    {
        $cfg = self::jewellery($metal);
        if (! $cfg) {
            throw new InvalidArgumentException("Unknown jewellery metal: {$metal}");
        }

        return $cfg;
    }

    public static function isJewelleryMetal(?string $metal): bool
    {
        return self::jewellery($metal) !== null;
    }

    /** @return list<string> */
    public static function metalKeys(): array
    {
        return array_keys(self::jewelleryMetals());
    }

    /** @return list<string> Title-case jewellery_type values (Purchase Voucher). */
    public static function jewelleryTypeKeys(): array
    {
        return array_values(array_map(
            fn (array $cfg) => $cfg['jewellery_type'],
            self::jewelleryMetals(),
        ));
    }

    public static function label(?string $metal): string
    {
        return self::jewellery($metal)['label'] ?? ucfirst(self::normalizeMetalKey($metal));
    }

    public static function jewelleryType(?string $metal): string
    {
        return self::requireJewellery((string) $metal)['jewellery_type'];
    }

    /** @return class-string */
    public static function inventoryModel(string $metal): string
    {
        return self::requireJewellery($metal)['inventory_model'];
    }

    public static function inventoryTable(string $metal): string
    {
        return self::requireJewellery($metal)['table'];
    }

    /** @return class-string|null */
    public static function adjustmentModel(string $metal): ?string
    {
        return self::requireJewellery($metal)['adjustment_model'];
    }

    public static function isAccessories(?string $metal): bool
    {
        return self::normalizeMetalKey($metal) === 'accessories';
    }

    /** @return array{0: string, 1: string} [coa_id, coa_name] */
    public static function saleCoa(string $metal): array
    {
        return self::requireJewellery($metal)['sale_coa'];
    }

    /**
     * Sale revenue COA for a sales invoice, including accessory invoices.
     *
     * @return array{0: string, 1: string} [coa_id, coa_name]
     */
    public static function saleCoaFor(?string $metal): array
    {
        if (self::isAccessories($metal)) {
            return ['4000', 'Sale - Store'];
        }

        return self::saleCoa((string) $metal);
    }

    /** @return 'amount'|'gram' */
    public static function primaryUnit(string $metal): string
    {
        return self::requireJewellery($metal)['primary_unit'];
    }
}
