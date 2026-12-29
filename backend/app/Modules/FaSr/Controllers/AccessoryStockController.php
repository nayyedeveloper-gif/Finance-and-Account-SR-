<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\AccessoryDocument;
use App\Modules\FaSr\Models\AccessoryItem;
use App\Modules\FaSr\Support\AccessoryStockService;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AccessoryStockController extends Controller
{
    private const BALANCE_HEADERS = [
        'Item Code', 'Item Category', 'Opening Balance', 'Receipt', 'Issue',
        'Damage', 'Closing Balance', 'Price', 'Closing Amount',
    ];

    public function __construct(
        private OrganizationContext $context,
        private AccessoryStockService $stock,
    ) {}

    public function items(Request $request)
    {
        $orgId = $this->context->organizationId();
        $this->stock->ensureCatalog($orgId);
        $branchId = StaffStockBranch::lockedId($request) ?: $request->query('branch_id');
        $rows = AccessoryItem::query()
            ->where('organization_id', $orgId)
            ->orderBy('sort_order')
            ->get()
            ->map(function (AccessoryItem $item) use ($orgId, $branchId) {
                $closing = $branchId
                    ? $this->stock->closingQty($orgId, $item->id, (string) $branchId)
                    : null;

                return [
                    ...$item->toArray(),
                    'item_category' => $item->item_name,
                    'closing_balance' => $closing,
                ];
            });

        if ($request->boolean('in_stock') && $branchId) {
            $rows = $rows->filter(fn ($row) => (float) ($row['closing_balance'] ?? 0) > 0)->values();
        }

        return response()->json(['success' => true, 'data' => $rows]);
    }

    public function updateItem(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $item = AccessoryItem::query()->where('organization_id', $orgId)->findOrFail($id);
        $validated = $request->validate([
            'item_name' => ['nullable', 'string', 'max:255'],
            'unit' => ['nullable', 'string', 'max:40'],
            'price' => ['nullable', 'numeric', 'min:0'],
        ]);
        $item->update(array_filter($validated, fn ($v) => $v !== null));

        return response()->json(['success' => true, 'data' => $item->fresh(), 'message' => 'Accessory item updated']);
    }

    public function balance(Request $request)
    {
        $this->assertDateRange($request);
        $orgId = $this->context->organizationId();
        $branchId = StaffStockBranch::lockedId($request) ?: ($request->query('branch_id') ?: null);
        $rows = $this->stock->balanceRows(
            $orgId,
            $branchId,
            $request->query('date_from') ?: null,
            $request->query('date_to') ?: null,
            $request->query('search') ?: null,
        );

        return response()->json([
            'success' => true,
            'data' => $rows,
            'summary' => [
                'opening_balance' => array_sum(array_column($rows, 'opening_balance')),
                'receipt' => array_sum(array_column($rows, 'receipt')),
                'issue' => array_sum(array_column($rows, 'issue')),
                'damage' => array_sum(array_column($rows, 'damage')),
                'closing_balance' => array_sum(array_column($rows, 'closing_balance')),
                'closing_amount' => array_sum(array_column($rows, 'closing_amount')),
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->assertDateRange($request);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');
        $orgId = $this->context->organizationId();
        $branchId = StaffStockBranch::lockedId($request) ?: ($request->query('branch_id') ?: null);
        $rows = $this->stock->balanceRows(
            $orgId,
            $branchId,
            $request->query('date_from') ?: null,
            $request->query('date_to') ?: null,
            $request->query('search') ?: null,
        );
        $data = [self::BALANCE_HEADERS];
        foreach ($rows as $row) {
            $data[] = [
                $row['item_code'],
                $row['item_name'],
                $row['opening_balance'],
                $row['receipt'],
                $row['issue'],
                $row['damage'],
                $row['closing_balance'],
                $row['price'],
                $row['closing_amount'],
            ];
        }

        return $this->streamSheet("Accessories Stock Balance.{$format}", $data, $format);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Accessories Opening Balance Template.xlsx', [
            ['Item Code', 'Branch', 'Opening Balance', 'Price', 'Opening Date'],
            ['A-001', 'Main', 10, 1500, now('Asia/Yangon')->toDateString()],
        ]);
    }

    public function import(Request $request)
    {
        $request->validate(['file' => ['required', 'file']]);
        $orgId = $this->context->organizationId();
        $this->stock->ensureCatalog($orgId);
        $locked = StaffStockBranch::lockedId($request);
        $sheet = IOFactory::load($request->file('file')->getRealPath())->getActiveSheet();
        $imported = 0;

        DB::transaction(function () use ($sheet, $orgId, $locked, $request, &$imported) {
            $header = [];
            foreach ($sheet->getRowIterator(1, 1) as $row) {
                foreach ($row->getCellIterator() as $cell) {
                    $header[] = strtolower(trim((string) $cell->getFormattedValue()));
                }
            }
            $map = $this->headerMap($header);
            foreach ($sheet->getRowIterator(2) as $row) {
                $cells = [];
                foreach ($row->getCellIterator() as $cell) {
                    $cells[] = trim((string) $cell->getFormattedValue());
                }
                $code = $cells[$map['item_code']] ?? '';
                if ($code === '' || strcasecmp($code, 'Grand Total') === 0) {
                    continue;
                }
                $item = $this->stock->itemByCode($orgId, $code);
                if (isset($map['price']) && ($cells[$map['price']] ?? '') !== '') {
                    $item->update(['price' => (float) $cells[$map['price']]]);
                }
                $qtyRaw = $map['opening'] !== null ? ($cells[$map['opening']] ?? '') : '';
                if ($qtyRaw === '') {
                    $imported++;
                    continue;
                }
                $branchName = $map['branch'] !== null ? ($cells[$map['branch']] ?? '') : '';
                $branchId = $locked ?: $this->resolveBranchId($orgId, $branchName, $request->input('branch_id'));
                if (! $branchId) {
                    abort(422, 'Branch is required to import opening quantities.');
                }
                $date = $map['date'] !== null ? ($cells[$map['date']] ?? '') : '';
                $this->stock->setOpening($orgId, $item->fresh(), $branchId, (float) $qtyRaw, $date ?: null);
                $imported++;
            }
        });

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} accessory row(s)",
        ]);
    }

    public function setOpening(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $request->validate([
            'item_code' => ['required', 'string', 'max:40'],
            'branch_id' => ['required', 'uuid'],
            'opening_balance' => ['required', 'numeric'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'opening_date' => ['nullable', 'date'],
        ]);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && $validated['branch_id'] !== $locked) {
            abort(403, 'You can only update accessory stock for your assigned branch.');
        }
        $this->stock->branch($orgId, $validated['branch_id']);
        $item = $this->stock->itemByCode($orgId, $validated['item_code']);
        if (array_key_exists('price', $validated) && $validated['price'] !== null) {
            $item->update(['price' => $validated['price']]);
            $item->refresh();
        }
        $this->stock->setOpening(
            $orgId,
            $item,
            $validated['branch_id'],
            (float) $validated['opening_balance'],
            $validated['opening_date'] ?? null,
        );

        return response()->json(['success' => true, 'message' => 'Opening quantity saved']);
    }

    public function transfers(Request $request)
    {
        $this->assertDateRange($request);
        $orgId = $this->context->organizationId();
        $locked = StaffStockBranch::lockedId($request);
        $query = AccessoryDocument::query()
            ->with('lines')
            ->where('organization_id', $orgId)
            ->where(function ($q) {
                $q->where('doc_type', 'transfer')
                    ->orWhere(function ($inner) {
                        $inner->where('doc_type', 'grn')
                            ->whereNotNull('from_branch_id')
                            ->whereColumn('from_branch_id', '!=', 'to_branch_id');
                    });
            });
        if ($locked) {
            $query->where(function ($q) use ($locked) {
                $q->where('from_branch_id', $locked)->orWhere('to_branch_id', $locked);
            });
        } elseif ($request->filled('branch_id')) {
            $branchId = $request->query('branch_id');
            $query->where(function ($q) use ($branchId) {
                $q->where('from_branch_id', $branchId)->orWhere('to_branch_id', $branchId);
            });
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('doc_no', 'like', "%{$search}%")
                    ->orWhere('from_branch_name', 'like', "%{$search}%")
                    ->orWhere('to_branch_name', 'like', "%{$search}%")
                    ->orWhereHas('lines', fn ($lines) => $lines->where('item_code', 'like', "%{$search}%")
                        ->orWhere('item_name', 'like', "%{$search}%"));
            });
        }
        if ($request->filled('date_from')) {
            $query->whereDate('doc_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('doc_date', '<=', $request->query('date_to'));
        }

        $rows = $query->orderByDesc('doc_date')->orderByDesc('created_at')->get();

        return response()->json(['success' => true, 'data' => $rows]);
    }

    public function exportTransfers(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');
        $payload = $this->transfers($request)->getData(true);
        $data = [['Date', 'Doc No', 'Type', 'From Warehouse', 'To Warehouse', 'Item Code', 'Item Category', 'Unit', 'Quantity', 'Remarks']];
        foreach ($payload['data'] as $doc) {
            foreach ($doc['lines'] as $line) {
                $data[] = [
                    $doc['doc_date'],
                    $doc['doc_no'],
                    $doc['doc_type'],
                    $doc['from_branch_name'],
                    $doc['to_branch_name'],
                    $line['item_code'],
                    $line['item_name'],
                    $line['unit'],
                    $line['quantity'],
                    $line['remarks'] ?: $doc['remarks'],
                ];
            }
        }

        return $this->streamSheet("Accessories Transfer History.{$format}", $data, $format);
    }

    public function transfer(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $request->validate([
            'doc_date' => ['required', 'date'],
            'from_branch_id' => ['required', 'uuid'],
            'to_branch_id' => ['required', 'uuid', 'different:from_branch_id'],
            'remarks' => ['nullable', 'string', 'max:500'],
            'lines' => ['required', 'array', 'min:1'],
        ]);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && $validated['from_branch_id'] !== $locked) {
            abort(403, 'You can only transfer accessory stock from your assigned branch.');
        }
        $from = $this->stock->branch($orgId, $validated['from_branch_id']);
        $to = $this->stock->branch($orgId, $validated['to_branch_id']);
        $lines = $this->stock->normalizeLines($orgId, $validated['lines']);

        $doc = DB::transaction(function () use ($orgId, $validated, $from, $to, $lines, $request) {
            $doc = AccessoryDocument::create([
                'organization_id' => $orgId,
                'doc_type' => 'transfer',
                'doc_no' => $this->stock->nextDocNo($orgId, 'transfer', $validated['doc_date']),
                'doc_date' => $validated['doc_date'],
                'branch_id' => $to->id,
                'branch_name' => $to->name,
                'from_branch_id' => $from->id,
                'from_branch_name' => $from->name,
                'to_branch_id' => $to->id,
                'to_branch_name' => $to->name,
                'remarks' => $validated['remarks'] ?? null,
                'created_by' => $request->user()?->id,
            ]);
            $this->stock->replaceLines($doc, $lines);
            $this->stock->replaceDocumentMovements($doc->fresh('lines'));

            return $doc->fresh('lines');
        });

        return response()->json(['success' => true, 'data' => $doc, 'message' => 'Transfer saved'], 201);
    }

    private function resolveBranchId(string $orgId, string $branchName, mixed $fallback): ?string
    {
        if ($branchName !== '') {
            $branch = \App\Modules\Core\Models\Branch::query()
                ->where('organization_id', $orgId)
                ->where(function ($q) use ($branchName) {
                    $q->where('name', $branchName)->orWhere('code', $branchName);
                })
                ->first();
            if ($branch) {
                return $branch->id;
            }
        }

        return is_string($fallback) && $fallback !== '' ? $fallback : null;
    }

    /** @param  list<string>  $header */
    private function headerMap(array $header): array
    {
        $find = function (array $aliases) use ($header): ?int {
            foreach ($header as $i => $label) {
                foreach ($aliases as $alias) {
                    if ($label === $alias || str_contains($label, $alias)) {
                        return $i;
                    }
                }
            }

            return null;
        };

        return [
            'item_code' => $find(['item code', 'item_code']) ?? 0,
            'branch' => $find(['branch', 'warehouse']),
            'opening' => $find(['opening balance', 'opening']),
            'price' => $find(['price']),
            'date' => $find(['opening date', 'date']),
        ];
    }

    private function assertDateRange(Request $request): void
    {
        $from = $request->query('date_from');
        $to = $request->query('date_to');
        if ($from && $to && $to < $from) {
            abort(422, 'To date cannot be earlier than From date.');
        }
    }

    /** @param  list<list<mixed>>  $rows */
    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        foreach ($rows as $r => $cols) {
            foreach ($cols as $c => $value) {
                $sheet->setCellValue([$c + 1, $r + 1], $value);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($spreadsheet) : new XlsxWriter($spreadsheet);

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => $format === 'csv'
                ? 'text/csv'
                : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }
}
