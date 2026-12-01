<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['phone', 'email'] as $column) {
            if (Schema::hasColumn('branches', $column)) {
                Schema::table('branches', fn (Blueprint $table) => $table->dropColumn($column));
            }
        }
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'phone')) {
                $table->string('phone')->nullable();
            }
            if (! Schema::hasColumn('branches', 'email')) {
                $table->string('email')->nullable();
            }
        });
    }
};
