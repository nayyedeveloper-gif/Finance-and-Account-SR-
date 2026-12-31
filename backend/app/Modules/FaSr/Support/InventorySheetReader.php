<?php

namespace App\Modules\FaSr\Support;

use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use Throwable;

/**
 * Reads inventory import sheets without walking an inflated Excel used range.
 * Excel often expands that range after a template is opened and saved, and
 * Worksheet::toArray() then exhausts PHP memory before any row is imported.
 */
final class InventorySheetReader
{
    private const MAX_DATA_ROWS = 20000;

    private const MAX_COLUMNS = 80;

    private const MAX_CELLS = 400000;

    /**
     * @return list<list<mixed>>
     */
    public static function activeRows(string $path): array
    {
        $workbook = self::load($path);

        try {
            return self::rowsFromSheet($workbook->getActiveSheet());
        } finally {
            $workbook->disconnectWorksheets();
        }
    }

    /**
     * @return list<array{title: string, active: bool, rows: list<list<mixed>>}>
     */
    public static function workbookSheets(string $path): array
    {
        $workbook = self::load($path);

        try {
            $activeIndex = $workbook->getActiveSheetIndex();
            $sheets = [];
            foreach ($workbook->getWorksheetIterator() as $index => $sheet) {
                $sheets[] = [
                    'title' => (string) $sheet->getTitle(),
                    'active' => $index === $activeIndex,
                    'rows' => self::rowsFromSheet($sheet),
                ];
            }

            return $sheets;
        } finally {
            $workbook->disconnectWorksheets();
        }
    }

    private static function load(string $path): Spreadsheet
    {
        try {
            $reader = IOFactory::createReaderForFile($path);
            $reader->setReadDataOnly(true);

            return $reader->load($path);
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable) {
            throw ValidationException::withMessages([
                'file' => ['The spreadsheet could not be read. Save it as .xlsx or .csv and try again.'],
            ]);
        }
    }

    /**
     * @return list<list<mixed>>
     */
    private static function rowsFromSheet(Worksheet $sheet): array
    {
        $coordinates = $sheet->getCoordinates(false);
        if (count($coordinates) > self::MAX_CELLS) {
            throw ValidationException::withMessages([
                'file' => ['This spreadsheet is too large to import. Keep only the inventory rows and columns, then try again.'],
            ]);
        }

        $byRow = [];
        $maxColumn = 0;
        foreach ($coordinates as $coordinate) {
            [$column, $row] = Coordinate::coordinateFromString($coordinate);
            $columnIndex = Coordinate::columnIndexFromString($column);
            if ($columnIndex > self::MAX_COLUMNS) {
                continue;
            }

            $cell = $sheet->getCell($coordinate);
            $value = $cell->getFormattedValue();
            if ($value === null || (is_string($value) && trim($value) === '')) {
                continue;
            }

            $byRow[(int) $row][$columnIndex - 1] = $value;
            $maxColumn = max($maxColumn, $columnIndex);
        }

        if ($byRow === []) {
            return [];
        }

        ksort($byRow);
        $span = ((int) array_key_last($byRow)) - ((int) array_key_first($byRow)) + 1;
        if ($span > self::MAX_DATA_ROWS) {
            throw ValidationException::withMessages([
                'file' => ['This spreadsheet is too large to import. Keep only the inventory rows and columns, then try again.'],
            ]);
        }

        $rows = [];
        $expectedRow = 1;
        foreach ($byRow as $rowNumber => $columns) {
            while ($expectedRow < $rowNumber) {
                $rows[] = array_fill(0, $maxColumn, null);
                $expectedRow++;
            }

            $line = array_fill(0, $maxColumn, null);
            foreach ($columns as $index => $value) {
                $line[$index] = $value;
            }
            $rows[] = $line;
            $expectedRow = $rowNumber + 1;
        }

        return $rows;
    }
}
