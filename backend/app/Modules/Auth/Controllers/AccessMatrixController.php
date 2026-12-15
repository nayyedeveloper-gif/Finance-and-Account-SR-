<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Support\AccessMatrix;
use Illuminate\Routing\Controller;

class AccessMatrixController extends Controller
{
    /**
     * The permission matrix definition used by the Roles & Permissions tab:
     * module rows × action columns, each cell holding the permission names
     * (and their ids) toggled together.
     */
    public function index()
    {
        $perms = Permission::query()
            ->whereIn('name', AccessMatrix::allPermissions())
            ->get(['id', 'name', 'display_name']);

        $rows = [];
        foreach (AccessMatrix::MODULES as $key => $module) {
            $actions = [];
            foreach (AccessMatrix::COLUMNS as $action) {
                $names = $module['actions'][$action] ?? [];
                $actions[$action] = $perms->whereIn('name', $names)
                    ->map(fn ($p) => ['id' => $p->id, 'name' => $p->name])
                    ->values()
                    ->all();
            }
            $rows[] = ['key' => $key, 'label' => $module['label'], 'actions' => $actions];
        }

        return response()->json([
            'success' => true,
            'data' => [
                'columns' => AccessMatrix::COLUMNS,
                'modules' => $rows,
            ],
        ]);
    }
}
