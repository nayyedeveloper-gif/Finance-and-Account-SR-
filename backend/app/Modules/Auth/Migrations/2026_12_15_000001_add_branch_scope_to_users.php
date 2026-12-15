<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // 'ALL' = unrestricted (Distribution / HQ); otherwise a branches.id uuid
            // limiting the user to that single branch's records.
            $table->string('branch_scope', 40)->default('ALL')->after('branch_id');
            $table->index('branch_scope');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['branch_scope']);
            $table->dropColumn('branch_scope');
        });
    }
};
