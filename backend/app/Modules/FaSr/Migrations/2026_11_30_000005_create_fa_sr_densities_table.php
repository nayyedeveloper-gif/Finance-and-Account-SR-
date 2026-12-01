<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const DENSITIES = [
        ['name' => 'လက်ံတက်ရာနာ', 'prefix' => '12'],
        ['name' => 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 'prefix' => '16'],
        ['name' => '၁၅ ပဲရည်', 'prefix' => '15'],
        ['name' => '၁၄ ပဲရည်', 'prefix' => '14'],
        ['name' => '၁၄ ပဲရည် ၂ ပြား', 'prefix' => '14.2'],
        ['name' => '၁၃ ပဲရည်', 'prefix' => '13'],
        ['name' => '၁၂ ပဲရည်', 'prefix' => '12'],
        ['name' => '၁၂ ပဲရည် ( 18 K )', 'prefix' => '18K'],
    ];

    public function up(): void
    {
        Schema::create('fa_sr_densities', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('name', 120);
            $table->string('prefix', 30);
            $table->timestamps();

            $table->unique(['organization_id', 'name']);
        });

        $start = now();
        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            foreach (self::DENSITIES as $i => $density) {
                $at = $start->copy()->addSeconds($i);
                DB::table('fa_sr_densities')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'name' => $density['name'],
                    'prefix' => $density['prefix'],
                    'created_at' => $at,
                    'updated_at' => $at,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_densities');
    }
};
