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
        Schema::create('fa_sr_chart_of_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('dr_cr', 10);
            $table->string('statement', 30);
            $table->string('account_type', 120);
            $table->string('account_id', 40);
            $table->string('account_name', 255);
            $table->string('cash_flow', 255)->nullable();
            $table->text('remark')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'account_id']);
        });

        Schema::create('fa_sr_bank_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('bank_code', 40);
            $table->string('bank_name', 255);
            $table->string('holder_name', 255);
            $table->string('account_no', 120)->nullable();
            $table->text('remark')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'bank_code']);
        });

        $data = json_decode(file_get_contents(__DIR__.'/../Data/accounting-masters.json'), true, 512, JSON_THROW_ON_ERROR);
        $tables = ['chart-of-accounts' => 'fa_sr_chart_of_accounts', 'bank-accounts' => 'fa_sr_bank_accounts'];
        $now = now();
        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            foreach ($tables as $kind => $table) {
                $records = [];
                foreach ($data[$kind] as $index => $row) {
                    $records[] = [
                        ...$row,
                        'id' => (string) Str::uuid(),
                        'organization_id' => $orgId,
                        'sort_order' => ($index + 1) * 10,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }
                foreach (array_chunk($records, 50) as $chunk) {
                    DB::table($table)->insert($chunk);
                }
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_bank_accounts');
        Schema::dropIfExists('fa_sr_chart_of_accounts');
    }
};
