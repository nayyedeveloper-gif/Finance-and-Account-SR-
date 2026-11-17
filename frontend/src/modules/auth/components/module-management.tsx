"use client";

import { useModules, useModuleMutations } from "@/modules/auth/hooks";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Power } from "lucide-react";

export function ModuleManagement() {
  const { data: modules, loading, refetch } = useModules();
  const { toggleModule, loading: toggling } = useModuleMutations();

  const handleToggle = async (id: string) => {
    const result = await toggleModule(id);
    if (result) refetch();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">Modules ({modules?.length ?? 0})</h2>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Module</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {modules?.map((mod) => (
                <TableRow key={mod.id}>
                  <TableCell className="font-medium capitalize">{mod.display_name}</TableCell>
                  <TableCell>{mod.description ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={mod.is_enabled ? "default" : "secondary"}
                      className={mod.is_enabled ? "bg-green-600" : ""}>
                      {mod.is_enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={mod.is_system ? "secondary" : "outline"}>
                      {mod.is_system ? "System" : "Optional"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" onClick={() => handleToggle(mod.id)}
                      disabled={mod.is_system || toggling}>
                      <Power className="mr-2 h-4 w-4" />
                      {mod.is_enabled ? "Disable" : "Enable"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
