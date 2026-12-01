<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const NAMES = [
        'နားကပ်',
        'နားကွင်း',
        'နားဆွဲ',
        'ဆွဲသီး',
        'ဆွဲကြိုး',
        'ဘယက်ကြိုး',
        'လက်ကောက်',
        'ဟန်းချိန်း',
        'လက်စွပ်',
        'ဖုချိန်း',
        'ကလစ်',
        'နာရီ',
        'ဆံထိုး',
        'ရင်ထိုး',
    ];

    public function up(): void
    {
        Schema::dropIfExists('fa_sr_item_categories');

        Schema::create('fa_sr_item_categories', function (Blueprint $table) {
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
                DB::table('fa_sr_item_categories')->insert([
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
        Schema::dropIfExists('fa_sr_item_categories');

        Schema::create('fa_sr_item_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('code', 40);
            $table->string('name', 120);
            $table->string('name_en', 120)->nullable();
            $table->string('search_keywords', 255)->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('status', 20)->default('active');
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'code']);
            $table->unique(['organization_id', 'name']);
        });
    }
};
