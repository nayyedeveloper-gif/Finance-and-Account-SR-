<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const MAP = [
        'Open' => 'Pending',
        'Partially Used' => 'Partial',
        'Closed' => 'Used',
    ];

    public function up(): void
    {
        foreach (self::MAP as $old => $new) {
            DB::table('fa_sr_sale_advance_vouchers')
                ->where('status', $old)
                ->update(['status' => $new]);
        }
    }

    public function down(): void
    {
        foreach (self::MAP as $old => $new) {
            DB::table('fa_sr_sale_advance_vouchers')
                ->where('status', $new)
                ->update(['status' => $old]);
        }
    }
};
