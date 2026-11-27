#!/usr/bin/env python3
import subprocess
from pathlib import Path

code = r"""
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$cols = Illuminate\Support\Facades\Schema::getColumnListing('fa_sr_stock_items');
foreach (['transaction_type','sale_prefix','sale_name','discount','old_new','opening'] as $c) {
    echo $c . '=' . (in_array($c, $cols, true) ? 'yes' : 'no') . PHP_EOL;
}
$sold = App\Modules\FaSr\Models\StockItem::where('inventory_out', 1)->get(['item_code','closing_qty','closing_amount']);
echo 'sold_count=' . $sold->count() . PHP_EOL;
foreach ($sold as $s) {
    echo $s->item_code . ' qty=' . $s->closing_qty . ' amt=' . $s->closing_amount . PHP_EOL;
}
echo 'stocks=' . App\Modules\FaSr\Models\StockItem::count() . PHP_EOL;
"""
Path("/tmp/fa_verify_deploy.php").write_text(code)
subprocess.check_call(["php8.4", "/tmp/fa_verify_deploy.php"], cwd="/var/www/finance/backend")
