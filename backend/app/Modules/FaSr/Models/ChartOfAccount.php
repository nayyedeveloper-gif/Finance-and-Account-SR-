<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ChartOfAccount extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_chart_of_accounts';

    protected $fillable = [
        'organization_id', 'sort_order', 'dr_cr', 'statement', 'account_type',
        'account_id', 'account_name', 'cash_flow', 'remark',
    ];

    protected $casts = ['sort_order' => 'integer'];
}
