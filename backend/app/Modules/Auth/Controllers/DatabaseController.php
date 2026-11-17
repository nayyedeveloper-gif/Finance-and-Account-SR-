<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Audit\Services\AuditService;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Config;
use Symfony\Component\Process\Process;

class DatabaseController extends Controller
{
    public function __construct(
        private AuditService $auditService
    ) {}

    /**
     * Download a full backup of the application database.
     *
     * - SQLite: streams the raw database file.
     * - PostgreSQL / MySQL: dumps the schema + data via the
     *   corresponding CLI tool and streams the resulting SQL.
     *
     * Super admin only (enforced by route middleware).
     */
    public function download(Request $request)
    {
        $connection = Config::get('database.default');
        $config = Config::get("database.connections.{$connection}");
        $driver = $config['driver'] ?? $connection;

        $timestamp = now()->format('Y-m-d_H-i-s');
        $user = $request->user();

        try {
            $dump = $this->buildDump($driver, $config);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate database backup: ' . $e->getMessage(),
            ], 500);
        }

        $this->auditService->log(
            'database.download',
            'auth',
            null,
            null,
            ['driver' => $driver, 'bytes' => filesize($dump['path']) ?: 0],
            'warning',
            null,
            ['triggered_by' => $user?->email ?? $user?->username]
        );

        $extension = $driver === 'sqlite' ? 'sqlite' : 'sql';
        $filename = "erp_backup_{$timestamp}.{$extension}";

        $response = response()->download($dump['path'], $filename, [
            'Content-Type' => $driver === 'sqlite'
                ? 'application/x-sqlite3'
                : 'application/sql',
        ]);

        if ($dump['delete']) {
            $response->deleteFileAfterSend();
        }

        return $response;
    }

    /**
     * Build the backup file for the configured driver.
     *
     * The dump is written to disk instead of being buffered in memory so
     * the download keeps working as the database grows past PHP's
     * memory_limit.
     *
     * @param array<string,mixed> $config
     * @return array{path: string, delete: bool}
     */
    protected function buildDump(string $driver, array $config): array
    {
        if ($driver === 'sqlite') {
            $path = $config['database'] ?? database_path('database.sqlite');
            if (! is_file($path)) {
                throw new \RuntimeException("SQLite database file not found at {$path}");
            }
            // Copy to a temp file so a consistent snapshot is sent even if
            // the live database is written to mid-download.
            $tmp = tempnam(sys_get_temp_dir(), 'erp_db_dump_');
            if ($tmp === false || ! copy($path, $tmp)) {
                throw new \RuntimeException('Unable to stage SQLite database for download.');
            }
            return ['path' => $tmp, 'delete' => true];
        }

        if ($driver === 'pgsql') {
            return $this->dumpPostgres($config);
        }

        if ($driver === 'mysql') {
            return $this->dumpMysql($config);
        }

        throw new \RuntimeException("Unsupported database driver for backup: {$driver}");
    }

    /**
     * Run pg_dump into a temp file and return its path.
     *
     * @param array<string,mixed> $config
     * @return array{path: string, delete: bool}
     */
    protected function dumpPostgres(array $config): array
    {
        $binary = $this->resolveBinary('pg_dump', 'PG_DUMP_PATH');

        // PostgreSQL 17+ requires a "restrict key" for plain-text dumps.
        // It normally generates one via pg_strong_random(), which uses the
        // Windows CryptoAPI — but that can fail when invoked from a web
        // server / PHP context ("could not generate restrict key").
        // We generate our own alphanumeric key and pass it explicitly.
        $restrictKey = bin2hex(random_bytes(32));

        $args = [
            $binary,
            '--host=' . ($config['host'] ?? '127.0.0.1'),
            '--port=' . ($config['port'] ?? '5432'),
            '--username=' . ($config['username'] ?? 'postgres'),
            '--no-password',
            '--format=plain',
            '--no-owner',
            '--no-privileges',
            // Use INSERT statements instead of COPY ... FROM stdin blocks.
            // COPY blocks use \N for NULL and \t for tab delimiters, which
            // only psql understands. Other SQL clients (TablePlus, DBeaver,
            // pgAdmin, etc.) choke on them with a syntax error. --inserts
            // produces portable INSERT INTO ... VALUES (...) statements.
            '--inserts',
            '--no-comments',
            // Drop existing objects (functions, tables, etc.) before
            // recreating them so the dump can be imported into a database
            // that already has a previous version of the schema. Without
            // this, importing fails with "already exists" errors.
            '--clean',
            '--if-exists',
            '--restrict-key=' . $restrictKey,
            $config['database'] ?? 'erp',
        ];

        $env = [
            'PGPASSWORD' => $config['password'] ?? '',
        ];

        $dumpPath = $this->runDumpCommandToFile($args, $env);

        // PG 17+ emits \restrict / \unrestrict psql meta-commands that only
        // psql understands. Other SQL clients (TablePlus, DBeaver, pgAdmin,
        // etc.) choke on them with a syntax error. Strip those lines so the
        // dump is portable to any SQL client.
        return [
            'path' => $this->stripPsqlMetaCommandsInFile($dumpPath),
            'delete' => true,
        ];
    }

    /**
     * Remove psql-only meta-command lines (\restrict, \unrestrict, etc.)
     * from a plain-text pg_dump file so it can be imported by any SQL
     * client. Streams line-by-line so it never loads the dump into memory.
     *
     * @return string path to the filtered temp file
     */
    protected function stripPsqlMetaCommandsInFile(string $dumpPath): string
    {
        $outPath = $dumpPath . '.filtered';
        $in = fopen($dumpPath, 'rb');
        $out = $outPath !== false ? fopen($outPath, 'wb') : false;

        if ($in === false || $out === false) {
            // Fall back to the unfiltered dump rather than failing outright.
            if (is_resource($in)) {
                fclose($in);
            }
            if (is_resource($out)) {
                fclose($out);
            }
            return $dumpPath;
        }

        // Match lines that start (after optional whitespace) with a backslash
        // followed by a psql meta-command name. With --inserts output there
        // is no COPY data, so only meta-command lines can begin with "\".
        while (($line = fgets($in)) !== false) {
            if (preg_match('/^[ \t]*\\\\[a-zA-Z]+/', $line) === 1) {
                continue;
            }
            fwrite($out, $line);
        }

        fclose($in);
        fclose($out);
        @unlink($dumpPath);

        return $outPath;
    }

    /**
     * Run mysqldump into a temp file and return its path.
     *
     * @param array<string,mixed> $config
     * @return array{path: string, delete: bool}
     */
    protected function dumpMysql(array $config): array
    {
        $binary = $this->resolveBinary('mysqldump', 'MYSQLDUMP_PATH');

        $args = [
            $binary,
            '--host=' . ($config['host'] ?? '127.0.0.1'),
            '--port=' . ($config['port'] ?? '3306'),
            '--user=' . ($config['username'] ?? 'root'),
            '--single-transaction',
            '--quick',
            '--routines',
            '--triggers',
            $config['database'] ?? 'erp',
        ];

        $env = [
            'MYSQL_PWD' => $config['password'] ?? '',
        ];

        return ['path' => $this->runDumpCommandToFile($args, $env), 'delete' => true];
    }

    /**
     * Resolve the full path to a dump binary.
     *
     * Resolution order:
     *  1. Explicit env override (e.g. PG_DUMP_PATH / MYSQLDUMP_PATH).
     *  2. Common Windows install locations under Program Files.
     *  3. The bare command name (relies on PATH).
     *
     * @throws \RuntimeException if the binary cannot be found.
     */
    protected function resolveBinary(string $name, string $envKey): string
    {
        // 1. Explicit env override
        $envPath = getenv($envKey);
        if (is_string($envPath) && $envPath !== '') {
            if (is_executable($envPath) || is_file($envPath)) {
                return $envPath;
            }
            throw new \RuntimeException("{$envKey} points to '{$envPath}' which is not a valid executable.");
        }

        $exe = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN' ? $name . '.exe' : $name;

        // 2. Common Windows install locations
        if (strtoupper(substr(PHP_OS, 0, 3)) === 'WIN') {
            $candidates = $this->windowsBinaryCandidates($exe);
            foreach ($candidates as $candidate) {
                if (is_file($candidate)) {
                    return $candidate;
                }
            }
        }

        // 3. Bare command name — let the OS resolve it via PATH.
        //    If it still fails, runDumpCommand() will surface the error.
        return $exe;
    }

    /**
     * Build a list of likely full paths for a dump binary on Windows.
     *
     * Scans PostgreSQL and MySQL install roots under both Program Files
     * directories and returns version-sorted paths (newest first).
     *
     * @return list<string>
     */
    protected function windowsBinaryCandidates(string $exe): array
    {
        $roots = [
            'C:\\Program Files\\PostgreSQL',
            'C:\\Program Files (x86)\\PostgreSQL',
            'C:\\Program Files\\MySQL',
            'C:\\Program Files (x86)\\MySQL',
        ];

        $candidates = [];

        foreach ($roots as $root) {
            if (! is_dir($root)) {
                continue;
            }

            // Match install dirs like "17", "16", "8.0", "Server 8.0", etc.
            $versions = glob($root . DIRECTORY_SEPARATOR . '*', GLOB_ONLYDIR) ?: [];
            // Sort newest-first so we prefer the latest version.
            usort($versions, fn ($a, $b) => version_compare(
                basename($b),
                basename($a)
            ));

            foreach ($versions as $versionDir) {
                // PostgreSQL: <root>/<version>/bin/<exe>
                $pgBin = $versionDir . DIRECTORY_SEPARATOR . 'bin' . DIRECTORY_SEPARATOR . $exe;
                if (is_file($pgBin)) {
                    $candidates[] = $pgBin;
                }

                // pgAdmin runtime (Windows): <root>/<version>/pgAdmin 4/runtime/<exe>
                $pgAdmin = $versionDir . DIRECTORY_SEPARATOR . 'pgAdmin 4' . DIRECTORY_SEPARATOR . 'runtime' . DIRECTORY_SEPARATOR . $exe;
                if (is_file($pgAdmin)) {
                    $candidates[] = $pgAdmin;
                }

                // MySQL: <root>/<version>/bin/<exe>
                $myBin = $versionDir . DIRECTORY_SEPARATOR . 'bin' . DIRECTORY_SEPARATOR . $exe;
                if (is_file($myBin)) {
                    $candidates[] = $myBin;
                }
            }
        }

        return $candidates;
    }

    /**
     * Run a dump CLI command and capture its stdout.
     *
     * The parent process environment is inherited and merged with the
     * provided overrides. This is critical on Windows: pg_dump / mysqldump
     * need SystemRoot, PATH, TEMP, etc. to locate their DLL dependencies
     * and the crypto provider. Passing only the DB password as the env
     * strips those vars and causes cryptic failures.
     *
     * The dump is written straight to a temp file via a shell redirect so
     * the process stdout is never buffered in PHP memory.
     *
     * @param list<string> $args
     * @param array<string,string> $env
     * @return string path to the dump file
     */
    protected function runDumpCommandToFile(array $args, array $env): string
    {
        // Inherit the current environment, then apply our overrides.
        $fullEnv = [];
        foreach (getenv() as $key => $value) {
            if (is_string($value)) {
                $fullEnv[$key] = $value;
            }
        }
        $fullEnv = array_merge($fullEnv, $env);

        $outPath = tempnam(sys_get_temp_dir(), 'erp_db_dump_');
        if ($outPath === false) {
            throw new \RuntimeException('Unable to create temp file for database dump.');
        }

        $command = implode(' ', array_map('escapeshellarg', $args))
            . ' > ' . escapeshellarg($outPath);

        $process = Process::fromShellCommandline($command, null, $fullEnv);
        $process->setTimeout(300);
        $process->run();

        if (! $process->isSuccessful()) {
            @unlink($outPath);
            throw new \RuntimeException(
                'Dump command failed: ' . trim($process->getErrorOutput() ?: $process->getOutput())
            );
        }

        return $outPath;
    }
}
