<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const NAMES = [
        'Internal - New',
        'Internal - Return',
        'External - New',
        'External - Return',
    ];

    public function up(): void
    {
        Schema::create('fa_sr_production_types', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('name', 120);
            $table->timestamps();

            $table->unique(['organization_id', 'name']);
        });

        $start = now();
        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            foreach (self::NAMES as $i => $name) {
                $at = $start->copy()->addSeconds($i);
                DB::table('fa_sr_production_types')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'name' => $name,
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_production_types');
    }
};
