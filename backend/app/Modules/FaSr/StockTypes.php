<?php

namespace App\Modules\FaSr;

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
            ['key' => 'ac', 'label' => 'AC Stock', 'available' => false],
            ['key' => 'accessories', 'label' => 'Accessories & Promotion Gift Stock', 'available' => false],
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
}
