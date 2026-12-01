<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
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

        $defaults = [
            ['RING', 'လက်စွပ်', 'Ring', 'ring lat swun', 10],
            ['BRACELET', 'လက်ကောက်', 'Bracelet', 'bracelet bangle lat kauk', 20],
            ['NECKLACE', 'ဆွဲကြိုး', 'Necklace / Chain', 'necklace chain swe kyo', 30],
            ['EARRING', 'နားကပ်', 'Earring', 'earring na kat', 40],
            ['PENDANT', 'ဆွဲသီး', 'Pendant', 'pendant swe thee', 50],
            ['BROOCH', 'ပင်ထိုး', 'Brooch / Pin', 'brooch pin pin htoe', 60],
            ['WATCH', 'နာရီ', 'Watch', 'watch na yi', 70],
            ['ANKLET', 'ချိန်သီး', 'Anklet', 'anklet chain thee', 80],
            ['HAIRPIN', 'ဆံထိုး', 'Hairpin', 'hairpin san htoe', 90],
            ['OTHER', 'အခြား', 'Other', 'other misc', 100],
        ];

        $now = now();
        $orgIds = DB::table('organizations')->pluck('id');
        foreach ($orgIds as $orgId) {
            foreach ($defaults as [$code, $name, $nameEn, $keywords, $sort]) {
                DB::table('fa_sr_item_categories')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'code' => $code,
                    'name' => $name,
                    'name_en' => $nameEn,
                    'search_keywords' => $keywords,
                    'sort_order' => $sort,
                    'status' => 'active',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_item_categories');
    }
};
