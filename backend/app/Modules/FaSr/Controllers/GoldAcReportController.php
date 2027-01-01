<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\GoldAcTransfer;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Daily Gold AC Stock Quantity Movement & Balance Report.
 * One row per active organization branch that has movement or balance data.
 */
class GoldAcReportController extends Controller
{
    private const TITLE = 'Daily Gold AC Stock Quantity Movement & Balance Report';

    public function __construct(private OrganizationContext $context) {}

    public function show(Request $request)
    {
        $this->validateReportFilters($request);

        return response()->json([
            'success' => true,
            'data' => $this->buildPayload($request),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->validateReportFilters($request);
        $payload = $this->buildPayload($request);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = $this->sheetRows($payload);
        $meta = $payload['meta'];
        $rangeSlug = ($meta['from_date'] === $meta['to_date'])
            ? $meta['to_date']
            : $meta['from_date'].'_to_'.$meta['to_date'];
        $filename = "Gold_AC_Movement_{$rangeSlug}.{$format}";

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

    private function validateReportFilters(Request $request): void
    {
        $request->validate([
            'date' => ['nullable', 'date'],
            'from_date' => ['nullable', 'date'],
            'to_date' => ['nullable', 'date'],
        ]);

        $branchId = trim((string) $request->query('branch_id', ''));
        if ($branchId === '' || strtolower($branchId) === 'all') {
            return;
        }

        $request->validate([
            'branch_id' => [
                'required', 'uuid',
                OrganizationValidationRules::exists(
                    'branches', 'id', $this->context->organizationId(), true,
                ),
            ],
        ]);
    }

    /** @return array<string, mixed> */
    private function allowLargeInventoryList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
    }

    private function buildPayload(Request $request): array
    {
        $this->allowLargeInventoryList();
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            $branchId = (string) $user->branch_id;
        }

        $branchesQuery = Branch::query()
            ->where('organization_id', $orgId)
            ->where('status', 'active')
            ->orderBy('name');
        if ($branchId !== '' && strtolower($branchId) !== 'all') {
            $branchesQuery->where('id', $branchId);
        }
        $branches = $branchesQuery->get();
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';
        $branchLabel = $allBranches
            ? 'All Branches'
            : trim((string) (($branches->first()?->mtl_shop_no ?: $branches->first()?->name) ?: ''));

        $items = GoldAcInventory::query()
            ->where('organization_id', $orgId)
            ->get();
        $transfers = GoldAcTransfer::query()
            ->where('organization_id', $orgId)
            ->whereDate('transfer_date', '>=', $fromDate)
            ->whereDate('transfer_date', '<=', $toDate)
            ->get();
        $transferInIds = GoldAcTransfer::query()
            ->where('organization_id', $orgId)
            ->pluck('target_inventory_id')
            ->filter()
            ->map(fn ($id) => (string) $id)
            ->all();
        $transferInSet = array_fill_keys($transferInIds, true);

        $rows = [];
        $grand = $this->emptyRow('Grand Total');
        foreach ($branches as $branch) {
            $row = $this->emptyRow(trim((string) ($branch->mtl_shop_no ?: $branch->name)));
            $row['branch_id'] = (string) $branch->id;
            $row['branch_name'] = (string) $branch->name;

            foreach ($items as $item) {
                if (! $this->itemAtBranch($item, $branch)) {
                    continue;
                }
                $register = optional($item->register_date)?->format('Y-m-d');
                $outDate = optional($item->out_of_date)?->format('Y-m-d');
                $openQty = (float) ($item->opening_qty ?? 0);
                $buyQty = (float) ($item->purchase_qty ?? 0);
                $outQty = (float) ($item->out_qty ?? 0);

                $existedBefore = $register === null || $register < $fromDate;
                $stillOpenAtStart = $outDate === null || $outDate >= $fromDate;
                if ($existedBefore && $stillOpenAtStart) {
                    $this->addMeasure($row['opening'], $item, $openQty + $buyQty);
                } elseif ($register !== null && $register >= $fromDate && $register <= $toDate) {
                    $this->addMeasure($row['opening'], $item, $openQty);
                    $isTransferIn = isset($transferInSet[(string) $item->id]);
                    if (! $isTransferIn) {
                        $this->addMeasure($row['internal_purchase'], $item, $buyQty);
                    }
                }

                if ($outDate !== null && $outDate >= $fromDate && $outDate <= $toDate && $outQty > 0) {
                    if (strcasecmp((string) $item->out_type, 'Transferred') === 0) {
                        $this->addMeasure($row['internal_sale'], $item, $outQty);
                    } else {
                        $this->addMeasure($row['sale'], $item, $outQty);
                    }
                }
            }

            foreach ($transfers as $transfer) {
                if ((string) $transfer->to_branch_id === (string) $branch->id
                    || ((string) ($transfer->to_branch_id ?? '') === '' && strcasecmp((string) $transfer->to_branch, (string) $branch->name) === 0)
                ) {
                    $source = $items->first(fn (GoldAcInventory $inv) => (string) $inv->id === (string) $transfer->target_inventory_id);
                    $measureItem = $source ?: $this->transferAsItem($transfer);
                    $this->addMeasure($row['internal_purchase'], $measureItem, (float) ($transfer->quantity ?? 1));
                }
            }

            foreach (['opening', 'internal_purchase', 'internal_sale', 'sale'] as $bucket) {
                // Closing = Opening + Internal Purchase − Internal Sale − Sale
            }
            $row['closing'] = $this->closingMeasure($row);
            $this->addRow($grand, $row);
            if ($this->rowHasData($row)) {
                $rows[] = $row;
            }
        }
        $grand['closing'] = $this->closingMeasure($grand);

        return [
            'meta' => [
                'company' => '29 စိန်ရွှေ ရတနာဆိုင်',
                'title' => self::TITLE,
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'date' => $toDate,
                'date_label' => $fromDate === $toDate
                    ? 'Date - '.date('d/m/y', strtotime($toDate))
                    : 'From '.date('d/m/y', strtotime($fromDate)).' - To '.date('d/m/y', strtotime($toDate)),
                'branch_label' => $allBranches ? 'All Branches' : 'ဆိုင်အမှတ် ( '.$branchLabel.' )',
                'branch_name' => $allBranches ? 'All Branches' : ($branches->first()?->name ?? ''),
            ],
            'kpis' => [
                'closing_qty' => $grand['closing']['qty'],
                'closing_gram' => $grand['closing']['gram'],
                'sold_qty' => $grand['sale']['qty'],
                'sold_gram' => $grand['sale']['gram'],
            ],
            'data' => [
                'title' => self::TITLE,
                'rows' => $rows,
                'grand_total' => $grand,
            ],
        ];
    }

    private function resolveDateRange(Request $request): array
    {
        $legacy = $this->asDate($request->query('date'));
        $fromDate = $this->asDate($request->query('from_date')) ?: ($legacy ?: now()->toDateString());
        $toDate = $this->asDate($request->query('to_date')) ?: ($legacy ?: $fromDate);
        if ($fromDate > $toDate) {
            [$fromDate, $toDate] = [$toDate, $fromDate];
        }

        return [$fromDate, $toDate];
    }

    private function asDate(mixed $value): ?string
    {
        $v = trim((string) ($value ?? ''));
        if ($v === '') {
            return null;
        }
        $ts = strtotime($v);

        return $ts === false ? null : date('Y-m-d', $ts);
    }

    private function itemAtBranch(GoldAcInventory $item, Branch $branch): bool
    {
        if ((string) ($item->branch_id ?? '') === (string) $branch->id) {
            return true;
        }
        if (($item->branch_id ?? null) !== null) {
            return false;
        }
        $name = trim((string) ($item->branch_name ?: $item->internal_purchase));

        return $name !== '' && (strcasecmp($name, (string) $branch->name) === 0
            || strcasecmp($name, (string) ($branch->mtl_shop_no ?? '')) === 0);
    }

    /** @return array<string, mixed> */
    private function emptyRow(string $label): array
    {
        $zero = ['qty' => 0.0, 'k' => 0.0, 'p' => 0.0, 'y' => 0.0, 'gram' => 0.0];

        return [
            'branch' => $label,
            'opening' => $zero,
            'internal_purchase' => $zero,
            'internal_sale' => $zero,
            'sale' => $zero,
            'closing' => $zero,
        ];
    }

    private function addMeasure(array &$bucket, object $item, float $qty): void
    {
        if ($qty == 0.0) {
            return;
        }
        $bucket['qty'] += $qty;
        $bucket['k'] += $qty * (float) ($item->original_k ?? 0);
        $bucket['p'] += $qty * (float) ($item->original_p ?? 0);
        $bucket['y'] += $qty * (float) ($item->original_y ?? 0);
        $bucket['gram'] += $qty * (float) ($item->original_gram ?? 0);
    }

    /** @return array{qty: float, k: float, p: float, y: float, gram: float} */
    private function closingMeasure(array $row): array
    {
        $close = [];
        foreach (['qty', 'k', 'p', 'y', 'gram'] as $key) {
            $close[$key] = (float) $row['opening'][$key]
                + (float) $row['internal_purchase'][$key]
                - (float) $row['internal_sale'][$key]
                - (float) $row['sale'][$key];
        }

        return $close;
    }

    /** @param  array<string, mixed>  $row */
    private function rowHasData(array $row): bool
    {
        foreach (['opening', 'internal_purchase', 'internal_sale', 'sale', 'closing'] as $bucket) {
            foreach (['qty', 'k', 'p', 'y', 'gram'] as $key) {
                if ((float) ($row[$bucket][$key] ?? 0) != 0.0) {
                    return true;
                }
            }
        }

        return false;
    }

    private function addRow(array &$grand, array $row): void
    {
        foreach (['opening', 'internal_purchase', 'internal_sale', 'sale', 'closing'] as $bucket) {
            foreach (['qty', 'k', 'p', 'y', 'gram'] as $key) {
                $grand[$bucket][$key] += (float) $row[$bucket][$key];
            }
        }
    }

    private function transferAsItem(GoldAcTransfer $transfer): object
    {
        return (object) [
            'original_k' => $transfer->original_k,
            'original_p' => $transfer->original_p,
            'original_y' => $transfer->original_y,
            'original_gram' => $transfer->original_gram,
        ];
    }

    /** @param  array<string, mixed>  $payload @return list<list<mixed>> */
    private function sheetRows(array $payload): array
    {
        $meta = $payload['meta'];
        $header1 = ['Branch'];
        foreach (['Opening', 'Internal Purchase', 'Internal Sale', 'Sale', 'Closing'] as $group) {
            $header1[] = $group;
            array_push($header1, '', '', '', '');
        }
        $header2 = [''];
        for ($i = 0; $i < 5; $i++) {
            array_push($header2, 'Qty', 'K', 'P', 'Y', 'Gram');
        }
        $rows = [
            [$meta['company']],
            [self::TITLE, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', $meta['from_date'], '', '', '', $meta['to_date']],
            $header1,
            $header2,
        ];
        foreach ($payload['data']['rows'] as $row) {
            $rows[] = $this->flatRow($row);
        }
        $rows[] = $this->flatRow($payload['data']['grand_total']);

        return $rows;
    }

    private function num(mixed $v): string
    {
        if ($v === null || $v === '') {
            return '';
        }
        $n = (float) $v;
        if ($n == 0.0) {
            return '';
        }

        return (string) round($n, 2);
    }

    /** @return list<mixed> */
    private function flatRow(array $row): array
    {
        $out = [$row['branch']];
        foreach (['opening', 'internal_purchase', 'internal_sale', 'sale', 'closing'] as $bucket) {
            foreach (['qty', 'k', 'p', 'y', 'gram'] as $key) {
                $out[] = $this->num($row[$bucket][$key] ?? null);
            }
        }

        return $out;
    }
}
