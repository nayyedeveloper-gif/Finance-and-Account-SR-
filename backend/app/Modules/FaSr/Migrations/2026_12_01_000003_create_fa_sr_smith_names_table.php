<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const NAMES = [
        'U Tun Tun Win',
        'U Maung Hla',
    ];

    public function up(): void
    {
        Schema::create('fa_sr_smith_names', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('name', 120);
            $table->string('phone_number', 40)->nullable();
            $table->string('address', 500)->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'name']);
        });

        $start = now();
        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            foreach (self::NAMES as $i => $name) {
                $at = $start->copy()->addSeconds($i);
                DB::table('fa_sr_smith_names')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'name' => $name,
                    'phone_number' => null,
                    'address' => null,
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
            }
        }

        // Drop the old lookup-based smith name rows.
        DB::table('fa_sr_master_lookups')
            ->where('kind', 'smith_name')
            ->delete();
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_smith_names');
    }
};
