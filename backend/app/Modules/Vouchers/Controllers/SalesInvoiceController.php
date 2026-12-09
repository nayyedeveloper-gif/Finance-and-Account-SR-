<?php

namespace App\Modules\Vouchers\Controllers;

use App\Modules\Vouchers\Models\SalesInvoice;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;

class SalesInvoiceController extends Controller
{
    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery()
            ->orderByDesc('invoice_date')
            ->orderByDesc('created_at');

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('invoice_no', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('customer_phone', 'like', "%{$search}%");
            });
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        return response()->json([
            'success' => true,
            'data' => $query->get(),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);

        $row = SalesInvoice::create([
            ...$validated,
            'organization_id' => $orgId,
            'created_by' => $request->user()?->id,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Sales invoice created',
        ], 201);
    }

    public function show(string $id)
    {
        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->findOrFail($id),
        ]);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        $row->update($this->validatePayload($request, $orgId, $row->id));

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Sales invoice updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Sales invoice deleted',
        ]);
    }

    private function orgQuery(): Builder
    {
        return SalesInvoice::query()
            ->where('organization_id', $this->context->organizationId());
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        return $request->validate([
            'invoice_no' => [
                'required', 'string', 'max:60',
                Rule::unique('vou_sales_invoices', 'invoice_no')
                    ->where('organization_id', $orgId)
                    ->whereNull('deleted_at')
                    ->ignore($ignoreId),
            ],
            'invoice_date' => ['required', 'date'],
            'customer_name' => ['nullable', 'string', 'max:160'],
            'customer_phone' => ['nullable', 'string', 'max:40'],
            'total_amount' => ['nullable', 'numeric', 'min:0'],
            'status' => ['nullable', 'string', Rule::in(['draft', 'issued', 'paid', 'cancelled'])],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }
}
