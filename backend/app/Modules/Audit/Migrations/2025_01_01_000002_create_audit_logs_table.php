<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audit_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->nullable();
            $table->uuid('branch_id')->nullable();
            $table->uuid('user_id')->nullable();
            $table->uuid('transaction_id')->nullable();
            $table->string('action', 100);
            $table->string('module', 100);
            $table->string('entity_type', 100)->nullable();
            $table->uuid('entity_id')->nullable();
            $table->string('severity', 20)->default('info');
            $table->jsonb('old_values')->nullable();
            $table->jsonb('new_values')->nullable();
            $table->jsonb('metadata')->nullable();
            $table->string('ip_address', 50)->nullable();
            $table->text('user_agent')->nullable();
            $table->string('session_id', 100)->nullable();
            $table->string('request_method', 10)->nullable();
            $table->string('request_url', 500)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        // Immutability triggers (PostgreSQL only — skipped on sqlite/test envs)
        if (\DB::getDriverName() === 'pgsql') {
            \DB::unprepared("
                CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
                RETURNS TRIGGER AS \$\$
                BEGIN
                    RAISE EXCEPTION 'audit_logs is immutable: UPDATE and DELETE are not allowed';
                END;
                \$\$ LANGUAGE plpgsql;

                CREATE TRIGGER audit_logs_no_update
                    BEFORE UPDATE ON audit_logs
                    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();

                CREATE TRIGGER audit_logs_no_delete
                    BEFORE DELETE ON audit_logs
                    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_modification();
            ");
        }

        // Indexes
        \DB::statement('CREATE INDEX audit_logs_index_org ON audit_logs (organization_id)');
        \DB::statement('CREATE INDEX audit_logs_index_branch ON audit_logs (branch_id)');
        \DB::statement('CREATE INDEX audit_logs_index_user ON audit_logs (user_id)');
        \DB::statement('CREATE INDEX audit_logs_index_action ON audit_logs (action)');
        \DB::statement('CREATE INDEX audit_logs_index_module ON audit_logs (module)');
        \DB::statement('CREATE INDEX audit_logs_index_entity ON audit_logs (entity_type, entity_id)');
        \DB::statement('CREATE INDEX audit_logs_index_transaction ON audit_logs (transaction_id)');
        \DB::statement('CREATE INDEX audit_logs_index_severity ON audit_logs (severity)');
        \DB::statement('CREATE INDEX audit_logs_index_session ON audit_logs (session_id)');
        \DB::statement('CREATE INDEX audit_logs_index_created ON audit_logs (created_at)');
    }

    public function down(): void
    {
        if (\DB::getDriverName() === 'pgsql') {
            \DB::unprepared("DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs");
            \DB::unprepared("DROP TRIGGER IF EXISTS audit_logs_no_delete ON audit_logs");
            \DB::unprepared("DROP FUNCTION IF EXISTS prevent_audit_log_modification");
        }
        Schema::dropIfExists('audit_logs');
    }
};
