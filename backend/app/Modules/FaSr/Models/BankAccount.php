<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class BankAccount extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_bank_accounts';

    protected $fillable = [
        'organization_id', 'sort_order', 'bank_code', 'bank_name',
        'holder_name', 'account_no', 'remark',
    ];

    protected $casts = ['sort_order' => 'integer'];
}
