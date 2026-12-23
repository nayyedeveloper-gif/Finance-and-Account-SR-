<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\GoldNkInventory;
use App\Modules\FaSr\Models\GoldNkTransfer;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class GoldNkStockTransferController extends Controller
{
    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        return response()->json(['success' => true, 'data' => $this->buildRows($request)]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = $this->buildRows($request);
        $status = trim((string) $request->query('status', ''));
        if ($status !== '') {
            $rows = array_values(array_filter(
                $rows,
                fn (array $r) => ($r['item_status'] ?? '') === $status,
            ));
        }

        $data = [[
            'Date', 'Transfer Group', 'Item Code', 'Item Name', 'From Branch', 'To Branch',
            'Qty', 'Item Status', 'Reference', 'Notes', 'Created At',
        ]];
        foreach ($rows as $r) {
            $data[] = [
                $r['movement_date'] ?? null,
                $r['transfer_group'] ?? null,
                $r['item_code'] ?? null,
                $r['item_name'] ?? null,
                $r['from_branch'] ?? null,
                $r['to_branch'] ?? null,
                $r['quantity'] ?? null,
                $r['item_status'] ?? null,
                $r['reference_no'] ?? null,
                $r['notes'] ?? null,
                $r['created_at'] ?? null,
            ];
        }

        return $this->streamSheet("Shan Shan NK Gold Transfer History.{$format}", $data, $format);
    }

    /** @return list<array<string, mixed>> */
    private function buildRows(Request $request): array
    {
        $orgId = $this->context->organizationId();
        $transfers = GoldNkTransfer::query()
            ->where('organization_id', $orgId)
            ->orderByDesc('transfer_date')
            ->orderByDesc('created_at')
            ->get();

        $search = trim((string) $request->query('search', ''));
        $branch = trim((string) $request->query('branch', ''));
        $fromBranchParam = trim((string) $request->query('from_branch', ''));
        $toBranchParam = trim((string) $request->query('to_branch', ''));
        $fromDate = trim((string) $request->query('from_date', ''));
        $toDate = trim((string) $request->query('to_date', ''));

        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $direction = strtolower(trim((string) $request->query('direction', 'all')));
            if (! in_array($direction, ['all', 'out', 'in'], true)) {
                $direction = 'all';
            }
            if ($direction === 'out') {
                $branch = '';
                $fromBranchParam = $locked;
                $toBranchParam = '';
            } elseif ($direction === 'in') {
                $branch = '';
                $fromBranchParam = '';
                $toBranchParam = $locked;
            } else {
                $branch = $locked;
                $fromBranchParam = '';
                $toBranchParam = '';
            }
        }

        $branchId = null;
        $branchNameForId = null;
        if ($branch !== '' && preg_match('/^[0-9a-fA-F-]{36}$/', $branch) === 1) {
            $branchId = strtolower($branch);
            $branchNameForId = Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $branch)
                ->value('name');
        }
        $fromSpec = $this->resolveBranchParam($orgId, $fromBranchParam);
        $toSpec = $this->resolveBranchParam($orgId, $toBranchParam);

        $targetIds = $transfers->pluck('target_inventory_id')->filter()->unique()->values();
        $targets = $targetIds->isEmpty()
            ? collect()
            : GoldNkInventory::query()->withTrashed()->whereIn('id', $targetIds->all())->get()->keyBy('id');

        $rows = [];
        foreach ($transfers as $transfer) {
            $row = [
                'transfer_group' => $transfer->transfer_group,
                'movement_date' => optional($transfer->transfer_date)?->format('Y-m-d'),
                'item_code' => $transfer->item_code,
                'item_name' => $transfer->item_name,
                'quantity' => (float) ($transfer->quantity ?? 1),
                'from_branch' => $transfer->from_branch,
                'to_branch' => $transfer->to_branch,
                'from_branch_id' => $transfer->from_branch_id,
                'to_branch_id' => $transfer->to_branch_id,
                'reference_no' => $transfer->reference_no,
                'notes' => $transfer->notes,
                'created_at' => optional($transfer->created_at)?->toIso8601String(),
            ];

            if ($fromDate !== '' && ($row['movement_date'] === null || $row['movement_date'] < $fromDate)) {
                continue;
            }
            if ($toDate !== '' && ($row['movement_date'] === null || $row['movement_date'] > $toDate)) {
                continue;
            }
            if ($branch !== '') {
                if ($branchId !== null) {
                    $matchesBranch = in_array(strtolower((string) $row['from_branch_id']), [$branchId], true)
                        || in_array(strtolower((string) $row['to_branch_id']), [$branchId], true);
                    if (! $matchesBranch && $branchNameForId !== null) {
                        $matchesBranch = ($row['from_branch_id'] === null && strcasecmp((string) $row['from_branch'], (string) $branchNameForId) === 0)
                            || ($row['to_branch_id'] === null && strcasecmp((string) $row['to_branch'], (string) $branchNameForId) === 0);
                    }
                } else {
                    $matchesBranch = strcasecmp((string) $row['from_branch'], $branch) === 0
                        || strcasecmp((string) $row['to_branch'], $branch) === 0;
                }
                if (! $matchesBranch) {
                    continue;
                }
            }
            if ($fromSpec !== null && ! $this->branchMatches($fromSpec, $row['from_branch_id'], $row['from_branch'])) {
                continue;
            }
            if ($toSpec !== null && ! $this->branchMatches($toSpec, $row['to_branch_id'], $row['to_branch'])) {
                continue;
            }
            if ($search !== '') {
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $row['item_code'],
                    $row['item_name'],
                    $row['from_branch'],
                    $row['to_branch'],
                    $row['reference_no'],
                    $row['notes'],
                ])));
                if (! str_contains($haystack, mb_strtolower($search))) {
                    continue;
                }
            }

            $target = $targets->get((string) $transfer->target_inventory_id);
            if (! $target || $target->trashed()) {
                $row['item_status'] = 'deleted';
            } elseif ($target->closing_qty === null || (float) $target->closing_qty > 0) {
                $row['item_status'] = 'in_stock';
            } else {
                $row['item_status'] = 'sold_out';
            }

            $rows[] = $row;
        }

        return $rows;
    }

    /** @return array{id: ?string, name: ?string, raw: string}|null */
    private function resolveBranchParam(string $orgId, string $param): ?array
    {
        if ($param === '') {
            return null;
        }
        $spec = ['id' => null, 'name' => null, 'raw' => $param];
        if (preg_match('/^[0-9a-fA-F-]{36}$/', $param) === 1) {
            $spec['id'] = strtolower($param);
            $spec['name'] = Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $param)
                ->value('name');
        }

        return $spec;
    }

    /** @param  array{id: ?string, name: ?string, raw: string}  $spec */
    private function branchMatches(array $spec, ?string $rowId, ?string $rowName): bool
    {
        if ($spec['id'] !== null) {
            if (strtolower((string) $rowId) === $spec['id']) {
                return true;
            }

            return $rowId === null && $rowName !== null && $spec['name'] !== null
                && strcasecmp((string) $rowName, (string) $spec['name']) === 0;
        }

        return $rowName !== null && strcasecmp((string) $rowName, $spec['raw']) === 0;
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $text = (string) ($value ?? '');
                if ($format === 'csv' && preg_match('/^[=+@-	\r]/', $text)) {
                    $text = "'".$text;
                }
                $sheet->setCellValueExplicit([$c + 1, $r + 1], $text, DataType::TYPE_STRING);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
}
