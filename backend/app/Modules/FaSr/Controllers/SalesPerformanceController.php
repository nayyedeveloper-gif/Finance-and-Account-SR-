<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Support\GoldWeight;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Sales Performance (BOD) sheets:
 *   Report-1  Internal & External (New & Return) Sales Performance Report
 *   Report-2  Net Sales Analysis Report  (Net = Sales − Change − Return − Repurchase)
 *
 * Rows follow the source workbook: Distribution is omitted, shop 1 is
 * Offline + Online, and every other shop is Offline only. Unit columns
 * depend on the metal:
 *   Diamond → Qty + Amount, Platinum → Qty + Gram + Amount,
 *   Gold family → Qty + K + P + Y + Gram + Amount.
 */
class SalesPerformanceController extends Controller
{
    private const METALS = [
        'diamond' => ['label' => 'Diamond', 'pvType' => null, 'units' => ['qty', 'amount']],
        'platinum' => ['label' => 'Platinum', 'pvType' => null, 'units' => ['qty', 'gram', 'amount']],
        'gold' => ['label' => 'Gold', 'pvType' => 'gold', 'units' => ['qty', 'kyat', 'pe', 'ywe', 'gram', 'amount']],
        'gold-ac' => ['label' => 'AC Gold', 'pvType' => 'ac', 'units' => ['qty', 'kyat', 'pe', 'ywe', 'gram', 'amount']],
        'gold-nk' => ['label' => 'Shan Shan NK', 'pvType' => 'nk', 'units' => ['qty', 'kyat', 'pe', 'ywe', 'gram', 'amount']],
    ];

    private const PV_JEWELLERY = [
        'diamond' => 'Diamond',
        'platinum' => 'Platinum',
        'gold' => 'Gold',
        'gold-ac' => 'AC Gold',
        'gold-nk' => 'Shan Shan NK',
    ];

    private const TITLES = [
        1 => 'Internal & External (New & Return) Sales Performance Report',
        2 => 'Net Sales Analysis Report',
    ];

    /** Group keys in display order per report. */
    private const GROUPS = [
        1 => ['new', 'return', 'total'],
        2 => ['sales', 'change', 'return', 'repurchase', 'net'],
    ];

    private const GROUP_LABELS_1 = [
        'new' => 'Internal - New / External - New',
        'return' => 'Internal - Return / External - Return',
        'total' => 'Total Sale',
    ];

    public function __construct(private OrganizationContext $context) {}

    public function show(Request $request, string $metal, int|string $report)
    {
        [$metalKey, $no] = $this->resolveParams($metal, $report);
        $ctx = $this->build($request, $metalKey, $no);

        return response()->json(['success' => true, 'data' => $ctx]);
    }

    public function export(Request $request, string $metal, int|string $report): StreamedResponse
    {
        [$metalKey, $no] = $this->resolveParams($metal, $report);
        $ctx = $this->build($request, $metalKey, $no);

        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $meta = $ctx['meta'];
        $rangeSlug = $meta['from_date'] === $meta['to_date']
            ? $meta['to_date']
            : $meta['from_date'].'_to_'.$meta['to_date'];
        $filename = sprintf('%s_Sales-Performance_%s.%s', str_replace(' ', '_', $meta['metal_label']), $rangeSlug, $format);

        $rows = $this->sheetRows($ctx);
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $sheet->setCellValueExplicit([$c + 1, $r + 1], (string) ($value ?? ''), DataType::TYPE_STRING);
            }
        }

        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }

    /* ------------------------------------------------------------------ */

    /** @return array{0: string, 1: int} */
    private function resolveParams(string $metal, int|string $report): array
    {
        $metalKey = strtolower($metal);
        abort_unless(isset(self::METALS[$metalKey]), 404);
        $no = (int) $report;
        abort_unless(in_array($no, [1, 2], true), 404);

        return [$metalKey, $no];
    }

    private function build(Request $request, string $metalKey, int $no): array
    {
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            // Branch-scoped users are locked to their own branch.
            $branchId = (string) $user->branch_id;
        }
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';

        $metal = self::METALS[$metalKey];
        $units = $metal['units'];
        $groupKeys = self::GROUPS[$no];

        $sales = $this->salesAggregates($orgId, $metalKey, $fromDate, $toDate);
        $vouchers = $this->voucherAggregates($orgId, $metalKey, $fromDate, $toDate);

        $branches = Branch::query()
            ->where('organization_id', $orgId)
            ->orderByDesc('is_head_office')
            ->orderBy('code')
            ->get(['id', 'name', 'code', 'mtl_shop_no', 'township']);

        $rows = [];
        foreach ($branches as $branch) {
            if ($this->isDistribution($branch)) {
                continue;
            }
            if (! $allBranches && $branch->id !== $branchId) {
                continue;
            }
            // Shop 1 keeps the Offline/Online split. Other shops report Offline only;
            // any Online activity on those shops is folded into the Offline row.
            $splitChannels = $this->shopNumber($branch) === 1;
            $channels = $splitChannels
                ? ['offline' => 'Offline', 'online' => 'Online']
                : ['offline' => 'Offline'];
            foreach ($channels as $channel => $typeLabel) {
                $row = $this->emptyRow($branch, $typeLabel, $groupKeys);
                $sourceChannels = $splitChannels ? [$channel] : ['offline', 'online'];
                foreach ($sourceChannels as $sourceChannel) {
                    $this->addSales($row, $sales, $branch->id, $sourceChannel, $groupKeys);
                    $this->addVouchers($row, $vouchers, $branch->id, $sourceChannel, $groupKeys, $no);
                }
                $this->finishDerived($row, $groupKeys, $no);
                $rows[] = $row;
            }
        }

        $grand = ['groups' => $this->emptyGroups($groupKeys)];
        foreach ($rows as $row) {
            foreach ($groupKeys as $g) {
                if ($g === 'total' || $g === 'net') {
                    continue; // derived below
                }
                foreach (['qty', 'gram', 'amount'] as $f) {
                    $grand['groups'][$g][$f] += $row['groups'][$g][$f];
                }
            }
        }
        $this->finishDerived($grand, $groupKeys, $no);

        // Expand K/P/Y for gold-family units.
        $withUnits = function (array $groupMap) use ($groupKeys, $units) {
            $out = [];
            foreach ($groupKeys as $g) {
                $v = $groupMap[$g];
                if (in_array('kyat', $units, true)) {
                    $v = array_merge($v, $this->kpy($v['gram']));
                }
                $out[$g] = $v;
            }
            return $out;
        };
        $rows = array_map(fn (array $r) => array_merge($r, ['groups' => $withUnits($r['groups'])]), $rows);
        $grand['groups'] = $withUnits($grand['groups']);

        $groupLabels = $no === 1
            ? self::GROUP_LABELS_1
            : [
                'sales' => $metal['label'].' Sales',
                'change' => $metal['label'].' Change',
                'return' => $metal['label'].' Return',
                'repurchase' => $metal['label'].' Repurchase',
                'net' => $metal['label'].' Net Sales',
            ];

        $fromLabel = date('d/m/y', strtotime($fromDate));
        $toLabel = date('d/m/y', strtotime($toDate));

        return [
            'meta' => [
                'company' => '29 စိန်ရွှေ ရတနာဆိုင်',
                'metal' => $metalKey,
                'metal_label' => $metal['label'],
                'report' => $no,
                'report_title' => self::TITLES[$no].' For '.$metal['label'],
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'date_label' => $fromDate === $toDate
                    ? 'Date - '.$toLabel
                    : 'From '.$fromLabel.' - To '.$toLabel,
                'branch_id' => $allBranches ? null : $branchId,
                'branch_label' => $allBranches ? 'All Branches' : ($branches->firstWhere('id', $branchId)?->name ?? ''),
            ],
            'units' => $units,
            'groups' => array_map(fn ($g) => ['key' => $g, 'label' => $groupLabels[$g]], $groupKeys),
            'rows' => $rows,
            'grand_total' => $grand['groups'],
        ];
    }

    /** group sums keyed by "branchId|channel". */
    private function salesAggregates(string $orgId, string $metalKey, string $fromDate, string $toDate): array
    {
        $rows = DB::table('fa_sr_sales_invoices')
            ->select('branch_id', 'channel')
            ->selectRaw('count(*) as qty')
            ->selectRaw('coalesce(sum(w_total_gram), 0) as gram')
            ->selectRaw('coalesce(sum(coalesce(net_receipt_amount, total_amount)), 0) as amount')
            ->where('organization_id', $orgId)
            ->where('metal_type', $metalKey)
            ->where('status', 'issued')
            ->whereNull('deleted_at')
            ->whereBetween('invoice_date', [$fromDate, $toDate])
            ->groupBy('branch_id', 'channel')
            ->get();

        $map = [];
        foreach ($rows as $r) {
            $map[$r->branch_id.'|'.strtolower((string) $r->channel)] = [
                'qty' => (float) $r->qty,
                'gram' => (float) $r->gram,
                'amount' => (float) $r->amount,
            ];
        }

        return $map;
    }

    /** group+category sums keyed by "branchId|channel|category". */
    private function voucherAggregates(string $orgId, string $metalKey, string $fromDate, string $toDate): array
    {
        $query = DB::table('fa_sr_purchase_vouchers')
            ->select('branch_id', 'online_offline', 'purchase_mode', 'purchase_type')
            ->selectRaw("coalesce(sum(coalesce((payload->'weights'->>'qty')::numeric, 1)), 0) as qty")
            ->selectRaw("coalesce(sum((payload->'weights'->>'total')::numeric), 0) as gram")
            ->selectRaw('coalesce(sum(net_payable_voucher), 0) as amount')
            ->where('organization_id', $orgId)
            ->where('status', 'issued')
            ->whereNull('deleted_at')
            ->whereBetween('voucher_date', [$fromDate, $toDate]);

        // New vouchers store AC Gold / Shan Shan NK. Older rows used Gold
        // and split those metals by a purchase_type keyword.
        $jewellery = self::PV_JEWELLERY[$metalKey];
        $pvType = self::METALS[$metalKey]['pvType'];
        $query->where(function ($q) use ($jewellery, $pvType) {
            $q->where('jewellery_type', $jewellery);
            if ($pvType === 'ac') {
                $q->orWhere(function ($legacy) {
                    $legacy->where('jewellery_type', 'Gold')->where('purchase_type', 'like', '%AC%');
                });
            } elseif ($pvType === 'nk') {
                $q->orWhere(function ($legacy) {
                    $legacy->where('jewellery_type', 'Gold')->where('purchase_type', 'like', '%NK%');
                });
            }
        });
        if ($pvType === 'gold') {
            $query->where(function ($q) {
                $q->whereNull('purchase_type')
                    ->orWhere(function ($q2) {
                        $q2->where('purchase_type', 'not like', '%AC%')
                            ->where('purchase_type', 'not like', '%NK%');
                    });
            });
        }

        $rows = $query->groupBy('branch_id', 'online_offline', 'purchase_mode', 'purchase_type')->get();

        $map = [];
        foreach ($rows as $r) {
            $cat = $this->categoryOf((string) $r->purchase_mode, (string) ($r->purchase_type ?? ''));
            $key = $r->branch_id.'|'.strtolower((string) $r->online_offline).'|'.$cat;
            $map[$key]['qty'] = ($map[$key]['qty'] ?? 0) + (float) $r->qty;
            $map[$key]['gram'] = ($map[$key]['gram'] ?? 0) + (float) $r->gram;
            $map[$key]['amount'] = ($map[$key]['amount'] ?? 0) + (float) $r->amount;
        }

        return $map;
    }

    private function categoryOf(string $mode, string $type): string
    {
        if (str_contains($type, 'Change') || $mode === 'Change') {
            return 'change';
        }
        if (str_contains($type, 'Repurchase') || $mode === 'Repurchase') {
            return 'repurchase';
        }

        return 'return';
    }

    private function isDistribution(Branch $branch): bool
    {
        $label = trim((string) ($branch->mtl_shop_no ?: $branch->name));

        return strcasecmp($label, 'Distribution') === 0
            || strcasecmp(trim((string) $branch->name), 'Distribution') === 0;
    }

    /** Shop number from mtl_shop_no or name, e.g. ဆိုင်အမှတ်-၁ → 1. */
    private function shopNumber(Branch $branch): ?int
    {
        $label = trim((string) ($branch->mtl_shop_no ?: $branch->name));
        $ascii = strtr($label, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        if (! preg_match('/\d+/', $ascii, $m)) {
            return null;
        }

        return (int) $m[0];
    }

    private function emptyRow(Branch $branch, string $typeLabel, array $groupKeys): array
    {
        return [
            'branch_id' => $branch->id,
            'branch' => trim((string) ($branch->mtl_shop_no ?: $branch->name)),
            'township' => $branch->township,
            'type' => $typeLabel,
            'groups' => $this->emptyGroups($groupKeys),
        ];
    }

    private function emptyGroups(array $groupKeys): array
    {
        $groups = [];
        foreach ($groupKeys as $g) {
            $groups[$g] = ['qty' => 0.0, 'gram' => 0.0, 'amount' => 0.0];
        }

        return $groups;
    }

    private function addSales(array &$row, array $sales, string $branchId, string $channel, array $groupKeys): void
    {
        $s = $sales[$branchId.'|'.$channel] ?? null;
        if (! $s) {
            return;
        }
        $target = in_array('sales', $groupKeys, true) ? 'sales' : 'new';
        foreach (['qty', 'gram', 'amount'] as $f) {
            $row['groups'][$target][$f] += $s[$f];
        }
    }

    private function addVouchers(array &$row, array $vouchers, string $branchId, string $channel, array $groupKeys, int $no): void
    {
        foreach (['return', 'change', 'repurchase'] as $cat) {
            $v = $vouchers[$branchId.'|'.$channel.'|'.$cat] ?? null;
            if (! $v) {
                continue;
            }
            if ($no === 1) {
                // New & Return sheet: change/repurchase fold into the Return group.
                $target = 'return';
            } else {
                $target = $cat;
            }
            foreach (['qty', 'gram', 'amount'] as $f) {
                $row['groups'][$target][$f] += $v[$f];
            }
        }
    }

    /** Fill derived groups: total = new − return; net = sales − change − return − repurchase. */
    private function finishDerived(array &$row, array $groupKeys, int $no): void
    {
        if ($no === 1) {
            foreach (['qty', 'gram', 'amount'] as $f) {
                $row['groups']['total'][$f] = $row['groups']['new'][$f] - $row['groups']['return'][$f];
            }
        } else {
            foreach (['qty', 'gram', 'amount'] as $f) {
                $row['groups']['net'][$f] = $row['groups']['sales'][$f]
                    - $row['groups']['change'][$f]
                    - $row['groups']['return'][$f]
                    - $row['groups']['repurchase'][$f];
            }
        }
    }

    /** @return array{kyat: float, pe: float, ywe: float} */
    private function kpy(float $gram): array
    {
        $d = GoldWeight::decompose($gram) ?? ['kyat' => 0, 'pe' => 0, 'ywe' => 0.0];

        return ['kyat' => (float) $d['kyat'], 'pe' => (float) $d['pe'], 'ywe' => (float) $d['ywe']];
    }

    /** @return array{0: string, 1: string} */
    private function resolveDateRange(Request $request): array
    {
        $fromDate = $this->asDate($request->query('from_date')) ?: now()->toDateString();
        $toDate = $this->asDate($request->query('to_date')) ?: $fromDate;
        if ($fromDate > $toDate) {
            [$fromDate, $toDate] = [$toDate, $fromDate];
        }

        return [$fromDate, $toDate];
    }

    private function asDate(mixed $v): ?string
    {
        $s = trim((string) ($v ?? ''));

        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? $s : null;
    }

    /** Sheet rows: title, date range, two header rows, body rows, grand total. */
    private function sheetRows(array $ctx): array
    {
        $meta = $ctx['meta'];
        $units = $ctx['units'];
        $groups = $ctx['groups'];

        $unitLabel = fn (string $u) => match ($u) {
            'qty' => 'Qty', 'kyat' => 'K', 'pe' => 'P', 'ywe' => 'Y',
            'gram' => 'Gram', 'amount' => 'Amount', default => $u,
        };

        $rows = [];
        $rows[] = [$meta['report_title']];
        $rows[] = ['Date From', $meta['from_date'], 'Date To', $meta['to_date']];
        $rows[] = [];

        $h1 = ['Branch', 'Township', 'Type'];
        $h2 = ['', '', ''];
        foreach ($groups as $g) {
            foreach ($units as $i => $u) {
                $h1[] = $i === 0 ? $g['label'] : '';
                $h2[] = $unitLabel($u);
            }
        }
        $rows[] = $h1;
        $rows[] = $h2;

        foreach ($ctx['rows'] as $r) {
            $line = [$r['branch'], $r['township'] ?? '', $r['type']];
            foreach ($groups as $g) {
                foreach ($units as $u) {
                    $line[] = $r['groups'][$g['key']][$u] ?? '';
                }
            }
            $rows[] = $line;
        }

        $total = ['Grand Total', '', ''];
        foreach ($groups as $g) {
            foreach ($units as $u) {
                $total[] = $ctx['grand_total'][$g['key']][$u] ?? '';
            }
        }
        $rows[] = $total;

        return $rows;
    }
}
