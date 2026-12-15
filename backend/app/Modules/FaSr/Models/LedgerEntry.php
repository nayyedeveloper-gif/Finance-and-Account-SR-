<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class LedgerEntry extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_ledger_entries';

    public const BOOK_CASH = 'cash_book';
    public const BOOK_DIRECTOR_OFFICE = 'director_office_book';
    public const BOOK_LABELS = [
        self::BOOK_CASH => 'Cash Book',
        self::BOOK_DIRECTOR_OFFICE => 'Director Office Book',
    ];

    protected $fillable = [
        'organization_id',
        'book_type',
        'source_type',
        'source_id',
        'sale_invoice_payment_id',
        'ar_receipt_id',
        'journal_line_id',
        'advance_payment_line_id',
        'advance_receipt_line_id',
        'entry_date',
        'branch_id',
        'voucher_no',
        'product_code_ref',
        'customer_name',
        'descriptions',
        'coa_id',
        'coa_name',
        'method',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'receipt_amount',
        'payment_amount',
        'transaction_type',
        'for_cash_flow',
        'remark',
        'created_by',
    ];

    protected $casts = [
        'entry_date' => 'date:Y-m-d',
        'receipt_amount' => 'float',
        'payment_amount' => 'float',
        'for_cash_flow' => 'boolean',
    ];

    /** Resolve a book_type label ("Cash Book") or enum key into the enum key. */
    public static function bookTargetOf(?string $value): string
    {
        $v = strtolower(trim((string) $value));
        if (str_contains($v, 'director')) {
            return self::BOOK_DIRECTOR_OFFICE;
        }
        return self::BOOK_CASH;
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }

    public function saleInvoice(): BelongsTo
    {
        return $this->belongsTo(SalesInvoice::class, 'source_id');
    }
}
