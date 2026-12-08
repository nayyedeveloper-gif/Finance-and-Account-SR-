// Layer 1+2 backend: dependency-guarded soft-delete destroy(), delete-check,
// restore, and admin-gated `stock_view=deleted` for all 3 inventory controllers.
const fs = require("fs");
const path = require("path");

const BASE = path.join(__dirname, "..", "app", "Modules", "FaSr", "Controllers");
const METALS = [
  { file: "DiamondInventoryController.php", model: "DiamondInventory", adj: "DiamondAdjustment", label: "Diamond", perm: "fa_sr.diamond_stock.delete", gia: true },
  { file: "PlatinumInventoryController.php", model: "PlatinumInventory", adj: "PlatinumAdjustment", label: "Platinum", perm: "fa_sr.platinum_stock.delete", gia: false },
  { file: "GoldInventoryController.php", model: "GoldInventory", adj: "GoldAdjustment", label: "Gold", perm: "fa_sr.gold_stock.delete", gia: false },
];

for (const m of METALS) {
  const file = path.join(BASE, m.file);
  let src = fs.readFileSync(file, "utf8");
  let n = 0;
  const swap = (from, to, label) => {
    if (!src.includes(from)) { console.log(`WARN  ${m.file}: ${label}`); return; }
    src = src.replace(from, () => to);
    n++;
    console.log(`ok    ${m.file}: ${label}`);
  };

  // 1. PermissionService import
  swap(
    "use App\\Modules\\Core\\Models\\Branch;",
    "use App\\Modules\\Auth\\Services\\PermissionService;\nuse App\\Modules\\Core\\Models\\Branch;",
    "import PermissionService"
  );

  // 2. Constructor injection
  swap(
    "public function __construct(private OrganizationContext $context) {}",
    "public function __construct(private OrganizationContext $context, private PermissionService $permissions) {}",
    "constructor +permissions"
  );

  // 3. stockViewMode: allow 'deleted'
  swap(
    "if (in_array($mode, ['all', 'in_stock', 'sold_out', 'transferred'], true)) {",
    "if (in_array($mode, ['all', 'in_stock', 'sold_out', 'transferred', 'deleted'], true)) {",
    "stockViewMode +deleted"
  );

  // 4. filteredQuery: gate + onlyTrashed before `return $query;` inside the function
  const fqIdx = src.indexOf("private function filteredQuery");
  if (fqIdx === -1) {
    console.log(`WARN  ${m.file}: filteredQuery not found`);
  } else {
    const retIdx = src.indexOf("        return $query;", fqIdx);
    if (retIdx === -1) {
      console.log(`WARN  ${m.file}: filteredQuery return not found`);
    } else {
      const ins = "        if ($this->stockViewMode($request) === 'deleted') {\n" +
        "            abort_unless(\n" +
        "                $this->canManageDeleted($request),\n" +
        "                403,\n" +
        "                'You do not have permission to view deleted rows'\n" +
        "            );\n" +
        "            $query->onlyTrashed();\n" +
        "        }\n\n";
      src = src.slice(0, retIdx) + ins + src.slice(retIdx);
      n++;
      console.log(`ok    ${m.file}: filteredQuery deleted gate`);
    }
  }

  // 5. visibleInStockView: 'deleted' => true
  swap(
    "            'all' => ",
    "            'deleted' => true,\n            'all' => ",
    "visibleInStockView +deleted"
  );

  // 6. Replace destroy() + append deleteCheck/restore/canManageDeleted/deleteDependencies
  const destroyStart = src.indexOf("    public function destroy(string $id)");
  if (destroyStart === -1) {
    console.log(`WARN  ${m.file}: destroy not found`);
  } else {
    const endIdx = src.indexOf("\n    }\n", destroyStart);
    if (endIdx === -1) {
      console.log(`WARN  ${m.file}: destroy end not found`);
    } else {
      const giaBlock = m.gia
        ? `        $gia = $code !== ''
            ? GiaPrice::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->count()
            : 0;`
        : "        $gia = 0;";
      const giaDep = "";

      const newMethods = `    /**
     * Soft-delete an inventory row — only while nothing downstream references it
     * (no transfers/sales beyond the purchase entry, no adjustments, no GIA records).
     * Item Master and movement history are always preserved.
     */
    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $deps = $this->deleteDependencies($row);

        if (! $deps['deletable']) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete: linked transfers, sales, adjustments, or GIA records exist.',
                'dependencies' => $deps,
            ], 422);
        }

        $row->delete();

        return response()->json([
            'success' => true,
            'message' => '${m.label} inventory row deleted',
        ]);
    }

    /** Dependency counts consumed by the smart delete-confirmation modal. */
    public function deleteCheck(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->deleteDependencies($row),
        ]);
    }

    /** Restore a soft-deleted row (Super Admin / delete-permission holders only). */
    public function restore(Request $request, string $id)
    {
        if (! $this->canManageDeleted($request)) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to restore deleted rows',
            ], 403);
        }

        $row = $this->orgQuery()->withTrashed()->findOrFail($id);
        $row->restore();

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => '${m.label} inventory row restored',
        ]);
    }

    /** Super Admin or a user holding this module's delete permission. */
    private function canManageDeleted(Request $request): bool
    {
        $user = $request->user();
        if (! $user) {
            return false;
        }

        return (bool) $user->is_super_admin
            || $this->permissions->hasPermission($user, '${m.perm}');
    }

    /**
     * A row is deletable only as a freshly-created purchase mistake: exactly one
     * purchase movement, no transfers/sales, no linked adjustments or GIA records.
     *
     * @return array{extra_movements_count:int, adjustments_count:int, gia_cards_count:int, is_last_row_for_code:bool, deletable:bool}
     */
    private function deleteDependencies(${m.model} $row): array
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));

        $extraMovements = StockMovement::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->where('movement_type', '!=', 'purchase')
            ->count();

        $adjustments = $code !== ''
            ? ${m.adj}::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->count()
            : 0;

${giaBlock}

        $isLast = $code !== '' && ! $this->orgQuery()
            ->where('item_code', $code)
            ->where('id', '!=', $row->id)
            ->exists();

        return [
            'extra_movements_count' => $extraMovements,
            'adjustments_count' => $adjustments,
            'gia_cards_count' => $gia,
            'is_last_row_for_code' => $isLast,
            'deletable' => $extraMovements === 0 && $adjustments === 0 && $gia === 0,
        ];
    }

`;
      src = src.slice(0, destroyStart) + newMethods + src.slice(endIdx + "\n    }\n".length);
      n++;
      console.log(`ok    ${m.file}: destroy + deleteCheck + restore + helpers`);
    }
  }

  fs.writeFileSync(file, src);
  console.log(`${m.file}: ${n} edits\n`);
}
