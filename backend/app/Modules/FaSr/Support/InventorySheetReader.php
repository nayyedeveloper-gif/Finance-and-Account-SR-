<?php

namespace App\Modules\FaSr\Support;

use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\Cell;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Reader\IReadFilter;
use PhpOffice\PhpSpreadsheet\Reader\IReader;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;
use Throwable;

/**
 * Reads inventory import sheets without walking an inflated Excel used range.
 * Excel often expands that range after a template is opened and saved, and a
 * full workbook load then exhausts PHP memory before any row is imported.
 */
final class InventorySheetReader
{
    private const MAX_DATA_ROWS = 20000;

    private const MAX_COLUMNS = 80;

    private const MAX_CELLS = 400000;

    private const CHUNK_ROWS = 200;

    private const TRAILING_EMPTY_ROWS = 1000;

    private const EMPTY_SHEET_SCAN_ROWS = 2000;

    private const INFLATED_ROW_THRESHOLD = 4000;

    /**
     * @return list<list<mixed>>
     */
    public static function activeRows(string $path): array
    {
        return self::guard(function () use ($path) {
            $meta = self::workbookMeta($path);
            $sheetName = $meta['names'][$meta['active']] ?? $meta['names'][0] ?? null;
            if ($sheetName === null) {
                return [];
            }

            return self::rowsFromSheet($path, $sheetName, $meta['rowCounts'][$sheetName] ?? 0);
        });
    }

    /**
     * @return list<array{title: string, active: bool, rows: list<list<mixed>>}>
     */
    public static function workbookSheets(string $path): array
    {
        return self::guard(function () use ($path) {
            $meta = self::workbookMeta($path);
            $sheets = [];
            foreach ($meta['names'] as $index => $name) {
                $sheets[] = [
                    'title' => $name,
                    'active' => $index === $meta['active'],
                    'rows' => self::rowsFromSheet($path, $name, $meta['rowCounts'][$name] ?? 0),
                ];
            }

            return $sheets;
        });
    }

    /**
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    private static function guard(callable $callback): mixed
    {
        try {
            return $callback();
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            if (self::looksTooLarge($exception)) {
                self::throwTooLarge();
            }

            throw ValidationException::withMessages([
                'file' => ['The spreadsheet could not be read. Save it as .xlsx or .csv and try again.'],
            ]);
        }
    }

    /**
     * @return array{names: list<string>, active: int, rowCounts: array<string, int>}
     */
    private static function workbookMeta(string $path): array
    {
        $reader = self::reader($path);
        $names = self::sheetNames($reader, $path);
        $rowCounts = self::sheetRowCounts($path, $names);

        return [
            'names' => $names,
            'active' => self::activeSheetIndex($path, $names),
            'rowCounts' => $rowCounts,
        ];
    }

    /**
     * @return list<string>
     */
    private static function sheetNames(IReader $reader, string $path): array
    {
        if (method_exists($reader, 'listWorksheetNames')) {
            $names = array_values(array_map('strval', $reader->listWorksheetNames($path)));
            if ($names !== []) {
                return $names;
            }
        }

        if (method_exists($reader, 'listWorksheetInfo')) {
            $names = [];
            foreach ($reader->listWorksheetInfo($path) as $info) {
                $names[] = (string) ($info['worksheetName'] ?? '');
            }
            $names = array_values(array_filter($names, fn (string $name) => $name !== ''));
            if ($names !== []) {
                return $names;
            }
        }

        return ['Worksheet'];
    }

    /**
     * @param  list<string>  $names
     * @return array<string, int>
     */
    private static function sheetRowCounts(string $path, array $names): array
    {
        $counts = array_fill_keys($names, 0);
        $reader = self::reader($path);
        if (! method_exists($reader, 'listWorksheetInfo')) {
            return $counts;
        }

        foreach ($reader->listWorksheetInfo($path) as $info) {
            $name = (string) ($info['worksheetName'] ?? '');
            if ($name !== '' && array_key_exists($name, $counts)) {
                $counts[$name] = (int) ($info['totalRows'] ?? 0);
            }
        }

        return $counts;
    }

    /**
     * @param  list<string>  $names
     */
    private static function activeSheetIndex(string $path, array $names): int
    {
        if (count($names) <= 1) {
            return 0;
        }

        self::ensureMemoryAvailable();
        $reader = self::reader($path);
        $reader->setReadFilter(self::readFilter(1, 0));
        $workbook = $reader->load($path);

        try {
            $index = $workbook->getActiveSheetIndex();
        } finally {
            $workbook->disconnectWorksheets();
            unset($workbook, $reader);
            gc_collect_cycles();
        }

        if ($index < 0 || $index >= count($names)) {
            return 0;
        }

        return $index;
    }

    /**
     * @return list<list<mixed>>
     */
    private static function rowsFromSheet(string $path, string $sheetName, int $totalRows): array
    {
        $byRow = [];
        $maxColumn = 0;
        $cellCount = 0;
        $start = 1;
        $sawValue = false;
        $trailingEmpty = 0;
        $lastFilledRow = 0;
        $scanLimit = $totalRows > 0 ? min($totalRows, self::MAX_DATA_ROWS) : self::MAX_DATA_ROWS;
        $inflated = $totalRows === 0 || $totalRows > self::INFLATED_ROW_THRESHOLD;

        while ($start <= $scanLimit) {
            self::ensureMemoryAvailable();
            $end = min($start + self::CHUNK_ROWS - 1, $scanLimit);
            $chunk = self::loadChunk($path, $sheetName, $start, $end);

            try {
                $sheet = $chunk->getSheetByName($sheetName) ?? $chunk->getSheet(0);
                self::collectChunk($sheet, $byRow, $maxColumn, $cellCount);
            } finally {
                $chunk->disconnectWorksheets();
                unset($chunk, $sheet);
                gc_collect_cycles();
            }

            for ($row = $start; $row <= $end; $row++) {
                if (isset($byRow[$row])) {
                    $sawValue = true;
                    $trailingEmpty = 0;
                    $lastFilledRow = $row;
                } else {
                    $trailingEmpty++;
                }
            }

            $start = $end + 1;
            if ($inflated && $sawValue && $trailingEmpty >= self::TRAILING_EMPTY_ROWS) {
                break;
            }
            if ($inflated && ! $sawValue && $trailingEmpty >= self::EMPTY_SHEET_SCAN_ROWS) {
                break;
            }
        }

        if ($start > self::MAX_DATA_ROWS && ($totalRows === 0 || $totalRows > self::MAX_DATA_ROWS)) {
            self::assertNoRowsBeyondLimit($path, $sheetName, $totalRows);
        }

        return self::assembleRows($byRow, $maxColumn);
    }

    /**
     * @param  array<int, array<int, mixed>>  $byRow
     */
    private static function collectChunk(Worksheet $sheet, array &$byRow, int &$maxColumn, int &$cellCount): void
    {
        foreach ($sheet->getCoordinates(false) as $coordinate) {
            [$column, $row] = Coordinate::coordinateFromString($coordinate);
            $columnIndex = Coordinate::columnIndexFromString($column);
            if ($columnIndex > self::MAX_COLUMNS) {
                continue;
            }

            $value = self::importValue($sheet->getCell($coordinate));
            if ($value === null || (is_string($value) && trim($value) === '')) {
                continue;
            }

            $cellCount++;
            if ($cellCount > self::MAX_CELLS) {
                self::throwTooLarge();
            }

            $byRow[(int) $row][$columnIndex - 1] = $value;
            $maxColumn = max($maxColumn, $columnIndex);
        }
    }

    private static function assertNoRowsBeyondLimit(string $path, string $sheetName, int $totalRows): void
    {
        $start = self::MAX_DATA_ROWS + 1;
        $limit = $totalRows > 0 ? $totalRows : $start + self::CHUNK_ROWS - 1;
        $emptyStreak = 0;

        while ($start <= $limit) {
            self::ensureMemoryAvailable();
            $end = min($start + self::CHUNK_ROWS - 1, $limit);
            $chunk = self::loadChunk($path, $sheetName, $start, $end);
            $found = false;

            try {
                $sheet = $chunk->getSheetByName($sheetName) ?? $chunk->getSheet(0);
                foreach ($sheet->getCoordinates(false) as $coordinate) {
                    [$column, $row] = Coordinate::coordinateFromString($coordinate);
                    if (Coordinate::columnIndexFromString($column) > self::MAX_COLUMNS) {
                        continue;
                    }
                    $value = self::importValue($sheet->getCell($coordinate));
                    if ($value === null || (is_string($value) && trim($value) === '')) {
                        continue;
                    }
                    $found = true;
                    break;
                }
            } finally {
                $chunk->disconnectWorksheets();
                unset($chunk, $sheet);
                gc_collect_cycles();
            }

            if ($found) {
                self::throwTooLarge();
            }

            $emptyStreak += ($end - $start + 1);
            if ($totalRows === 0 && $emptyStreak >= self::TRAILING_EMPTY_ROWS) {
                break;
            }
            $start = $end + 1;
        }
    }

    /**
     * @param  array<int, array<int, mixed>>  $byRow
     * @return list<list<mixed>>
     */
    private static function assembleRows(array $byRow, int $maxColumn): array
    {
        if ($byRow === []) {
            return [];
        }

        ksort($byRow);
        $span = ((int) array_key_last($byRow)) - ((int) array_key_first($byRow)) + 1;
        if ($span > self::MAX_DATA_ROWS) {
            self::throwTooLarge();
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

    private static function importValue(Cell $cell): mixed
    {
        if ($cell->getDataType() === DataType::TYPE_FORMULA) {
            $cached = $cell->getOldCalculatedValue();
            if ($cached === null || $cached === '') {
                return null;
            }
            if (is_bool($cached)) {
                return $cached ? 'TRUE' : 'FALSE';
            }

            return $cached;
        }

        return $cell->getFormattedValue();
    }

    private static function loadChunk(string $path, string $sheetName, int $startRow, int $endRow): \PhpOffice\PhpSpreadsheet\Spreadsheet
    {
        $reader = self::reader($path);
        $reader->setLoadSheetsOnly([$sheetName]);
        $reader->setReadFilter(self::readFilter($startRow, $endRow));

        return $reader->load($path);
    }

    private static function reader(string $path): IReader
    {
        $reader = IOFactory::createReaderForFile($path);
        $reader->setReadDataOnly(true);
        $reader->setReadEmptyCells(false);

        return $reader;
    }

    private static function readFilter(int $startRow, int $endRow): IReadFilter
    {
        return new class($startRow, $endRow, self::MAX_COLUMNS) implements IReadFilter
        {
            public function __construct(
                private int $startRow,
                private int $endRow,
                private int $maxColumn,
            ) {}

            public function readCell($columnAddress, $row, $worksheetName = ''): bool
            {
                if ($row < $this->startRow || $row > $this->endRow) {
                    return false;
                }

                try {
                    return Coordinate::columnIndexFromString((string) $columnAddress) <= $this->maxColumn;
                } catch (Throwable) {
                    return false;
                }
            }
        };
    }

    private static function ensureMemoryAvailable(): void
    {
        $limit = self::memoryLimitBytes();
        if ($limit <= 0) {
            return;
        }

        if (memory_get_usage(true) >= (int) floor($limit * 0.85)) {
            self::throwTooLarge();
        }
    }

    private static function memoryLimitBytes(): int
    {
        $limit = trim((string) ini_get('memory_limit'));
        if ($limit === '' || $limit === '-1') {
            return 0;
        }

        $unit = strtolower(substr($limit, -1));
        $value = (int) $limit;

        return match ($unit) {
            'g' => $value * 1024 * 1024 * 1024,
            'm' => $value * 1024 * 1024,
            'k' => $value * 1024,
            default => (int) $limit,
        };
    }

    private static function looksTooLarge(Throwable $exception): bool
    {
        $message = strtolower($exception->getMessage());

        return str_contains($message, 'memory')
            || str_contains($message, 'over the limit')
            || str_contains($message, 'allowed memory');
    }

    private static function throwTooLarge(): never
    {
        throw ValidationException::withMessages([
            'file' => ['This spreadsheet is too large to import. Keep only the inventory rows and columns, then try again.'],
        ]);
    }
}
